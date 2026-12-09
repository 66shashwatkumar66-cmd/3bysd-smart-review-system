import { z } from 'zod';
import { createHash } from 'crypto';
import {
  generateReviewWithGemini,
  generateSmartFallbackReview,
  type GenerateReviewInput,
  type GenerateReviewOutput,
} from './reviewGenerator';

/**
 * Unified AI review service.
 *
 * Both the Express server and the Vercel serverless function call this module,
 * so validation, quotas, fallback and usage accounting cannot drift between
 * deployments. The heavy Gemini client stays in reviewGenerator.ts.
 */

export const reviewServiceInputSchema = z
  .object({
    cardId: z.string().trim().max(64).optional(),
    businessName: z.string().trim().max(160).optional(),
    category: z.string().trim().max(160).optional(),
    businessDescription: z.string().trim().max(500).optional(),
    rating: z.coerce.number().min(1).max(5),
    tags: z.array(z.string().trim().max(80)).max(25).optional(),
    keywords: z.array(z.string().trim().max(80)).max(25).optional(),
    notes: z.string().trim().max(400).optional(),
    language: z.enum(['en', 'hinglish']).optional(),
    tone: z
      .enum(['casual', 'warm', 'professional', 'enthusiastic', 'direct', 'friendly', 'concise'])
      .optional(),
    recentDrafts: z
      .array(z.string().max(1000))
      .max(6)
      .optional()
      .transform((drafts) => drafts?.slice(0, 2).map((draft) => draft.slice(0, 500))),
    aiReviewEnabled: z.boolean().optional(),
    requestId: z.string().trim().max(96).optional(),
  })
  .strict();

export type UnifiedReviewInput = z.infer<typeof reviewServiceInputSchema>;

export interface AiUsageEvent {
  requestId: string;
  cardId: string;
  provider: 'google-gemini' | 'fallback' | 'cache';
  status: 'success' | 'failure';
  errorCode?: string;
  durationMs: number;
  inputChars: number;
  outputChars: number;
}

export interface AiUsageSink {
  record(event: AiUsageEvent): void | Promise<void>;
}

export interface AiQuotaStore {
  consume(
    key: string,
    windowMs: number,
    max: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }>;
}

export interface AiReviewCache {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/**
 * Small in-process response cache.
 *
 * It absorbs duplicate taps and repeated demo generations without adding
 * infrastructure cost. Keys are SHA-256 hashes, so raw customer notes are never
 * used as map keys. Multi-instance deployments should replace it with a shared
 * cache implementing the same contract.
 */
export function createMemoryReviewCache(options: {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
} = {}): AiReviewCache {
  const ttlMs = Math.max(1_000, options.ttlMs ?? 10 * 60_000);
  const maxEntries = Math.max(1, options.maxEntries ?? 200);
  const now = options.now || Date.now;
  const entries = new Map<string, { value: string; expiresAt: number }>();

  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now()) {
        entries.delete(key);
        return null;
      }
      // Refresh LRU ordering.
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      if (!value) return;
      if (entries.size >= maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest) entries.delete(oldest);
      }
      entries.set(key, { value, expiresAt: now() + ttlMs });
    },
  };
}

function reviewCacheKey(input: UnifiedReviewInput): string {
  const payload = JSON.stringify({
    cardId: input.cardId || '',
    businessName: input.businessName || '',
    category: input.category || '',
    businessDescription: input.businessDescription || '',
    rating: input.rating,
    tags: input.tags || [],
    keywords: input.keywords || [],
    notes: input.notes || '',
    language: input.language,
    tone: input.tone,
    recentDrafts: input.recentDrafts || [],
  });
  return createHash('sha256').update(payload).digest('hex');
}

const defaultReviewCache = createMemoryReviewCache();

// Never share cached reviews between tests, and allow ops to disable it.
const CACHE_ENABLED_BY_DEFAULT =
  process.env.NODE_ENV !== 'test' && process.env.AI_RESPONSE_CACHE_DISABLED !== 'true';

export interface AiQuotaLimits {
  perCardPerHour: number;
  globalPerHour: number;
}

export const DEFAULT_QUOTA_LIMITS: AiQuotaLimits = {
  perCardPerHour: Number(process.env.AI_MAX_PER_CARD_PER_HOUR) || 30,
  globalPerHour: Number(process.env.AI_MAX_GLOBAL_PER_HOUR) || 1000,
};

export function createMemoryQuotaStore(now: () => number = Date.now): AiQuotaStore {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return {
    async consume(key, windowMs, max) {
      const currentTime = now();
      if (buckets.size > 5000) {
        for (const [bucketKey, bucket] of buckets) {
          if (bucket.resetAt <= currentTime) buckets.delete(bucketKey);
        }
      }
      const existing = buckets.get(key);
      const bucket =
        existing && existing.resetAt > currentTime
          ? existing
          : { count: 0, resetAt: currentTime + windowMs };
      bucket.count += 1;
      buckets.set(key, bucket);
      return {
        allowed: bucket.count <= max,
        remaining: Math.max(0, max - bucket.count),
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - currentTime) / 1000)),
      };
    },
  };
}

const defaultQuotaStore = createMemoryQuotaStore();

const FALLBACK_ELIGIBLE_CODES = new Set([
  'TIMEOUT',
  'EMPTY_RESPONSE',
  'RESOURCE_EXHAUSTED',
  'QUOTA_EXHAUSTED',
  'SERVER_ERROR',
  'NETWORK_ERROR',
]);

