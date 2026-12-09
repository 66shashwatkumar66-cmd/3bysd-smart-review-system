import { describe, expect, it } from 'vitest';
import { finalizeReviewText, MAX_REVIEW_CHARS } from '../../src/services/reviewGenerator';

describe('review output normalization', () => {
  it('trims and collapses whitespace', () => {
    expect(finalizeReviewText('  Great   place!\n\nLoved it.  ')).toBe('Great place! Loved it.');
  });

  it('strips markup and script content', () => {
    expect(finalizeReviewText('<b>Great</b> food<script>alert(1)</script>')).toBe('Great food');
  });

  it('decodes common entities', () => {
    expect(finalizeReviewText('Fish &amp; chips&nbsp;were &quot;great&quot;')).toBe(
      'Fish & chips were "great"'
    );
  });

  it('caps long output at a word boundary', () => {
    const long = 'word '.repeat(500);
    const result = finalizeReviewText(long);
    expect(result.length).toBeLessThanOrEqual(MAX_REVIEW_CHARS);
    expect(result.endsWith('word')).toBe(true);
  });

  it('handles null/undefined without throwing', () => {
    expect(finalizeReviewText(null)).toBe('');
    expect(finalizeReviewText(undefined)).toBe('');
  });

  it('honors a custom cap', () => {
    expect(finalizeReviewText('one two three four', 9)).toBe('one two');
  });
});
