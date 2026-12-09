import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/reviewGenerator', () => ({
  generateReviewWithGemini: vi.fn(),
  generateSmartFallbackReview: vi.fn(),
}));

import {
  createMemoryQuotaStore,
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
});
