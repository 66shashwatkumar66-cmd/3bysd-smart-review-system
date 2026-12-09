import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createScanRecorder } from '../../server/services/scanRecorder';
import type { Logger } from '../../server/observability/logger';
import type { CardRecord } from '../../src/types';

const firestoreMocks = vi.hoisted(() => ({
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  increment: vi.fn((n: number) => ({ __increment: n })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (_db: unknown, collectionName: string, id: string) => ({ collectionName, id }),
    getDoc: firestoreMocks.getDoc,
    setDoc: firestoreMocks.setDoc,
    updateDoc: firestoreMocks.updateDoc,
    increment: firestoreMocks.increment,
  };
});

const card: CardRecord = {
  id: '0001',
  status: 'assigned',
  businessName: 'Sunrise Sports',
  category: 'Sports Shop',
  googleReviewUrl: 'https://g.page/r/demo/review',
  notes: '',
  scansCount: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const logger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
} as unknown as Logger;

function input(eventId: string) {
  return {
    card,
    eventId,
    source: 'qr' as const,
    route: '/r/0001',
    userAgent: 'vitest',
    outcome: 'allowed' as const,
  };
}

/** Minimal Admin SDK double that records transaction writes. */
function fakeAdminDb(initialLogIds: string[] = []) {
  const docs = new Set(initialLogIds);
  const writes: string[] = [];
  const db = {
    collection(name: string) {
      return {
        doc(id: string) {
          return { path: `${name}/${id}`, name, id };
        },
      };
    },
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const tx = {
        async get(ref: { id: string }) {
          return { exists: docs.has(ref.id) };
        },
        set(ref: { id: string }, _data: unknown) {
          docs.add(ref.id);
          writes.push(`set:${ref.id}`);
        },
        update(ref: { path: string }) {
          writes.push(`update:${ref.path}`);
        },
      };
      return fn(tx);
    },
  };
  return { db: db as never, docs, writes };
}

describe('scan recorder', () => {
  beforeEach(() => {
    firestoreMocks.getDoc.mockReset();
    firestoreMocks.setDoc.mockReset();
    firestoreMocks.updateDoc.mockReset();
  });

  it('records a scan exactly once through the admin transaction', async () => {
    const { db, writes } = fakeAdminDb();
    const recorder = createScanRecorder({
      adminDb: db,
      logger,
      now: () => new Date('2026-02-01T10:00:00.000Z'),
    });

    const first = await recorder.record(input('evt-00000001'));
    const second = await recorder.record(input('evt-00000001'));

    expect(first).toEqual({ recorded: true, duplicate: false });
    expect(second).toEqual({ recorded: false, duplicate: true });
    // One scan_log set + one card update + one daily analytics set.
    expect(writes).toHaveLength(3);
  });

  it('deduplicates concurrent retries before any I/O happens', async () => {
    const { db, writes } = fakeAdminDb();
    const recorder = createScanRecorder({ adminDb: db, logger });

    const results = await Promise.all([
      recorder.record(input('evt-concurrent-1')),
      recorder.record(input('evt-concurrent-1')),
      recorder.record(input('evt-concurrent-1')),
    ]);

    expect(results.filter((r) => r.recorded)).toHaveLength(1);
    expect(results.filter((r) => r.duplicate)).toHaveLength(2);
    expect(writes).toHaveLength(3);
  });

  it('treats an existing log document as a duplicate', async () => {
    const eventId = 'evt-existing-1';
    const { db, writes } = fakeAdminDb([`scan_${card.id}_${eventId}`]);
    const recorder = createScanRecorder({ adminDb: db, logger });

    const result = await recorder.record(input(eventId));
    expect(result).toEqual({ recorded: false, duplicate: true });
    expect(writes).toHaveLength(0);
  });

  it('is idempotent for different events', async () => {
    const { db, writes } = fakeAdminDb();
    const recorder = createScanRecorder({ adminDb: db, logger });

    expect((await recorder.record(input('evt-a-00000001'))).recorded).toBe(true);
    expect((await recorder.record(input('evt-b-00000002'))).recorded).toBe(true);
    expect(writes).toHaveLength(6);
  });

  it('falls back to the client SDK and tolerates counter failures', async () => {
    firestoreMocks.getDoc.mockResolvedValue({ exists: () => false });
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.updateDoc.mockRejectedValue(new Error('permission-denied'));

    const recorder = createScanRecorder({ clientDb: {} as never, logger });
    const result = await recorder.record(input('evt-client-00001'));

    expect(result.recorded).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledOnce();
    expect(firestoreMocks.updateDoc).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith(
      'scan_counter_update_failed',
      expect.objectContaining({ cardId: card.id })
    );
  });
});
