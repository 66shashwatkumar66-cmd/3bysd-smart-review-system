import type { CardRecord } from '../../src/types';
import { isSubscriptionAccessible } from '../../src/utils/subscription';

/**
 * Single source of truth for "may this card generate an AI review right now?".
 *
 * Used by the Express route and the Vercel adapter so the two deployments can
 * never disagree about disabled cards, unassigned cards, subscription state or
 * the per-card AI toggle.
 */

export type ReviewEntitlement =
  | { allowed: true }
  | {
      allowed: false;
      httpStatus: number;
      errorCode: string;
      message: string;
      subscriptionStatus?: string;
    };

export function evaluateReviewEntitlement(card: CardRecord): ReviewEntitlement {
  if (card.status === 'disabled') {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: 'CARD_DISABLED',
      message: 'This QR stand is currently disabled. Please contact the business for assistance.',
    };
  }

  if (card.status === 'available') {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: 'CARD_UNASSIGNED',
      message: 'This review stand is not configured yet. Please contact the business for assistance.',
    };
  }

  const subscription = isSubscriptionAccessible(card);
  if (!subscription.accessible) {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: 'SUBSCRIPTION_INACTIVE',
      message: subscription.customerMessage || 'This QR subscription is not active.',
      subscriptionStatus: subscription.status,
    };
  }

  if (card.aiReviewEnabled === false) {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: 'AI_DISABLED',
      message: 'AI Review Assistant is disabled for this card configuration.',
    };
  }

  return { allowed: true };
}