function safeCount(value: unknown, max: number): number {
  return Array.isArray(value) ? value.slice(0, max).length : 0;
}

export async function generateReviewUnified(
  rawInput: unknown,
  options: {
    quotaStore?: AiQuotaStore;
    usageSink?: AiUsageSink;
    limits?: Partial<AiQuotaLimits>;
    allowFallback?: boolean;
    cache?: AiReviewCache | null;
    allowCache?: boolean;
    now?: () => number;
  } = {}
): Promise<GenerateReviewOutput> {
  const now = options.now || Date.now;
  const startedAt = now();
  const parsed = reviewServiceInputSchema.safeParse(rawInput);

  if (!parsed.success) {
    const message =
      parsed.error.issues[0]?.path.join('.') === 'rating'
        ? 'Please choose a star rating between 1 and 5.'
        : 'Some review details were invalid. Please adjust them and try again.';
    return { success: false, error: message, message, errorCode: 'INVALID_ARGUMENT' };
  }

  const input = parsed.data;
  if (!input.language || !input.tone) {
    const message = 'Select your preferred language and tone to generate your review.';
    return { success: false, error: message, message, errorCode: 'MISSING_OPTIONS' };
  }

  // Cache hits are free: they consume no provider call and no quota.
  const cache = options.cache === null ? null : options.cache || defaultReviewCache;
  const cacheEnabled = options.allowCache ?? CACHE_ENABLED_BY_DEFAULT;
  const cacheKey = cache && cacheEnabled ? reviewCacheKey(input) : '';
  if (cache && cacheEnabled) {
    const cached = cache.get(cacheKey);
    if (cached && cached.trim()) {
      if (options.usageSink) {
        try {
          await options.usageSink.record({
            requestId: input.requestId || 'cache',
            cardId: input.cardId || 'unspecified',
            provider: 'cache',
            status: 'success',
            durationMs: now() - startedAt,
            inputChars: 0,
            outputChars: cached.length,
          });
        } catch {
          // Usage accounting must never fail a customer request.
        }
      }
      return {
        success: true,
        review: cached,
        reviewText: cached,
        source: 'cache',
        requestId: input.requestId,
      };
    }
  }

  const limits = { ...DEFAULT_QUOTA_LIMITS, ...(options.limits || {}) };
  const quotaStore = options.quotaStore || defaultQuotaStore;
  const cardKey = `ai:card:${input.cardId || 'unspecified'}`;

  const cardQuota = await quotaStore.consume(cardKey, 3_600_000, limits.perCardPerHour);
  if (!cardQuota.allowed) {
    const message =
      'This review stand has reached its AI draft limit for now. You can still write your review directly on Google.';
    return { success: false, error: message, message, errorCode: 'QUOTA_EXHAUSTED' };
  }

  const globalQuota = await quotaStore.consume('ai:global', 3_600_000, limits.globalPerHour);
  if (!globalQuota.allowed) {
    const message = 'The AI review service is busy right now. Please try again in a few minutes.';
    return { success: false, error: message, message, errorCode: 'QUOTA_EXHAUSTED' };
  }

  const generatorInput: GenerateReviewInput = {
    ...input,
    rating: input.rating,
  } as GenerateReviewInput;

  let result = await generateReviewWithGemini(generatorInput);
  let provider: AiUsageEvent['provider'] = 'google-gemini';

  const allowFallback =
    options.allowFallback ?? String(process.env.AI_SMART_FALLBACK_ENABLED || '').toLowerCase() === 'true';

  if (!result.success && allowFallback && FALLBACK_ELIGIBLE_CODES.has(result.errorCode || '')) {
    const fallback = generateSmartFallbackReview(
      String(input.businessName || 'this business'),
      String(input.category || 'Local Business'),
      String(input.businessDescription || ''),
      input.rating,
      input.tags || input.keywords || [],
      String(input.notes || ''),
      input.language,
      input.tone === 'friendly' ? 'warm' : input.tone === 'concise' ? 'direct' : input.tone,
      input.recentDrafts || []
    );
    if (fallback) {
      provider = 'fallback';
      result = {
        success: true,
        review: fallback,
        reviewText: fallback,
        source: 'smart_fallback',
        requestId: result.requestId || input.requestId,
        toneUsed: input.tone === 'friendly' ? 'warm' : input.tone === 'concise' ? 'direct' : input.tone,
        languageUsed: input.language,
      };
    }
  }

  const usage: AiUsageEvent = {
    requestId: result.requestId || input.requestId || 'unspecified',
    cardId: input.cardId || 'unspecified',
    provider,
    status: result.success ? 'success' : 'failure',
    errorCode: result.errorCode,
    durationMs: now() - startedAt,
    inputChars:
      String(input.notes || '').length +
      String(input.businessDescription || '').length +
      safeCount(input.tags || input.keywords, 25) * 20,
    outputChars: String(result.review || result.reviewText || '').length,
  };

  if (result.success && cache && cacheEnabled) {
    const text = result.review || result.reviewText;
    if (text) cache.set(cacheKey, text);
  }

  if (options.usageSink) {
    try {
      await options.usageSink.record(usage);
    } catch {
      // Usage accounting must never fail a customer request.
    }
  }

  return result;
}

/** Console-only sink for serverless environments. */
export function createConsoleUsageSink(): AiUsageSink {
  return {
    record(event) {
      console.log('[3DBYSD AI USAGE]', JSON.stringify(event));
    },
  };
}
