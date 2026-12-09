import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/reviewGenerator', () => ({
  generateReviewWithGemini: vi.fn(),
  generateSmartFallbackReview: vi.fn(),
}));

import {
  createMemoryQuotaStore,
  createMemoryReviewCache,
  generateReviewUnified,
} from '../../src/services/aiReviewService';
import {
  generateReviewWithGemini,
  generateSmartFallbackReview,
} from '../../src/services/reviewGenerator';

const mockGenerate = vi.mocked(generateReviewWithGemini);
const mockFallback = vi.mocked(generateSmartFallbackReview);

const validInput = {
  cardId: '0001',
  businessName: 'Test Cafe',
  category: 'Cafe',
  rating: 5,
  tags: ['Friendly Staff'],
  language: 'en' as const,
  tone: 'warm' as const,
};

describe('unified AI review service', () => {
  beforeEach(() => {
    mockGenerate.mockReset();
    mockFallback.mockReset();
  });

  it('rejects a missing rating or invalid tone before the provider', async () => {
    const badRating = await generateReviewUnified({ ...validInput, rating: 9 });
    expect(badRating.success).toBe(false);
    expect(badRating.errorCode).toBe('INVALID_ARGUMENT');

    const badTone = await generateReviewUnified({ ...validInput, tone: 'sarcastic' });
    expect(badTone.success).toBe(false);
    expect(badTone.errorCode).toBe('INVALID_ARGUMENT');
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it('requires language and tone', async () => {
    const result = await generateReviewUnified({ ...validInput, language: undefined });
    expect(result.errorCode).toBe('MISSING_OPTIONS');
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it('passes validated input to the provider and records usage', async () => {
    mockGenerate.mockResolvedValue({
      success: true,
      review: 'Great place!',
      reviewText: 'Great place!',
      requestId: 'req-1',
      source: 'gemini',
    });
    const usage = vi.fn();

    const result = await generateReviewUnified(validInput, { usageSink: { record: usage } });

    expect(result.success).toBe(true);
    expect(result.review).toBe('Great place!');
    expect(mockGenerate).toHaveBeenCalledOnce();
    expect(usage).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'req-1', cardId: '0001', status: 'success' })
    );
  });

  it('enforces a per-card quota', async () => {
    mockGenerate.mockResolvedValue({ success: true, review: 'ok', requestId: 'r' });
    const quotaStore = createMemoryQuotaStore(() => 1_000_000);

    const first = await generateReviewUnified(validInput, {
      quotaStore,
      limits: { perCardPerHour: 2, globalPerHour: 100 },
    });
    const second = await generateReviewUnified(validInput, {
      quotaStore,
      limits: { perCardPerHour: 2, globalPerHour: 100 },
    });
    const third = await generateReviewUnified(validInput, {
      quotaStore,
      limits: { perCardPerHour: 2, globalPerHour: 100 },
    });

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(third.success).toBe(false);
    expect(third.errorCode).toBe('QUOTA_EXHAUSTED');
    expect(mockGenerate).toHaveBeenCalledTimes(2);
  });

  it('enforces a global quota across cards', async () => {
    mockGenerate.mockResolvedValue({ success: true, review: 'ok', requestId: 'r' });
    const quotaStore = createMemoryQuotaStore(() => 1_000_000);

    expect(
      (
        await generateReviewUnified(validInput, {
          quotaStore,
          limits: { perCardPerHour: 100, globalPerHour: 1 },
        })
      ).success
    ).toBe(true);
    const blocked = await generateReviewUnified(
      { ...validInput, cardId: '0002' },
      { quotaStore, limits: { perCardPerHour: 100, globalPerHour: 1 } }
    );
    expect(blocked.errorCode).toBe('QUOTA_EXHAUSTED');
  });

  it('uses the deterministic fallback only when explicitly enabled', async () => {
    mockGenerate.mockResolvedValue({
      success: false,
      error: 'busy',
      errorCode: 'TIMEOUT',
    });
    mockFallback.mockReturnValue('Fallback review text');

    const disabled = await generateReviewUnified(validInput, {
      quotaStore: createMemoryQuotaStore(() => 1_000_000),
      limits: { perCardPerHour: 100, globalPerHour: 100 },
    });
    expect(disabled.success).toBe(false);

    const enabled = await generateReviewUnified(validInput, {
      quotaStore: createMemoryQuotaStore(() => 1_000_000),
      limits: { perCardPerHour: 100, globalPerHour: 100 },
      allowFallback: true,
    });
    expect(enabled.success).toBe(true);
    expect(enabled.source).toBe('smart_fallback');
    expect(enabled.review).toBe('Fallback review text');
  });

  it('rejects unknown extra fields (mass-assignment guard)', async () => {
    const result = await generateReviewUnified({ ...validInput, isAdmin: true });
    expect(result.errorCode).toBe('INVALID_ARGUMENT');
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it('serves an identical request from cache without provider or quota cost', async () => {
    mockGenerate.mockResolvedValue({
      success: true,
      review: 'Cached review',
      reviewText: 'Cached review',
      requestId: 'req-cache',
      source: 'gemini',
    });
    const cache = createMemoryReviewCache({ now: () => 1_000_000, ttlMs: 60_000 });
    const usage = vi.fn();

    const first = await generateReviewUnified(validInput, {
      cache,
      allowCache: true,
      usageSink: { record: usage },
      quotaStore: createMemoryQuotaStore(() => 1_000_000),
      limits: { perCardPerHour: 1, globalPerHour: 1 },
    });
    const second = await generateReviewUnified(validInput, {
      cache,
      allowCache: true,
      usageSink: { record: usage },
      quotaStore: createMemoryQuotaStore(() => 1_000_000),
      limits: { perCardPerHour: 1, globalPerHour: 1 },
    });

    expect(first.source).toBe('gemini');
    expect(second.source).toBe('cache');
    expect(second.review).toBe('Cached review');
    expect(mockGenerate).toHaveBeenCalledOnce();
    expect(usage).toHaveBeenLastCalledWith(expect.objectContaining({ provider: 'cache' }));
  });

  it('keeps only two bounded recent drafts in the provider prompt', async () => {
    mockGenerate.mockResolvedValue({
      success: true,
      review: 'A helpful visit.',
      requestId: 'req-drafts',
      source: 'gemini',
    });

    await generateReviewUnified(
      {
        ...validInput,
        recentDrafts: ['a'.repeat(800), 'b'.repeat(800), 'c'.repeat(800)],
      },
      {
        cache: null,
        quotaStore: createMemoryQuotaStore(() => 1_000_000),
        limits: { perCardPerHour: 100, globalPerHour: 100 },
      }
    );

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        recentDrafts: ['a'.repeat(500), 'b'.repeat(500)],
      })
    );
  });

  it('expires cached reviews after the TTL', async () => {
    mockGenerate.mockResolvedValue({
      success: true,
      review: 'Fresh review',
      requestId: 'req-ttl',
      source: 'gemini',
    });
    let clock = 1_000_000;
    const cache = createMemoryReviewCache({ now: () => clock, ttlMs: 5_000 });

    await generateReviewUnified(validInput, { cache, allowCache: true });
    clock += 5_001;
    const second = await generateReviewUnified(validInput, { cache, allowCache: true });

    expect(second.source).toBe('gemini');
    expect(mockGenerate).toHaveBeenCalledTimes(2);
  });

  it('can disable the cache explicitly', async () => {
    mockGenerate.mockResolvedValue({
      success: true,
      review: 'No cache',
      requestId: 'req-nocache',
      source: 'gemini',
    });
    const cache = createMemoryReviewCache();

    await generateReviewUnified(validInput, { cache, allowCache: false });
    const second = await generateReviewUnified(validInput, { cache, allowCache: false });

    expect(second.source).toBe('gemini');
    expect(mockGenerate).toHaveBeenCalledTimes(2);
  });
});
