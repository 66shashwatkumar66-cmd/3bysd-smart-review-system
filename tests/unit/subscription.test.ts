import { describe, expect, it } from 'vitest';
import {
  formatDisplayDate,
  getPresetDates,
  getSubscriptionStatus,
  getTodayDateString,
  isSubscriptionAccessible,
  normalizeDateString,
  validateSubscriptionDates,
} from '../../src/utils/subscription';

describe('subscription boundaries', () => {
  it('treats a card with no dates as unconfigured and accessible', () => {
    expect(getSubscriptionStatus({}, '2026-06-15')).toBe('unconfigured');
    expect(isSubscriptionAccessible({}, '2026-06-15').accessible).toBe(true);
  });

  it('is upcoming before the start date', () => {
    const card = { subscriptionStartDate: '2026-07-01', subscriptionEndDate: '2026-07-31' };
    expect(getSubscriptionStatus(card, '2026-06-30')).toBe('upcoming');
    expect(isSubscriptionAccessible(card, '2026-06-30')).toMatchObject({
      accessible: false,
      status: 'upcoming',
    });
  });

  it('is active on both boundary dates (inclusive)', () => {
    const card = { subscriptionStartDate: '2026-07-01', subscriptionEndDate: '2026-07-31' };
    expect(getSubscriptionStatus(card, '2026-07-01')).toBe('active');
    expect(getSubscriptionStatus(card, '2026-07-31')).toBe('active');
    expect(isSubscriptionAccessible(card, '2026-07-31').accessible).toBe(true);
  });

  it('is expired one day after the end date', () => {
    const card = { subscriptionStartDate: '2026-07-01', subscriptionEndDate: '2026-07-31' };
    expect(getSubscriptionStatus(card, '2026-08-01')).toBe('expired');
    expect(isSubscriptionAccessible(card, '2026-08-01')).toMatchObject({
      accessible: false,
      status: 'expired',
    });
  });

  it('handles ISO timestamps and malformed dates without throwing', () => {
    expect(normalizeDateString('2026-07-01T00:00:00.000Z')).toBe('2026-07-01');
    expect(normalizeDateString('')).toBeNull();
    expect(normalizeDateString(null)).toBeNull();
    expect(getTodayDateString('2026-07-01T12:00:00.000Z')).toBe('2026-07-01');
  });

  it('rejects an end date before the start date', () => {
    expect(validateSubscriptionDates('2026-08-01', '2026-07-01')).toMatchObject({ valid: false });
    expect(validateSubscriptionDates('2026-07-01', '2026-08-01')).toEqual({ valid: true });
    expect(validateSubscriptionDates('01-07-2026', '2026-08-01')).toMatchObject({ valid: false });
  });

  it('creates preset ranges that include both endpoints', () => {
    const range = getPresetDates(1, '2026-01-01');
    expect(range.startDate).toBe('2026-01-01');
    expect(range.endDate).toBe('2026-01-31');
  });

  it('formats display dates and degrades safely', () => {
    expect(formatDisplayDate('2026-07-04')).toMatch(/2026/);
    expect(formatDisplayDate(undefined)).toBe('—');
  });
});
