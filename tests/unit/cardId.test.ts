import { describe, expect, it } from 'vitest';
import { detectScanSource, extractCardId, isValidCardId } from '../../src/utils/cardId';

describe('card identifier parsing (legacy-compatible)', () => {
  it.each([
    ['/r/0001', '0001'],
    ['/c/0003', '0003'],
    ['/review/abc-1', 'abc-1'],
    ['/nfc/0002?x=1', '0002'],
    ['/r/0001#top', '0001'],
    ['https://3dbysd.in/r/0042', '0042'],
    ['/some/path?card=0009', '0009'],
    ['/some/path?r=0010', '0010'],
    ['/some/path?c=0011', '0011'],
    ['/some/path?nfc=0012', '0012'],
    ['/some/path?id=0013', '0013'],
    ['/#/r/0014', '0014'],
    ['/#0015', '0015'],
  ])('extracts %s -> %s', (url, expected) => {
    expect(extractCardId(url)).toBe(expected);
  });

  it('returns null when no identifier is present', () => {
    expect(extractCardId('/')).toBeNull();
    expect(extractCardId('')).toBeNull();
    expect(extractCardId('/admin/cards')).toBeNull();
  });

  it('preserves leading zeros', () => {
    expect(extractCardId('/r/0003')).toBe('0003');
  });

  it('detects scan source', () => {
    expect(detectScanSource('/nfc/0001')).toBe('nfc');
    expect(detectScanSource('/r/0001?source=nfc')).toBe('nfc');
    expect(detectScanSource('/r/0001?direct=true')).toBe('direct');
    expect(detectScanSource('/r/0001')).toBe('qr');
  });

  it('validates ids conservatively', () => {
    expect(isValidCardId('0001')).toBe(true);
    expect(isValidCardId('abc_DEF-1.2')).toBe(true);
    expect(isValidCardId('')).toBe(false);
    expect(isValidCardId('..')).toBe(false);
    expect(isValidCardId('a/b')).toBe(false);
    expect(isValidCardId('x'.repeat(65))).toBe(false);
    expect(isValidCardId(null)).toBe(false);
  });
});
