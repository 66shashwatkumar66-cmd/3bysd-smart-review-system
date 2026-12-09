/**
 * Intermittent AI Review-Generation Reliability & Concurrency Verification Suite
 *
 * Tests:
 * 1. Error status extraction & transient vs permanent classification (classifyGeminiError)
 * 2. Client-side automatic single-retry recovery with jitter (generateAiReview)
 *    - Recovers automatically on transient HTTP 502 (HTTP_503), HTTP 429 (RESOURCE_EXHAUSTED), network glitch
 *    - Never retries permanent errors (400 MISSING_OPTIONS, 403 AI_DISABLED, 429 QUOTA_EXHAUSTED, 503 API_KEY_MISSING)
 *    - Honors AbortSignal cancellation mid-backoff
 *    - Safely handles non-JSON / malformed responses
 * 3. Vercel serverless handler (/api/generate-review.ts) self-contained ESM import & structured diagnostics check
 * 4. Live end-to-end 10 consecutive generations across real Firestore cards (0001, 0002, 0008),
 *    English & Hinglish, all 5 tones, custom keywords, and repeated option changes
 * 5. Live 6 simultaneous concurrent generation stress test across multiple cards
 * 6. Simulated failure followed by explicit Try Again retry with identical options
 */
import { classifyGeminiError, extractGeminiHttpStatus } from '../src/services/reviewGenerator';
import { generateAiReview } from '../src/utils/api';
import { lookupCard } from '../src/utils/cardLookup';
import type { GenerateReviewRequest } from '../src/types';
import { requireLiveE2EConsent } from './guard';

requireLiveE2EConsent('test-intermittent-reliability');

const BASE = 'http://127.0.0.1:3000';
let passed = 0;
let failed = 0;

