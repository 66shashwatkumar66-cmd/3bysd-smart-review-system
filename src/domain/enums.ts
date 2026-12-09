/**
 * Canonical domain enumerations.
 *
 * These are the single source of truth for values that also appear in
 * Firestore rules and request schemas. `tests/unit/domainEnums.test.ts` parses
 * `firestore.rules` and fails if the two drift apart, so a rule change cannot
 * silently diverge from the TypeScript contract.
 */

/** Tone stored on a card (drives the default AI voice). */
export const CARD_REVIEW_TONES = [
  'enthusiastic',
  'friendly',
  'professional',
  'concise',
] as const;
export type CardReviewTone = (typeof CARD_REVIEW_TONES)[number];

/** Tone selected for a single AI generation request. */
export const AI_REVIEW_TONES = [
  'casual',
  'warm',
  'professional',
  'enthusiastic',
  'direct',
] as const;
export type AiReviewTone = (typeof AI_REVIEW_TONES)[number];

export const REVIEW_LANGUAGES = ['en', 'hinglish'] as const;
export type ReviewLanguageValue = (typeof REVIEW_LANGUAGES)[number];

/**
 * Ad placements the UI renders today. Firestore rules currently accept a
 * superset (top_banner, below_tags) for backward compatibility; the contract
 * test asserts this list stays a subset rather than pretending they match.
 */
export const AD_PLACEMENTS = [
  'below_biz_info',
  'between_sections',
  'below_draft',
  'footer',
  'disabled',
] as const;
export type AdPlacementValue = (typeof AD_PLACEMENTS)[number];

/** Extra placements rules still accept for older documents. */
export const LEGACY_AD_PLACEMENTS = ['top_banner', 'below_tags'] as const;

export const SCAN_SOURCES = ['qr', 'nfc', 'direct'] as const;
export type ScanSourceValue = (typeof SCAN_SOURCES)[number];

export const SCAN_OUTCOMES = [
  'allowed',
  'expired',
  'upcoming',
  'disabled',
  'unassigned',
] as const;
export type ScanOutcomeValue = (typeof SCAN_OUTCOMES)[number];

export const SUBSCRIPTION_STATUSES = ['unconfigured', 'upcoming', 'active', 'expired'] as const;
export type SubscriptionStatusValue = (typeof SUBSCRIPTION_STATUSES)[number];

export const USER_ROLES = ['master', 'restricted', 'member'] as const;
export type UserRoleValue = (typeof USER_ROLES)[number];
