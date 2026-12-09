import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';
import type { Firestore as ClientFirestore } from 'firebase/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { doc as clientDoc, getDoc, setDoc, updateDoc, increment } from 'firebase/firestore';
import type { CardRecord, ScanSource } from '../../src/types';
import { getSubscriptionStatus } from '../../src/utils/subscription';
import type { Logger } from '../observability/logger';

/**
 * Server-authoritative scan recording.
 *
 * Prefers the Admin SDK (rules bypass + transactions, so a scan can never be
 * applied twice). Falls back to the legacy client SDK when Admin credentials
 * are not configured; in that mode a process-local dedupe set prevents
 * duplicate writes from the same instance and Firestore rules still apply.
 */

export interface ScanRecordInput {
  card: CardRecord;
  eventId: string;
  source: ScanSource;
  route: string;
  userAgent: string;
  outcome: 'allowed' | 'expired' | 'upcoming' | 'disabled' | 'unassigned';
}

export interface ScanRecordResult {
  recorded: boolean;
  duplicate?: boolean;
}

export interface ScanRecorderDeps {
  adminDb?: AdminFirestore | null;
  getAdminDb?: () => Promise<AdminFirestore | null>;
  clientDb?: ClientFirestore | null;
  logger: Logger;
  now?: () => Date;
}

function makeLogId(cardId: string, eventId: string): string {
  const safeEvent = eventId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return `scan_${cardId}_${safeEvent}`.slice(0, 500);
}

function makeLogDocument(input: ScanRecordInput, date: Date): Record<string, unknown> {
  const iso = date.toISOString();
  return {
    id: makeLogId(input.card.id, input.eventId),
    eventId: input.eventId,
    cardId: input.card.id,
    businessName: (input.card.businessName || '').slice(0, 250),
    category: (input.card.category || '').slice(0, 250),
    assignedToEmail: (input.card.assignedToEmail || '').trim().toLowerCase().slice(0, 200),
    assignedToUid: (input.card.assignedToUid || '').trim().slice(0, 128),
    scannedAt: iso,
    source: input.source,
    outcome: input.outcome,
    subscriptionStatus: getSubscriptionStatus(input.card),
    route: input.route.slice(0, 300),
    userAgent: input.userAgent.slice(0, 300),
  };
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function createScanRecorder(deps: ScanRecorderDeps) {
  const now = deps.now || (() => new Date());
  const recentEvents = new Set<string>();
  const MAX_RECENT = 20_000;

  function remember(eventId: string): boolean {
    if (recentEvents.has(eventId)) return false;
    recentEvents.add(eventId);
    if (recentEvents.size > MAX_RECENT) {
      const oldest = recentEvents.values().next().value;
      if (oldest) recentEvents.delete(oldest);
    }
    return true;
  }

  async function recordWithAdmin(db: AdminFirestore, input: ScanRecordInput): Promise<ScanRecordResult> {
    const date = now();
    const log = makeLogDocument(input, date);
    const logRef = db.collection('scan_logs').doc(String(log.id));
    const cardRef = db.collection('cards').doc(input.card.id);
    const dailyRef = db.collection('analytics_daily').doc(dayKey(date));

    try {
      const recorded = await db.runTransaction(async (tx) => {
        const existing = await tx.get(logRef);
        if (existing.exists) return false;

        tx.set(logRef, log);
        tx.update(cardRef, {
          scansCount: FieldValue.increment(1),
          lastScannedAt: date.toISOString(),
          updatedAt: date.toISOString(),
        });
        tx.set(
          dailyRef,
          {
            date: dayKey(date),
            scans: FieldValue.increment(1),
            outcomes: { [input.outcome]: FieldValue.increment(1) },
            updatedAt: date.toISOString(),
          },
          { merge: true }
        );
        return true;
      });
      return { recorded, duplicate: !recorded };
    } catch (err) {
      deps.logger.warn('scan_admin_write_failed', { error: err, cardId: input.card.id });
      return { recorded: false };
    }
  }

  async function recordWithClient(db: ClientFirestore, input: ScanRecordInput): Promise<ScanRecordResult> {
    const date = now();
    const log = makeLogDocument(input, date);
    try {
      const logRef = clientDoc(db, 'scan_logs', String(log.id));
      const existing = await getDoc(logRef).catch(() => null);
      if (existing?.exists()) {
        return { recorded: false, duplicate: true };
      }
      await setDoc(logRef, log);
      await updateDoc(clientDoc(db, 'cards', input.card.id), {
        scansCount: increment(1),
        lastScannedAt: date.toISOString(),
        updatedAt: date.toISOString(),
      }).catch((err) => {
        deps.logger.warn('scan_counter_update_failed', { error: err, cardId: input.card.id });
      });
      return { recorded: true };
    } catch (err) {
      deps.logger.warn('scan_client_write_failed', { error: err, cardId: input.card.id });
      return { recorded: false };
    }
  }

  return {
    async record(input: ScanRecordInput): Promise<ScanRecordResult> {
      // Fast path: same-instance duplicate (React retry, double click, etc.).
      if (!remember(input.eventId)) {
        return { recorded: false, duplicate: true };
      }

      if (deps.adminDb) {
        return recordWithAdmin(deps.adminDb, input);
      }
      if (deps.getAdminDb) {
        const admin = await deps.getAdminDb();
        if (admin) return recordWithAdmin(admin, input);
      }
      if (deps.clientDb) {
        return recordWithClient(deps.clientDb, input);
      }
      return { recorded: false };
    },
  };
}

export type ScanRecorder = ReturnType<typeof createScanRecorder>;
