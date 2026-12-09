import type { CardLookupResult, CardRecord, ScanSource } from '../types';
import { isAdCurrentlyEligible, sortAdsByPriority } from '../utils/adEligibility';
import type { Advertisement } from '../types';
import { getCachedCard, updateLocalStorageCard } from '../utils/cardCache';
import { detectScanSource, isValidCardId } from '../utils/cardId';

/**
 * Customer-facing API client.
 *
 * The public QR/NFC page uses these server endpoints instead of talking to
 * Firestore directly. That keeps the Firestore SDK out of the customer bundle,
 * keeps public responses sanitized server-side, and lets the server enforce
 * card status, subscription and scan rules.
 */

const API_BASE =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_BASE_URL
    ? String(import.meta.env.VITE_PUBLIC_BASE_URL).replace(/\/+$/, '')
    : '';

const REQUEST_TIMEOUT_MS = 10_000;
const SCAN_DEDUPE_WINDOW_MS = 3_000;

function requestUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: init.signal ?? controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Authoritative public card lookup via the server API.
 * Uses the browser cache only for instant repeat paints / offline fallback.
 */
export async function lookupPublicCard(
  rawId: string,
  options: { signal?: AbortSignal } = {}
): Promise<CardLookupResult> {
  const cleanId = String(rawId || '').trim();

  if (!isValidCardId(cleanId)) {
    return {
      status: 'invalid_id',
      card: null,
      errorMessage: `"${cleanId}" is not a valid stand identifier.`,
    };
  }

  const cached = getCachedCard(cleanId);

  try {
    const res = await fetchWithTimeout(
      requestUrl(`/api/public/cards/${encodeURIComponent(cleanId)}`),
      { headers: { Accept: 'application/json' }, signal: options.signal }
    );

    if (res.status === 404) {
      return { status: 'not_found', card: null };
    }

    if (!res.ok) {
      if (cached) return { status: 'success', card: cached };
      return {
        status: 'error',
        card: null,
        isNetworkError: true,
        errorMessage: 'Unable to load this review stand right now.',
      };
    }

    const data = await res.json();
    if (data?.success && data.card) {
      const card = data.card as CardRecord;
      updateLocalStorageCard(card);
      return { status: 'success', card };
    }

    if (cached) return { status: 'success', card: cached };
    return { status: 'error', card: null, errorMessage: 'Invalid response from the review service.' };
  } catch {
    if (cached) return { status: 'success', card: cached };
    return {
      status: 'error',
      card: null,
      isNetworkError: true,
      errorMessage: 'Connection failed. Check your internet connection and try again.',
    };
  }
}

/**
 * Creates an event ID for idempotent scan recording. Exported for tests and
 * for callers that need to retry the same scan without double counting.
 */
export function createScanEventId(cardId: string, now = Date.now()): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `scan_${cardId}_${now}_${random}`;
}

/**
 * Records a public scan server-side. De-duplicated per card for a few seconds
 * so React StrictMode double-mounts and quick retries do not inflate counters.
 */
export async function recordPublicScan(
  cardId: string,
  options: { source?: ScanSource; eventId?: string; route?: string } = {}
): Promise<boolean> {
  if (!isValidCardId(cardId)) return false;

  if (typeof sessionStorage !== 'undefined') {
    try {
      const key = `3dbysd_last_scan_${cardId}`;
      const previous = Number(sessionStorage.getItem(key) || '0');
      if (previous && Date.now() - previous < SCAN_DEDUPE_WINDOW_MS) {
        return false;
      }
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      // Ignore storage restrictions; the server also de-duplicates event IDs.
    }
  }

  const eventId = options.eventId || createScanEventId(cardId);
  const source = options.source || detectScanSource();
  const route =
    options.route ||
    (typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`.slice(0, 300)
      : `/r/${cardId}`);

  try {
    const res = await fetchWithTimeout(
      requestUrl('/api/public/scans'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        keepalive: true,
        body: JSON.stringify({ cardId, eventId, source, route }),
      },
      8_000
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Public eligible ad list (already filtered server-side; filtered again for
 * defence in depth if a cached response is reused).
 */
export async function fetchPublicAds(): Promise<Advertisement[]> {
  try {
    const res = await fetchWithTimeout(requestUrl('/api/public/ads'), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!data?.success || !Array.isArray(data.ads)) return [];
    return sortAdsByPriority(
      (data.ads as Advertisement[]).filter(
        (ad) => ad && typeof ad.id === 'string' && isAdCurrentlyEligible(ad)
      )
    );
  } catch {
    return [];
  }
}
