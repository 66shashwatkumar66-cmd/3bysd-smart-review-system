import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  generateContent: vi.fn(),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: mocks.generateContent };
  },
  ThinkingLevel: { LOW: 'LOW' },
}));

import { generateReviewWithGemini } from '../../src/services/reviewGenerator';

describe('Gemini review generation', () => {
  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    mocks.generateContent.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('stops after one transient failover instead of retrying the provider repeatedly', async () => {
    mocks.generateContent
      .mockRejectedValueOnce(Object.assign(new Error('UNAVAILABLE'), { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('UNAVAILABLE'), { status: 503 }));

    const result = await generateReviewWithGemini({
      businessName: 'Test Cafe',
      rating: 5,
      tags: ['Friendly Staff'],
      language: 'en',
      tone: 'warm',
    });

    expect(result.success).toBe(false);
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });

  it('does not make a third call to vary a draft after model failover', async () => {
    const draft =
      'The cafe offered excellent service, delicious coffee, and a welcoming atmosphere throughout my visit. The staff were attentive, the space was clean, and everything arrived promptly. I would happily recommend this place to anyone seeking a relaxed and enjoyable cafe experience.';
    mocks.generateContent
      .mockRejectedValueOnce(Object.assign(new Error('UNAVAILABLE'), { status: 503 }))
      .mockResolvedValueOnce({ text: draft });

    const result = await generateReviewWithGemini({
      businessName: 'Test Cafe',
      rating: 5,
      tags: ['Friendly Staff'],
      language: 'en',
      tone: 'warm',
      recentDrafts: [draft],
    });

    expect(result.success).toBe(true);
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });
});
