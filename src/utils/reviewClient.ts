import type { GenerateReviewRequest, GenerateReviewResponse } from '../types';

/**
 * Safely extracts a human-readable string from an unknown error payload
 * (including nested objects such as { code, message } or { error: { code, message } }).
 * Never returns "[object Object]".
 */
export function extractErrorMessage(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed && trimmed !== '[object Object]') {
      return trimmed;
    }
    return fallback;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const candidateKeys = ['message', 'error', 'detail', 'details', 'reason', 'description', 'statusText'];
    for (const key of candidateKeys) {
      if (key in obj && obj[key] !== undefined && obj[key] !== null) {
        const extracted = extractErrorMessage(obj[key], '');
        if (extracted) {
          return extracted;
        }
      }
    }
  }

  return fallback;
}

/**
 * Safely extracts plain review text from an AI response field.
 * Handles plain strings as well as structured object responses without producing "[object Object]".
 */
export function extractReviewText(value: unknown, depth: number = 0): string {
  if (depth > 4 || value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '[object Object]' ? '' : trimmed;
  }

  if (Array.isArray(value)) {
    const parts = value
      .map((item) => extractReviewText(item, depth + 1))
      .filter(Boolean);
    return parts.join('\n').trim();
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const textKeys = ['review', 'reviewText', 'text', 'content', 'draft', 'output', 'generatedReview', 'body', 'data'];
    for (const key of textKeys) {
      if (key in obj && obj[key] !== undefined && obj[key] !== null) {
        const extracted = extractReviewText(obj[key], depth + 1);
        if (extracted) {
          return extracted;
        }
      }
    }

    // Handle raw Gemini-like candidates array if ever returned
    if (Array.isArray(obj.candidates) && obj.candidates.length > 0) {
      const firstCandidate = obj.candidates[0] as Record<string, unknown> | undefined;
      const candidateContent = firstCandidate?.content as Record<string, unknown> | undefined;
      if (Array.isArray(candidateContent?.parts)) {
        const extracted = extractReviewText(candidateContent.parts, depth + 1);
        if (extracted) {
          return extracted;
        }
      }
    }
  }

  return '';
}

/**
 * Normalizes any raw JSON response from /api/generate-review into a safe GenerateReviewResponse
 * whose review/reviewText/error/message fields are strictly strings (never raw objects).
 */
export function normalizeGenerateReviewResponse(
  raw: unknown,
  fallbackError: string = 'Unable to generate your review right now. Please tap Try Again.'
): GenerateReviewResponse {
  if (!raw || typeof raw !== 'object') {
    const directText = extractReviewText(raw);
    if (directText) {
      return {
        success: true,
        review: directText,
        reviewText: directText,
      };
    }
    return {
      success: false,
      message: fallbackError,
      error: fallbackError,
    };
  }

  const obj = raw as Record<string, unknown>;
  const extractedReview =
    extractReviewText(obj.review) ||
    extractReviewText(obj.reviewText) ||
    extractReviewText(obj.text) ||
    extractReviewText(obj.data);

  if (obj.success === true) {
    if (extractedReview) {
      return {
        success: true,
        review: extractedReview,
        reviewText: extractedReview,
      };
    }
    const malformedMsg = 'Received an unexpected review format from the AI service. Please tap Try Again.';
    return {
      success: false,
      message: malformedMsg,
      error: malformedMsg,
    };
  }

  // Some unexpected gateways/wrappers may omit `success` but still return a review text without an error
  if (obj.success === undefined && extractedReview && !obj.error) {
    return {
      success: true,
      review: extractedReview,
      reviewText: extractedReview,
    };
  }

  const safeErr = extractErrorMessage(obj.error ?? obj.message ?? obj, fallbackError);
  const errorCode = typeof obj.errorCode === 'string' ? obj.errorCode : undefined;
  return {
    success: false,
    message: safeErr,
    error: safeErr,
    ...(errorCode ? { errorCode } : {}),
  };
}

function getFriendlyReviewHttpError(status: number, extracted: string, errorCode?: string): string {
  const normalized = extracted.trim();
  const isGenericPlatformMessage =
    !normalized ||
    /^a server error has occurred$/i.test(normalized) ||
    /^internal server error$/i.test(normalized) ||
    /^bad gateway$/i.test(normalized) ||
    /^function_invocation_/i.test(normalized);

  if (status === 429 || errorCode === 'RESOURCE_EXHAUSTED') {
    return 'The AI review service is busy right now. Please wait a few seconds and tap Try Again.';
  }
  if (status === 504 || errorCode === 'TIMEOUT') {
    return 'Review generation timed out. Please tap Try Again.';
  }
  if (
    status === 503 ||
    errorCode === 'API_KEY_MISSING' ||
    errorCode === 'API_KEY_INVALID' ||
    errorCode === 'PERMISSION_DENIED'
  ) {
    return isGenericPlatformMessage
      ? 'The AI review service is temporarily unavailable. Please try again shortly or skip directly to Google.'
      : normalized;
  }
  if (status === 405) {
    return 'Review generation service is temporarily misconfigured. Please try again shortly.';
  }
  if (status >= 500) {
    return isGenericPlatformMessage
      ? 'The review service encountered a temporary server error. Please tap Try Again.'
      : normalized;
  }
  return isGenericPlatformMessage ? `Unable to generate review right now (${status}). Please tap Try Again.` : normalized;
}

