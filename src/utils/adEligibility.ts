import { Advertisement } from '../types';

/**
 * Pure advertisement eligibility helpers. No Firebase, no browser storage —
 * shared by the public API client, the admin screen and unit tests.
 */

/**
 * Validates that a destination URL uses safe protocols (http, https).
 */
export function isSafeUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

/**
 * Checks whether an advertisement is currently eligible for public display.
 */
export function isAdCurrentlyEligible(ad: Advertisement): boolean {
  if (!ad || ad.status !== 'active') return false;
  if (ad.placement === 'disabled') return false;

  const now = Date.now();
  if (ad.startDate) {
    const start = new Date(ad.startDate).getTime();
    if (!isNaN(start) && now < start) return false;
  }
  if (ad.endDate) {
    const end = new Date(ad.endDate).getTime();
    if (!isNaN(end) && now > end) return false;
  }

  return true;
}

/**
 * Sorts eligible ads by descending priority without mutating the input array.
 */
export function sortAdsByPriority(ads: Advertisement[]): Advertisement[] {
  return [...ads].sort((a, b) => (b.priority || 0) - (a.priority || 0));
}
