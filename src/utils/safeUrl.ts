/**
 * URL safety helpers.
 *
 * Every URL that is stored by an admin and later rendered as an `href`, opened
 * with `window.location`, or sent to `res.redirect` must pass through here.
 * Only absolute http(s) URLs are accepted; `javascript:`, `data:`, `vbscript:`,
 * protocol-relative (`//evil.com`) and control-character tricks are rejected.
 */

const SAFE_PROTOCOLS = new Set(['http:', 'https:']);

export function isSafeHttpUrl(input?: string | null): boolean {
  if (!input || typeof input !== 'string') return false;
  const trimmed = input.trim();
  if (!trimmed) return false;

  // Reject whitespace/control characters used for header or scheme smuggling.
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) return false;

  // Require an explicit absolute http(s) scheme; reject protocol-relative URLs.
  if (!/^https?:\/\//i.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    return SAFE_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export function safeHttpUrlOrNull(input?: string | null): string | null {
  return isSafeHttpUrl(input) ? String(input).trim() : null;
}

/** Google review destinations are ordinary https URLs, sometimes shortened. */
export function isSafeGoogleReviewUrl(input?: string | null): boolean {
  if (!isSafeHttpUrl(input)) return false;
  try {
    const host = new URL(String(input).trim()).hostname.toLowerCase();
    return (
      host === 'google.com' ||
      host.endsWith('.google.com') ||
      host === 'g.page' ||
      host.endsWith('.g.page') ||
      host === 'goo.gl' ||
      host.endsWith('.goo.gl') ||
      host === 'google.co.in' ||
      host.endsWith('.google.co.in')
    );
  } catch {
    return false;
  }
}
