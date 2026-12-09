import { describe, expect, it } from 'vitest';
import { evaluateReviewEntitlement } from '../../server/services/reviewEntitlement';
import type { CardRecord } from '../../src/types';

function card(overrides: Partial<CardRecord> = {}): CardRecord {
  return {
    id: '0001',
    status: 'assigned',
    businessName: 'Demo',
    category: 'Cafe',
    googleReviewUrl: 'https://g.page/r/demo/review',
    notes: '',
    scansCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    subscriptionStartDate: '2020-01-01',
    subscriptionEndDate: '2999-12-31',
    ...overrides,
  };
}

describe('review entitlement', () => {
  it('allows an assigned, active, AI-enabled card', () => {
    expect(evaluateReviewEntitlement(card())).toEqual({ allowed: true });
  });

  it('treats missing subscription dates as backward-compatible/active', () => {
    expect(evaluateReviewEntitlement(card({ subscriptionStartDate: undefined, subscriptionEndDate: undefined }))).toEqual({
      allowed: true,
    });
  });

  it.each([
    ['disabled', card({ status: 'disabled' }), 'CARD_DISABLED'],
    ['unassigned', card({ status: 'available' }), 'CARD_UNASSIGNED'],
    ['expired', card({ subscriptionEndDate: '2000-01-01' }), 'SUBSCRIPTION_INACTIVE'],
    ['upcoming', card({ subscriptionStartDate: '2999-01-01' }), 'SUBSCRIPTION_INACTIVE'],
    ['ai disabled', card({ aiReviewEnabled: false }), 'AI_DISABLED'],
  ])('blocks %s cards server-side', (_label, input, errorCode) => {
    const result = evaluateReviewEntitlement(input);
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.errorCode).toBe(errorCode);
      expect(result.httpStatus).toBe(403);
    }
  });
});
