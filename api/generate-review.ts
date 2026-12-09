import {
  generateReviewUnified,
  createConsoleUsageSink,
} from '../src/services/aiReviewService';

/**
 * Vercel serverless entry for POST /api/generate-review.
 *
 * Thin adapter only: validation, quotas, fallback and Gemini resilience live in
 * src/services/aiReviewService.ts, shared with the Express server. This removes
 * the previous duplicated 700-line AI implementation.
 */

const WINDOW_MS = 10 * 60_000;
const MAX_PER_IP = 30;
const buckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }
  const bucket = buckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (bucket.count >= MAX_PER_IP) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function statusForError(errorCode?: string, message?: string): number {
  if (errorCode === 'MISSING_OPTIONS' || errorCode === 'INVALID_ARGUMENT') return 400;
  if (errorCode === 'CARD_DISABLED' || errorCode === 'AI_DISABLED') return 403;
  if (errorCode === 'RESOURCE_EXHAUSTED' || errorCode === 'QUOTA_EXHAUSTED') return 429;
  if (
    errorCode === 'API_KEY_MISSING' ||
    errorCode === 'API_KEY_INVALID' ||
    errorCode === 'PERMISSION_DENIED'
  ) {
    return 503;
  }
  if (errorCode === 'TIMEOUT') return 504;
  if (message && message.toLowerCase().includes('disabled')) return 403;
  return 502;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    const msg = `Method ${req.method} Not Allowed. Please send a POST request.`;
    return res.status(405).json({
      success: false,
      error: msg,
      message: msg,
      errorCode: 'METHOD_NOT_ALLOWED',
    });
  }

  const forwardedFor = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown');
  const clientIp = forwardedFor.split(',')[0].trim() || 'unknown';
  const limit = checkRateLimit(clientIp);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    return res.status(429).json({
      success: false,
      error: 'Too many review requests. Please wait a few minutes and try again.',
      message: 'Too many review requests. Please wait a few minutes and try again.',
      errorCode: 'RATE_LIMITED',
    });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({
          success: false,
          error: 'Invalid JSON request body.',
          message: 'Invalid JSON request body.',
          errorCode: 'INVALID_JSON',
        });
      }
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({
        success: false,
        error: 'A review request body is required.',
        message: 'A review request body is required.',
        errorCode: 'INVALID_ARGUMENT',
      });
    }

    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(cardId)) {
      return res.status(400).json({
        success: false,
        error: 'A valid card ID is required to generate a review.',
        message: 'A valid card ID is required to generate a review.',
        errorCode: 'CARD_ID_REQUIRED',
      });
    }

    const result = await generateReviewUnified(
      { ...body, cardId },
      { usageSink: createConsoleUsageSink() }
    );

    if (!result.success) {
      return res.status(statusForError(result.errorCode, result.error)).json(result);
    }
    return res.status(200).json(result);
  } catch (error: any) {
    console.error('[3DBYSD AI Serverless] Unhandled error:', error?.message || error);
    return res.status(500).json({
      success: false,
      error: 'The AI review service encountered an unexpected error. Please try again.',
      message: 'The AI review service encountered an unexpected error. Please try again.',
      errorCode: 'SERVER_ERROR',
    });
  }
}
