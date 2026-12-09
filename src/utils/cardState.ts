import { CardRecord, ScanOutcome } from '../types';
import { isSubscriptionAccessible } from './subscription';

/**
 * Pure card-state helpers shared by the server and the public client.
 */

/**
 * Computes the customer-facing scan outcome from a card's status and dates.
 * Server-authoritative: the client never decides whether a scan counts.
 */
export function determineScanOutcome(card: CardRecord): ScanOutcome {
  if (card.status === 'disabled') return 'disabled';
  if (card.status === 'available') return 'unassigned';
  const access = isSubscriptionAccessible(card);
  if (!access.accessible) {
    return access.status === 'upcoming' ? 'upcoming' : 'expired';
  }
  return 'allowed';
}
