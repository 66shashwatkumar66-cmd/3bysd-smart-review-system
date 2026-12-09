import { ScanSource } from '../types';

/**
 * Pure URL/identifier helpers for QR and NFC cards.
 *
 * Kept free of Firebase and browser-storage imports so the public customer
 * bundle (and unit tests) can use them without pulling the Firestore SDK.
 */

/**
 * Extracts the target card ID from any supported path, hash, or query parameter format.
 * Preserves exact leading zeros (e.g. '0003' -> '0003').
 */
export function extractCardId(urlOrPath?: string): string | null {
  const locationPath =
    urlOrPath ??
    (typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}${window.location.hash}`
      : '');

  if (!locationPath) return null;

  try {
    // 1. Check path prefix: /r/:id, /c/:id, /review/:id, /nfc/:id
    const pathMatch = locationPath.match(/(?:^\/|\/)(?:r|c|review|nfc)\/([^/?#]+)/i);
    if (pathMatch && pathMatch[1]) {
      const decoded = decodeURIComponent(pathMatch[1]).trim();
      if (decoded) return decoded;
    }

    // 2. Check hash: #/r/:id or #0003
    if (locationPath.includes('#')) {
      const hashPart = locationPath.split('#')[1] || '';
      const hashRMatch = hashPart.match(/(?:^\/|\/)?(?:r|c|review|nfc)\/([^/?#]+)/i);
      if (hashRMatch && hashRMatch[1]) {
        const decoded = decodeURIComponent(hashRMatch[1]).trim();
        if (decoded) return decoded;
      }
      if (hashPart && !hashPart.includes('/') && !hashPart.includes('?')) {
        const decoded = decodeURIComponent(hashPart).replace(/^#/, '').trim();
        if (decoded) return decoded;
      }
    }

    // 3. Check query parameters: ?card=..., ?r=..., ?c=..., ?nfc=..., ?id=...
    if (locationPath.includes('?')) {
      const queryString = locationPath.split('?')[1]?.split('#')[0] || '';
      const params = new URLSearchParams(queryString);
      const qVal =
        params.get('card') ||
        params.get('r') ||
        params.get('c') ||
        params.get('nfc') ||
        params.get('id');
      if (qVal && qVal.trim()) {
        return qVal.trim();
      }
    }
  } catch {
    // Fallback if URL parsing fails
  }

  return null;
}

/**
 * Infers scan source (qr | nfc | direct) from current URL path/query.
 */
export function detectScanSource(urlOrPath?: string): ScanSource {
  const locationPath =
    urlOrPath ??
    (typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}${window.location.hash}`
      : '');
  const lower = locationPath.toLowerCase();
  if (lower.includes('/nfc/') || lower.includes('nfc=') || lower.includes('source=nfc')) {
    return 'nfc';
  }
  if (lower.includes('direct=true')) {
    return 'direct';
  }
  return 'qr';
}

/**
 * Validates whether a card ID has an acceptable, safe format.
 * Card IDs must be 1-64 characters, containing only alphanumeric characters, dashes, dots, or underscores.
 */
export function isValidCardId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  const clean = id.trim();
  if (clean.length === 0 || clean.length > 64) return false;
  if (clean === '.' || clean === '..') return false;
  return /^[a-zA-Z0-9_\-.]+$/.test(clean);
}
