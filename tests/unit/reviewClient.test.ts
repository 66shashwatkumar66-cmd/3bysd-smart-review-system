import { describe, expect, it, vi } from 'vitest';
import { generateAiReview } from '../../src/utils/reviewClient';

describe('review client', () => {
  it('does not automatically repeat quota/transient failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: 'The AI review service is busy right now.',
          errorCode: 'RESOURCE_EXHAUSTED',
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateAiReview({
      businessName: 'Test Cafe',
      rating: 5,
      tags: [],
      language: 'en',
      tone: 'warm',
    });

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('RESOURCE_EXHAUSTED');
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
