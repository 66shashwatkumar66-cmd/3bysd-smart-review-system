import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  AD_PLACEMENTS,
  AI_REVIEW_TONES,
  CARD_REVIEW_TONES,
  LEGACY_AD_PLACEMENTS,
  REVIEW_LANGUAGES,
  SCAN_OUTCOMES,
  SCAN_SOURCES,
  SUBSCRIPTION_STATUSES,
  USER_ROLES,
} from '../../src/domain/enums';

/**
 * Schema contract test.
 *
 * Firestore rules are a second implementation of the domain vocabulary. This
 * test parses the rules file and fails when the two drift, which is how the
 * original enum-drift findings (DATA-01/02/03) were able to happen unnoticed.
 */

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rules = fs.readFileSync(rulesPath, 'utf8');

function quotedArrayAfter(marker: string, from = 0): string[] {
  const markerIndex = rules.indexOf(marker, from);
  expect(markerIndex, `marker not found in firestore.rules: ${marker}`).toBeGreaterThan(-1);
  const start = rules.indexOf('[', markerIndex);
  const end = rules.indexOf(']', start);
  expect(start, `array start not found after: ${marker}`).toBeGreaterThan(-1);
  expect(end, `array end not found after: ${marker}`).toBeGreaterThan(start);
  return [...rules.slice(start + 1, end).matchAll(/'([^']+)'/g)].map((match) => match[1]);
}

function assertNoDuplicates(values: readonly string[]): void {
  expect(new Set(values).size).toBe(values.length);
}

function expectSameSet(actual: readonly string[], expected: readonly string[]): void {
  expect([...actual].sort()).toEqual([...expected].sort());
}

describe('domain enum contract', () => {
  it('has no duplicate enum values', () => {
    for (const values of [
      CARD_REVIEW_TONES,
      AI_REVIEW_TONES,
      REVIEW_LANGUAGES,
      AD_PLACEMENTS,
      LEGACY_AD_PLACEMENTS,
      SCAN_SOURCES,
      SCAN_OUTCOMES,
      SUBSCRIPTION_STATUSES,
      USER_ROLES,
    ]) {
      assertNoDuplicates(values);
    }
  });

  it('matches the stored card reviewTone allowlist in firestore.rules', () => {
    expectSameSet(quotedArrayAfter('data.reviewTone in'), CARD_REVIEW_TONES);
  });

  it('covers every ad placement the rules accept', () => {
    expectSameSet(quotedArrayAfter('data.placement in'), [
      ...AD_PLACEMENTS,
      ...LEGACY_AD_PLACEMENTS,
    ]);
  });

  it('matches scan source, outcome and subscription status validation', () => {
    expectSameSet(quotedArrayAfter('data.source in'), SCAN_SOURCES);
    expectSameSet(quotedArrayAfter('data.outcome in'), SCAN_OUTCOMES);
    expectSameSet(quotedArrayAfter('data.subscriptionStatus in'), SUBSCRIPTION_STATUSES);
  });

  it('keeps user roles aligned with the permission matrix', () => {
    expectSameSet(
      quotedArrayAfter('data.role in', rules.indexOf('function isValidUserData')),
      USER_ROLES
    );
  });

  it('allows the revocation fields that the user type already declares', () => {
    const userValidator = rules.slice(
      rules.indexOf('function isValidUserData'),
      rules.indexOf('function isValidAdData')
    );
    expect(userValidator).toContain("'accessRevoked'");
    expect(userValidator).toContain("'revokedAt'");
    expect(userValidator).toContain("isOptionalBool(data, 'accessRevoked')");
    expect(userValidator).toContain("isOptionalString(data, 'revokedAt', 64)");
  });
});