function isClientRetryableReviewFailure(status: number | null, errorCode?: string): boolean {
  // Never auto-retry permanent configuration, validation, permission, or exhausted account quota errors
  const permanentCodes = new Set([
    'MISSING_OPTIONS',
    'INVALID_ARGUMENT',
    'AI_DISABLED',
    'CARD_DISABLED',
    'SUBSCRIPTION_INACTIVE',
    'API_KEY_MISSING',
    'API_KEY_INVALID',
    'PERMISSION_DENIED',
    'QUOTA_EXHAUSTED',
    'METHOD_NOT_ALLOWED',
    'INVALID_JSON',
  ]);
  if (errorCode && permanentCodes.has(errorCode)) {
    return false;
  }
  if (status === 400 || status === 401 || status === 403 || status === 405) {
    return false;
  }
  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 500 ||
    status === 429 ||
    errorCode === 'NETWORK_ERROR' ||
    errorCode === 'TIMEOUT' ||
    errorCode === 'EMPTY_RESPONSE' ||
    errorCode === 'RESOURCE_EXHAUSTED' ||
    errorCode === 'UPSTREAM_ERROR' ||
    errorCode === 'HTTP_503' ||
    errorCode === 'HTTP_502'
  ) {
    return true;
  }
  return false;
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export async function generateAiReview(
  payload: GenerateReviewRequest,
  signal?: AbortSignal,
  options?: { maxAutoRetries?: number }
): Promise<GenerateReviewResponse> {
  const maxAutoRetries = options?.maxAutoRetries ?? 1;

  const executeSingleAttempt = async (): Promise<{
    response: GenerateReviewResponse;
    httpStatus: number | null;
  }> => {
    const timeoutController = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, 26000);

    const onCallerAbort = () => timeoutController.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timeoutId);
        throw new DOMException('Aborted', 'AbortError');
      }
      signal.addEventListener('abort', onCallerAbort, { once: true });
    }

    try {
      const res = await fetch('/api/generate-review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: timeoutController.signal,
      });

      const rawText = await res.text();

      if (!res.ok) {
        let parsedErrorCode: string | undefined;
        let extracted = '';

        if (rawText && rawText.trim()) {
          try {
            const parsed = JSON.parse(rawText);
            if (parsed && typeof parsed === 'object') {
              const p = parsed as Record<string, unknown>;
              if (typeof p.errorCode === 'string') parsedErrorCode = p.errorCode;
              extracted = extractErrorMessage(p.error ?? p.message ?? p, '');
            } else {
              extracted = extractErrorMessage(parsed, '');
            }
          } catch {
            extracted = '';
          }
        }

        const serverError = getFriendlyReviewHttpError(res.status, extracted, parsedErrorCode);
        return {
          httpStatus: res.status,
          response: {
            success: false,
            message: serverError,
            error: serverError,
            ...(parsedErrorCode ? { errorCode: parsedErrorCode } : {}),
          },
        };
      }

      if (!rawText || !rawText.trim()) {
        const emptyMsg = 'Empty response received from review generation service. Please tap Try Again.';
        return {
          httpStatus: res.status,
          response: {
            success: false,
            message: emptyMsg,
            error: emptyMsg,
            errorCode: 'EMPTY_RESPONSE',
          },
        };
      }

      try {
        const parsed = JSON.parse(rawText);
        return {
          httpStatus: res.status,
          response: normalizeGenerateReviewResponse(parsed),
        };
      } catch {
        const invalidMsg = 'Invalid response format from review generation service. Please tap Try Again.';
        return {
          httpStatus: res.status,
          response: {
            success: false,
            message: invalidMsg,
            error: invalidMsg,
            errorCode: 'INVALID_RESPONSE',
          },
        };
      }
    } catch (err: any) {
      if (timedOut) {
        const timeoutMsg = 'Review generation took too long to respond. Please check your connection and tap Try Again.';
        return {
          httpStatus: 504,
          response: {
            success: false,
            message: timeoutMsg,
            error: timeoutMsg,
            errorCode: 'TIMEOUT',
          },
        };
      }
      if (err?.name === 'AbortError' || signal?.aborted) {
        throw err;
      }
      const rawNet = extractErrorMessage(err, '');
      const isGenericFetch = !rawNet || /failed to fetch|load failed|networkerror/i.test(rawNet);
      const netMsg = isGenericFetch
        ? 'Unable to reach the review service. Please check your internet connection and tap Try Again.'
        : rawNet;
      return {
        httpStatus: null,
        response: {
          success: false,
          message: netMsg,
          error: netMsg,
          errorCode: 'NETWORK_ERROR',
        },
      };
    } finally {
      clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener('abort', onCallerAbort);
      }
    }
  };

  let attempt = 0;
  let lastResult = await executeSingleAttempt();

  while (
    !lastResult.response.success &&
    attempt < maxAutoRetries &&
    !signal?.aborted &&
    isClientRetryableReviewFailure(lastResult.httpStatus, lastResult.response.errorCode)
  ) {
    attempt++;
    const baseDelay = lastResult.httpStatus === 429 ? 1100 : 600;
    const jitterDelay = Math.round(baseDelay + Math.random() * 500);
    await waitWithAbort(jitterDelay, signal);
    lastResult = await executeSingleAttempt();
  }

  return lastResult.response;
}
