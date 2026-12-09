import { Advertisement } from '../types';
import {
  isSafeUrl,
  isAdCurrentlyEligible,
  sortAdsByPriority,
} from './adEligibility';

// Public (customer-facing) ad client. This module talks only to the server's
// public API — no Firebase imports — so the QR review route never downloads
// Firestore just to render a sponsored card.
const ADS_STORAGE_KEY = '3dbysd_smart_reviews_ads';
const API_BASE =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_BASE_URL
    ? String(import.meta.env.VITE_PUBLIC_BASE_URL).replace(/\/+$/, '')
    : '';

export { isSafeUrl, isAdCurrentlyEligible, sortAdsByPriority };

function isAdvertisement(value: unknown): value is Advertisement {
  return Boolean(value && typeof value === 'object' && typeof (value as any).id === 'string');
}

/**
 * Fetches publicly eligible advertisements from the server. Falls back to the
 * cached list (and then to an empty list) when the network is unavailable.
 */
export async function fetchAdsPublic(): Promise<Advertisement[]> {
  let adsList: Advertisement[] = [];

  try {
    const res = await fetch(`${API_BASE}/api/public/ads`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && Array.isArray(data.ads)) {
        adsList = data.ads.filter(isAdvertisement);
      }
    } else if (res.status !== 404) {
      console.warn('Public ads request failed with status', res.status);
    }
  } catch (err) {
    console.warn('Public ads request failed:', err);
  }

  if (adsList.length === 0 && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(ADS_STORAGE_KEY);
      const cached = raw ? JSON.parse(raw) : [];
      if (Array.isArray(cached)) {
        adsList = cached.filter(isAdvertisement);
      }
    } catch {
      // Ignore cache parse errors.
    }
  }

  if (typeof localStorage !== 'undefined' && adsList.length > 0) {
    try {
      localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(adsList));
    } catch {
      // Ignore quota/private-browsing errors.
    }
  }

  return sortAdsByPriority(adsList.filter(isAdCurrentlyEligible));
}

async function recordAdMetric(id: string, metric: 'impression' | 'click'): Promise<void> {
  if (!id) return;
  try {
    await fetch(`${API_BASE}/api/public/ads/${encodeURIComponent(id)}/${metric}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: '{}',
    });
  } catch {
    // Non-blocking fire-and-forget telemetry.
  }
}

/**
 * Records an ad impression through the server (best effort, non-blocking).
 */
export async function recordAdImpression(id: string): Promise<void> {
  await recordAdMetric(id, 'impression');
}

/**
 * Records an ad click through the server (best effort, non-blocking).
 */
export async function recordAdClick(id: string): Promise<void> {
  await recordAdMetric(id, 'click');
}
