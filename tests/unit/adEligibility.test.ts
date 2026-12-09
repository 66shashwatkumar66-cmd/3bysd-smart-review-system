import { describe, expect, it, vi } from 'vitest';
import { isAdCurrentlyEligible, isSafeUrl, sortAdsByPriority } from '../../src/utils/adEligibility';
import type { Advertisement } from '../../src/types';

function ad(overrides: Partial<Advertisement> = {}): Advertisement {
  return {
    id: 'ad-1',
    name: 'Test',
    advertiser: 'Test',
    headline: 'Test',
    targetUrl: 'https://example.com',
    placement: 'below_draft',
    status: 'active',
    priority: 10,
    impressions: 0,
    clicks: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('ad eligibility', () => {
  it('accepts a safe, active, in-window ad', () => {
    expect(isAdCurrentlyEligible(ad())).toBe(true);
  });

  it('rejects paused, disabled and scheduled ads', () => {
    expect(isAdCurrentlyEligible(ad({ status: 'paused' }))).toBe(false);
    expect(isAdCurrentlyEligible(ad({ placement: 'disabled' }))).toBe(false);
    expect(isAdCurrentlyEligible(ad({ startDate: '2999-01-01' }))).toBe(false);
    expect(isAdCurrentlyEligible(ad({ endDate: '2000-01-01' }))).toBe(false);
  });

  it('treats malformed dates as non-blocking', () => {
    expect(isAdCurrentlyEligible(ad({ startDate: 'not-a-date', endDate: 'also-bad' }))).toBe(true);
  });

  it('rejects unsafe ad destinations', () => {
    expect(isSafeUrl('https://example.com')).toBe(true);
    expect(isSafeUrl('http://example.com')).toBe(true);
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,x')).toBe(false);
    expect(isSafeUrl('')).toBe(false);
  });

  it('sorts by priority without mutating the input', () => {
    const input = [ad({ id: 'a', priority: 1 }), ad({ id: 'b', priority: 9 })];
    const sorted = sortAdsByPriority(input);
    expect(sorted.map((x) => x.id)).toEqual(['b', 'a']);
    expect(input.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('never throws on hostile input', () => {
    expect(isAdCurrentlyEligible(null as any)).toBe(false);
    expect(isSafeUrl(undefined as any)).toBe(false);
  });
});
