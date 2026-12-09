import { describe, expect, it } from 'vitest';
import { isSafeGoogleReviewUrl, isSafeHttpUrl, safeHttpUrlOrNull } from '../../src/utils/safeUrl';

describe('safeUrl', () => {
  it.each([
    'https://google.com/maps/place/x',
    'http://example.com',
    'https://3dbysd.in/r/0001',
    'https://www.google.co.in/search?q=x',
  ])('accepts %s', (url) => {
    expect(isSafeHttpUrl(url)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.example/path',
    '/relative/path',
    'https://exa mple.com',
    'https://example.com/\nSet-Cookie:x=y',
    '',
    null,
    undefined,
  ])('rejects %s', (url) => {
    expect(isSafeHttpUrl(url as any)).toBe(false);
  });

  it('returns a trimmed safe URL or null', () => {
    expect(safeHttpUrlOrNull('  https://example.com  ')).toBe('https://example.com');
    expect(safeHttpUrlOrNull('javascript:alert(1)')).toBeNull();
  });

  it('accepts Google review hosts and rejects lookalikes', () => {
    expect(isSafeGoogleReviewUrl('https://g.page/r/abc/review')).toBe(true);
    // Legitimate Google Maps short links share the goo.gl domain.
    expect(isSafeGoogleReviewUrl('https://maps.app.goo.gl/abc')).toBe(true);
    expect(isSafeGoogleReviewUrl('https://goo.gl/maps/abc')).toBe(true);
    expect(isSafeGoogleReviewUrl('https://google.com.evil.example/review')).toBe(false);
    expect(isSafeGoogleReviewUrl('https://evil.example/google.com/review')).toBe(false);
    expect(isSafeGoogleReviewUrl('javascript:alert(1)')).toBe(false);
  });
});