function pass(name: string, detail?: string) {
  passed++;
  console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name: string, detail?: string) {
  failed++;
  console.error(`[FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
}

function assert(cond: boolean, name: string, detail?: string) {
  if (cond) pass(name, detail);
  else fail(name, detail);
}

async function runUnitClassificationTests() {
  console.log('\n=== 1. ERROR CLASSIFICATION & STATUS EXTRACTION ===');

  // Embedded JSON 503 UNAVAILABLE (typical @google/genai ApiError message format)
  const err503 = new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}');
  assert(extractGeminiHttpStatus(err503) === 503, 'extractGeminiHttpStatus parses embedded JSON code 503');
  const c503 = classifyGeminiError(err503);
  assert(
    c503.transient === true && c503.httpStatus === 503 && c503.errorCode === 'HTTP_503',
    '503 UNAVAILABLE classified as transient',
    `category=${c503.errorCategory} code=${c503.errorCode}`
  );

  // Transient 429 rate limit
  const err429Transient = Object.assign(new Error('429 RESOURCE_EXHAUSTED: Too many requests per minute'), { status: 429 });
  const c429t = classifyGeminiError(err429Transient);
  assert(
    c429t.transient === true && c429t.httpStatus === 429 && c429t.errorCode === 'RESOURCE_EXHAUSTED',
    '429 transient rate limit classified as transient',
    `category=${c429t.errorCategory} code=${c429t.errorCode}`
  );

  // Gemini per-minute RPM 429 containing boilerplate "plan and billing" & "quota exceeded for metric" -> MUST be transient
  const err429RpmBoilerplate = Object.assign(
    new Error(
      '429 RESOURCE_EXHAUSTED: You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generate_content_free_tier_requests, limit: 15. Please retry in 2.4s'
    ),
    { status: 429 }
  );
  const c429Rpm = classifyGeminiError(err429RpmBoilerplate);
  assert(
    c429Rpm.transient === true && c429Rpm.httpStatus === 429 && c429Rpm.errorCode === 'RESOURCE_EXHAUSTED',
    '429 per-minute RPM burst with plan/billing boilerplate classified as transient (allows failover/backoff)',
    `category=${c429Rpm.errorCategory} code=${c429Rpm.errorCode}`
  );

  // Permanent 429 hard daily/account quota exhausted
  const err429Quota = Object.assign(
    new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for RequestsPerDay daily limit (limit: 0).'),
    { status: 429 }
  );
  const c429p = classifyGeminiError(err429Quota);
  assert(
    c429p.transient === false && c429p.httpStatus === 429 && c429p.errorCode === 'QUOTA_EXHAUSTED',
    '429 hard daily/limit-0 quota exhaustion classified as permanent (never retried)',
    `category=${c429p.errorCategory} code=${c429p.errorCode}`
  );

  // Permanent 403 PERMISSION_DENIED
  const err403 = Object.assign(new Error('PERMISSION_DENIED: API key invalid'), { status: 403 });
  const c403 = classifyGeminiError(err403);
  assert(
    c403.transient === false && c403.httpStatus === 403,
    '403 PERMISSION_DENIED classified as permanent',
    `category=${c403.errorCategory} code=${c403.errorCode}`
  );

  // Permanent 400 INVALID_ARGUMENT
  const err400 = Object.assign(new Error('INVALID_ARGUMENT: Invalid payload'), { status: 400 });
  const c400 = classifyGeminiError(err400);
  assert(
    c400.transient === false && c400.httpStatus === 400 && c400.errorCode === 'INVALID_ARGUMENT',
    '400 INVALID_ARGUMENT classified as permanent',
    `category=${c400.errorCategory}`
  );

  // Transient empty response
  const errEmpty = new Error('Empty response from gemini-3.1-flash-lite');
  const cEmpty = classifyGeminiError(errEmpty);
  assert(
    cEmpty.transient === true && cEmpty.errorCode === 'EMPTY_RESPONSE',
    'Empty model response classified as transient',
    `category=${cEmpty.errorCategory}`
  );

  // Transient timeout
  const errTimeout = new Error('gemini-3.1-flash-lite timed out after 7500ms');
  const cTimeout = classifyGeminiError(errTimeout);
  assert(
    cTimeout.transient === true && cTimeout.httpStatus === 504 && cTimeout.errorCode === 'TIMEOUT',
    'Timeout classified as transient',
    `category=${cTimeout.errorCategory}`
  );

  // Transient network reset
  const errNet = new Error('fetch failed: ECONNRESET socket hang up');
  const cNet = classifyGeminiError(errNet);
  assert(
    cNet.transient === true && cNet.errorCode === 'UPSTREAM_ERROR',
    'Network ECONNRESET classified as transient',
    `category=${cNet.errorCategory}`
  );
}

async function runClientRecoveryTests() {
  console.log('\n=== 2. CLIENT AUTOMATIC SINGLE-RETRY RECOVERY (generateAiReview) ===');
  const origFetch = globalThis.fetch;

  const basePayload: GenerateReviewRequest = {
    cardId: '0008',
    businessName: 'Tea Paradise',
    category: 'Cafe',
    rating: 5,
    tags: ['Friendly staff', 'Clean ambiance'],
    keywords: ['Friendly staff', 'Clean ambiance'],
    language: 'en',
    tone: 'casual',
  };

  try {
    // 2a. Transient 502 HTTP_503 on attempt 1 -> HTTP 200 on attempt 2
    {
      let calls = 0;
      globalThis.fetch = (async () => {
        calls++;
        if (calls === 1) {
          return new Response(
            JSON.stringify({
              success: false,
              error: 'The AI review service is temporarily unavailable. Please tap Try Again in a moment.',
              errorCode: 'HTTP_503',
            }),
            { status: 502, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            review: 'Loved the tea and welcoming staff at Tea Paradise. Super clean ambiance too!',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const t0 = Date.now();
      const res = await generateAiReview(basePayload);
      const ms = Date.now() - t0;
      assert(
        res.success === true && calls === 2 && typeof res.review === 'string' && res.review.includes('Tea Paradise'),
        'Auto-recovers from transient HTTP 502 (HTTP_503) on retry',
        `calls=${calls}, elapsed=${ms}ms`
      );
    }

    // 2b. Transient 429 RESOURCE_EXHAUSTED -> HTTP 200 on retry (with longer backoff >= 1100ms)
    {
      let calls = 0;
      globalThis.fetch = (async () => {
        calls++;
        if (calls === 1) {
          return new Response(
            JSON.stringify({
              success: false,
              error: 'The AI review service is busy right now.',
              errorCode: 'RESOURCE_EXHAUSTED',
            }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            review: 'Tea Paradise has great chai and friendly staff.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const t0 = Date.now();
      const res = await generateAiReview(basePayload);
      const ms = Date.now() - t0;
      assert(
        res.success === true && calls === 2 && ms >= 1050,
        'Auto-recovers from transient HTTP 429 with jittered >=1100ms backoff',
        `calls=${calls}, elapsed=${ms}ms`
      );
    }

    // 2c. Transient network glitch (TypeError: Failed to fetch) -> HTTP 200 on retry
    {
      let calls = 0;
      globalThis.fetch = (async () => {
        calls++;
        if (calls === 1) {
          throw new TypeError('Failed to fetch');
        }
        return new Response(
          JSON.stringify({
            success: true,
            review: 'Really enjoyed my visit to Tea Paradise!',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const res = await generateAiReview(basePayload);
      assert(
        res.success === true && calls === 2,
        'Auto-recovers from transient network failure',
        `calls=${calls}`
      );
    }

    // 2d. Permanent errors must NEVER auto-retry (calls === 1)
    const permanentCases = [
      { status: 403, errorCode: 'AI_DISABLED', label: '403 AI_DISABLED' },
      { status: 503, errorCode: 'API_KEY_MISSING', label: '503 API_KEY_MISSING' },
      { status: 429, errorCode: 'QUOTA_EXHAUSTED', label: '429 QUOTA_EXHAUSTED' },
      { status: 400, errorCode: 'MISSING_OPTIONS', label: '400 MISSING_OPTIONS' },
    ];
    for (const tc of permanentCases) {
      let calls = 0;
      globalThis.fetch = (async () => {
        calls++;
        return new Response(
          JSON.stringify({ success: false, error: `Permanent error ${tc.errorCode}`, errorCode: tc.errorCode }),
          { status: tc.status, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const res = await generateAiReview(basePayload);
      assert(
        res.success === false && calls === 1 && res.errorCode === tc.errorCode,
        `Permanent ${tc.label} does NOT auto-retry`,
        `calls=${calls}, errorCode=${res.errorCode}`
      );
    }

    // 2e. AbortSignal cancels immediately during retry backoff
    {
      let calls = 0;
      const controller = new AbortController();
      globalThis.fetch = (async () => {
        calls++;
        setTimeout(() => controller.abort(), 80);
        return new Response(
          JSON.stringify({ success: false, error: 'Temporarily unavailable', errorCode: 'HTTP_503' }),
          { status: 502, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      let aborted = false;
      try {
        await generateAiReview(basePayload, controller.signal);
      } catch (err: any) {
        aborted = err?.name === 'AbortError';
      }
      assert(aborted && calls === 1, 'AbortSignal cancels retry immediately during backoff', `calls=${calls}`);
    }

    // 2f. Malformed non-JSON HTTP 200 response handled safely without crash
    {
      let calls = 0;
      globalThis.fetch = (async () => {
        calls++;
        return new Response('<html>502 Bad Gateway</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }) as typeof fetch;

      const res = await generateAiReview(basePayload);
      assert(
        res.success === false && res.errorCode === 'INVALID_RESPONSE' && typeof res.error === 'string' && calls === 1,
        'Malformed non-JSON response returns safe INVALID_RESPONSE without crash',
        `calls=${calls}, error="${res.error}"`
      );
    }
  } finally {
    globalThis.fetch = origFetch;
  }
}

async function runVercelHandlerSelfContainedTest() {
  console.log('\n=== 3. VERCEL SERVERLESS HANDLER (/api/generate-review.ts) SELF-CONTAINED CHECK ===');
  const mod = await import('../api/generate-review');
  assert(typeof mod.default === 'function', 'api/generate-review.ts imports cleanly in ESM with default export');

  // Verify structured diagnostic log emits on missing API key without leaking any secret
  const origGeminiKey = process.env.GEMINI_API_KEY;
  const origGoogleKey = process.env.GOOGLE_API_KEY;
  const capturedLogs: string[] = [];
  const origConsoleError = console.error;
  console.error = (...args: any[]) => {
    capturedLogs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  };

  try {
    process.env.GEMINI_API_KEY = '';
    process.env.GOOGLE_API_KEY = '';

    let statusCode = 0;
    let body: any = null;
    const fakeReq = {
      method: 'POST',
      body: {
        cardId: '0008',
        businessName: 'Tea Paradise',
        category: 'Cafe',
        rating: 5,
        tags: ['Friendly staff'],
        language: 'en',
        tone: 'casual',
      },
    };
    const fakeRes = {
      setHeader() {},
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: any) {
        body = payload;
        return this;
      },
      end() {
        return this;
      },
    };

    await mod.default(fakeReq, fakeRes);
    const diagLine = capturedLogs.find((l) => l.includes('[3DBYSD AI DIAGNOSTIC]'));
    assert(
      statusCode === 503 && body?.errorCode === 'API_KEY_MISSING' && Boolean(diagLine),
      'Vercel handler logs structured [3DBYSD AI DIAGNOSTIC] on failure and returns HTTP 503',
      diagLine ? diagLine.slice(0, 140) : 'no diagnostic log'
    );
    if (diagLine) {
      const jsonPart = diagLine.slice(diagLine.indexOf('{'));
      const parsed = JSON.parse(jsonPart);
      const hasAllFields =
        typeof parsed.timestamp === 'string' &&
        typeof parsed.requestId === 'string' &&
        parsed.cardId === '0008' &&
        parsed.provider === 'google-gemini' &&
        typeof parsed.durationMs === 'number' &&
        typeof parsed.retryCount === 'number' &&
        !jsonPart.includes('AIza');
      assert(hasAllFields, 'Diagnostic log contains required fields with zero secret leakage', JSON.stringify(parsed));
    }
  } finally {
    console.error = origConsoleError;
    if (origGeminiKey !== undefined) process.env.GEMINI_API_KEY = origGeminiKey;
    else delete process.env.GEMINI_API_KEY;
    if (origGoogleKey !== undefined) process.env.GOOGLE_API_KEY = origGoogleKey;
    else delete process.env.GOOGLE_API_KEY;
  }
}

async function callLiveReviewApi(payload: GenerateReviewRequest): Promise<{
  status: number;
  ms: number;
  body: any;
}> {
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/generate-review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const ms = Date.now() - t0;
  const body = await res.json();
  return { status: res.status, ms, body };
}

async function runLiveConsecutiveAndConcurrentTests() {
  console.log('\n=== 4. LIVE 10 CONSECUTIVE GENERATIONS (MULTIPLE CARDS, LANGUAGES, TONES, KEYWORDS) ===');

  const [c0001, c0002, c0008] = await Promise.all([
    lookupCard('0001', { recordScan: false }),
    lookupCard('0002', { recordScan: false }),
    lookupCard('0008', { recordScan: false }),
  ]);

  assert(
    c0001.status === 'success' && c0002.status === 'success' && c0008.status === 'success',
    'Loaded live Firestore cards 0001, 0002, 0008',
    `0001=${c0001.card?.businessName}, 0002=${c0002.card?.businessName}, 0008=${c0008.card?.businessName}`
  );

  const consecutiveCases: Array<{ label: string; payload: GenerateReviewRequest }> = [
    {
      label: '1/10 Card 0008 EN casual',
      payload: {
        cardId: '0008',
        businessName: c0008.card?.businessName || 'Tea Paradise',
        category: c0008.card?.category || 'Cafe',
        rating: 5,
        tags: (c0008.card?.customKeywords || ['Great Tea', 'Friendly Staff']).slice(0, 2),
        keywords: (c0008.card?.customKeywords || ['Great Tea', 'Friendly Staff']).slice(0, 2),
        language: 'en',
        tone: 'casual',
      },
    },
    {
      label: '2/10 Card 0008 Hinglish warm',
      payload: {
        cardId: '0008',
        businessName: c0008.card?.businessName || 'Tea Paradise',
        category: c0008.card?.category || 'Cafe',
        rating: 5,
        tags: (c0008.card?.customKeywords || ['Great Tea', 'Clean Ambience']).slice(1, 3),
        keywords: (c0008.card?.customKeywords || ['Great Tea', 'Clean Ambience']).slice(1, 3),
        language: 'hinglish',
        tone: 'warm',
      },
    },
    {
      label: '3/10 Card 0008 EN professional (option change)',
      payload: {
        cardId: '0008',
        businessName: c0008.card?.businessName || 'Tea Paradise',
        category: c0008.card?.category || 'Cafe',
        rating: 5,
        tags: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 3),
        keywords: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 3),
        language: 'en',
        tone: 'professional',
      },
    },
    {
      label: '4/10 Card 0008 EN enthusiastic',
      payload: {
        cardId: '0008',
        businessName: c0008.card?.businessName || 'Tea Paradise',
        category: c0008.card?.category || 'Cafe',
        rating: 5,
        tags: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 2),
        keywords: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 2),
        language: 'en',
        tone: 'enthusiastic',
      },
    },
    {
      label: '5/10 Card 0008 Hinglish direct',
      payload: {
        cardId: '0008',
        businessName: c0008.card?.businessName || 'Tea Paradise',
        category: c0008.card?.category || 'Cafe',
        rating: 5,
        tags: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 1),
        keywords: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 1),
        language: 'hinglish',
        tone: 'direct',
      },
    },
    {
      label: '6/10 Card 0001 EN casual',
      payload: {
        cardId: '0001',
        businessName: c0001.card?.businessName || 'Business 0001',
        category: c0001.card?.category || 'Retail',
        rating: 5,
        tags: ['Quality products', 'Helpful staff'],
        keywords: ['Quality products', 'Helpful staff'],
        language: 'en',
        tone: 'casual',
      },
    },
    {
      label: '7/10 Card 0001 Hinglish warm',
      payload: {
        cardId: '0001',
        businessName: c0001.card?.businessName || 'Business 0001',
        category: c0001.card?.category || 'Retail',
        rating: 5,
        tags: ['Good pricing', 'Quick service'],
        keywords: ['Good pricing', 'Quick service'],
        language: 'hinglish',
        tone: 'warm',
      },
    },
    {
      label: '8/10 Card 0002 EN professional',
      payload: {
        cardId: '0002',
        businessName: c0002.card?.businessName || 'Business 0002',
        category: c0002.card?.category || 'Service',
        rating: 5,
        tags: (c0002.card?.customKeywords || ['Great experience']).slice(0, 2),
        keywords: (c0002.card?.customKeywords || ['Great experience']).slice(0, 2),
        language: 'en',
        tone: 'professional',
      },
    },
    {
      label: '9/10 Card 0002 Hinglish enthusiastic',
      payload: {
        cardId: '0002',
        businessName: c0002.card?.businessName || 'Business 0002',
        category: c0002.card?.category || 'Service',
        rating: 5,
        tags: (c0002.card?.customKeywords || ['Great experience']).slice(0, 3),
        keywords: (c0002.card?.customKeywords || ['Great experience']).slice(0, 3),
        language: 'hinglish',
        tone: 'enthusiastic',
      },
    },
    {
      label: '10/10 Card 0008 EN direct (try another version)',
      payload: {
        cardId: '0008',
        businessName: c0008.card?.businessName || 'Tea Paradise',
        category: c0008.card?.category || 'Cafe',
        rating: 5,
        tags: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 2),
        keywords: (c0008.card?.customKeywords || ['Great Tea']).slice(0, 2),
        language: 'en',
        tone: 'direct',
      },
    },
  ];

  let consecutiveOk = 0;
  const consecutiveLatencies: number[] = [];
  for (const c of consecutiveCases) {
    const r = await callLiveReviewApi(c.payload);
    consecutiveLatencies.push(r.ms);
    const ok = r.status === 200 && r.body?.success === true && typeof r.body?.review === 'string' && r.body.review.length >= 25;
    if (ok) consecutiveOk++;
    assert(
      ok,
      c.label,
      ok
        ? `HTTP ${r.status} in ${r.ms}ms (${r.body.review.length} chars): "${r.body.review.slice(0, 70)}..."`
        : `HTTP ${r.status} in ${r.ms}ms errorCode=${r.body?.errorCode} error="${r.body?.error}"`
    );
  }
  console.log(
    `Consecutive summary: ${consecutiveOk}/${consecutiveCases.length} succeeded | min=${Math.min(...consecutiveLatencies)}ms, max=${Math.max(...consecutiveLatencies)}ms`
  );

  console.log('\n=== 5. LIVE 6 SIMULTANEOUS CONCURRENT GENERATIONS ===');
  const concurrentPayloads: Array<{ label: string; payload: GenerateReviewRequest }> = [
    { label: 'C1 Card 0008 EN casual', payload: consecutiveCases[0].payload },
    { label: 'C2 Card 0008 Hinglish warm', payload: consecutiveCases[1].payload },
    { label: 'C3 Card 0001 EN casual', payload: consecutiveCases[5].payload },
    { label: 'C4 Card 0002 EN professional', payload: consecutiveCases[7].payload },
    { label: 'C5 Card 0008 EN enthusiastic', payload: consecutiveCases[3].payload },
    { label: 'C6 Card 0002 Hinglish enthusiastic', payload: consecutiveCases[8].payload },
  ];

  const concStart = Date.now();
  const concResults = await Promise.all(
    concurrentPayloads.map(async (item) => ({
      label: item.label,
      result: await callLiveReviewApi(item.payload),
    }))
  );
  const concTotalMs = Date.now() - concStart;

  let concOk = 0;
  for (const item of concResults) {
    const r = item.result;
    const ok = r.status === 200 && r.body?.success === true && typeof r.body?.review === 'string' && r.body.review.length >= 25;
    if (ok) concOk++;
    assert(
      ok,
      `Concurrent ${item.label}`,
      ok
        ? `HTTP ${r.status} in ${r.ms}ms (${r.body.review.length} chars)`
        : `HTTP ${r.status} in ${r.ms}ms errorCode=${r.body?.errorCode} error="${r.body?.error}"`
    );
  }
  console.log(`Concurrent summary: ${concOk}/${concurrentPayloads.length} succeeded in ${concTotalMs}ms total wall time`);

  console.log('\n=== 6. SIMULATED FAILURE FOLLOWED BY TRY AGAIN (IDENTICAL OPTIONS) ===');
  const origFetch = globalThis.fetch;
  let simulatedCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    simulatedCalls++;
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (simulatedCalls <= 2) {
      // Simulate both initial attempt and single auto-retry failing with 502 so user sees Try Again
      return new Response(
        JSON.stringify({
          success: false,
          error: 'The AI review service is temporarily unavailable. Please tap Try Again in a moment.',
          errorCode: 'HTTP_503',
        }),
        { status: 502, headers: { 'Content-Type': 'application/json' } }
      );
    }
    // User taps Try Again -> forward to live Express backend on port 3000
    const targetUrl = urlStr.startsWith('/') ? `${BASE}${urlStr}` : urlStr;
    return origFetch(targetUrl, init);
  }) as typeof fetch;

  try {
    const firstAttempt = await generateAiReview(consecutiveCases[0].payload);
    assert(
      firstAttempt.success === false && simulatedCalls === 2,
      'Initial call fails gracefully after 1 auto-retry when upstream stays down',
      `calls=${simulatedCalls}, error="${firstAttempt.error}"`
    );

    // Explicit Try Again with exact same options payload
    const tryAgainResult = await generateAiReview(consecutiveCases[0].payload);
    assert(
      tryAgainResult.success === true && typeof tryAgainResult.review === 'string' && tryAgainResult.review.length >= 25,
      'Explicit Try Again with identical options succeeds against live server',
      `review="${tryAgainResult.review?.slice(0, 75)}..."`
    );
  } finally {
    globalThis.fetch = origFetch;
  }
}

async function main() {
  await runUnitClassificationTests();
  await runClientRecoveryTests();
  await runVercelHandlerSelfContainedTest();
  await runLiveConsecutiveAndConcurrentTests();

  console.log(`\n========================================`);
  console.log(`INTERMITTENT RELIABILITY SUITE: ${passed} passed, ${failed} failed`);
  console.log(`========================================`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
