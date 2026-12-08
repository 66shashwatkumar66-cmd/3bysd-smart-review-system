/**
 * URL utility to generate reliable, scan-ready public URLs for QR Codes and NFC tags.
 *
 * There is no hardcoded deployment host. Resolution order:
 *   1. `3dbysd_custom_base_url` (admin override in the customizer)
 *   2. the active browser origin
 *   3. `VITE_PUBLIC_BASE_URL` (build-time env)
 */

function readConfiguredBaseUrl(): string {
  try {
    const envUrl = (import.meta as any)?.env?.VITE_PUBLIC_BASE_URL;
    if (typeof envUrl === 'string' && /^https?:\/\//i.test(envUrl.trim())) {
      return envUrl.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  return '';
}

const CONFIGURED_PUBLIC_BASE_URL = readConfiguredBaseUrl();

/** Configured production base URL, or empty when the origin must be used. */
export const PUBLIC_CLOUD_DEV_URL = CONFIGURED_PUBLIC_BASE_URL;

export function getPublicBaseUrl(): string {
  // 1. User manual override from settings/customizer (e.g. custom domain)
  try {
    const custom = localStorage.getItem('3dbysd_custom_base_url');
    if (custom && custom.trim().startsWith('http')) {
      return custom.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }

  // 2. Active browser origin is the exact host the app is mounted on.
  if (typeof window !== 'undefined' && window.location) {
    const { origin } = window.location;
    if (origin && origin.startsWith('http')) {
      return origin.replace(/\/+$/, '');
    }
  }

  // 3. Build-time configuration.
  return CONFIGURED_PUBLIC_BASE_URL;
}

/**
 * Returns scan URL for browser testing, simulators, and in-app clicks.
 */
export function getCardScanUrl(cardId: string): string {
  const cleanId = String(cardId).trim();
  const base = getPublicBaseUrl();
  return `${base}/r/${encodeURIComponent(cleanId)}`;
}

/**
 * Returns NFC hardware tag payload URL.
 * Also supports direct hash/param compatibility so it always loads the review generator.
 */
export function getNfcCardUrl(cardId: string): string {
  return getCardScanUrl(cardId);
}

/**
 * Returns the phone-scannable URL. Prefers an explicitly configured public
 * base URL; otherwise falls back to the current origin.
 */
export function getExternalPhoneScanUrl(cardId: string): string {
  const cleanId = String(cardId).trim();
  const base = CONFIGURED_PUBLIC_BASE_URL || getPublicBaseUrl();
  return `${base}/r/${encodeURIComponent(cleanId)}`;
}
