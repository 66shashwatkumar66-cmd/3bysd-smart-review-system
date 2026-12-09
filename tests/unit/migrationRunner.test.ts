import { describe, expect, it, vi } from 'vitest';
import { runMigrations, type MigrationStep } from '../../server/migrations/runner';

function step(id: string, run: MigrationStep['run']): MigrationStep {
  return { id, description: `step ${id}`, run };
}

describe('migration runner', () => {
  it('plans without applying and records results', async () => {
    const apply = vi.fn(async () => ({ changed: 3 }));
    const result = await runMigrations({
      steps: [step('a', apply)],
      apply: false,
      now: () => new Date('2026-01-01T00:00:00.000Z'),
    });

    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ apply: false }));
    expect(result.results.a).toMatchObject({ status: 'done', changed: 3, at: '2026-01-01T00:00:00.000Z' });
  });

  it('skips steps already marked done unless forced', async () => {
    const run = vi.fn(async () => ({ changed: 0 }));
    const checkpoint = { a: { status: 'done' as const, at: 'x', changed: 1 } };

    await runMigrations({ steps: [step('a', run)], checkpoint });
    expect(run).not.toHaveBeenCalled();

    await runMigrations({ steps: [step('a', run)], checkpoint, force: true });
    expect(run).toHaveBeenCalledOnce();
  });

  it('records failures and stops fail-fast runs', async () => {
    const second = vi.fn(async () => ({ changed: 1 }));
    const result = await runMigrations({
      steps: [
        step('boom', async () => {
          throw new Error('migration exploded');
        }),
        step('second', second),
      ],
    });

    expect(result.aborted).toBe(true);
    expect(result.results.boom).toMatchObject({ status: 'failed', error: 'migration exploded' });
    expect(result.results.second).toBeUndefined();
    expect(second).not.toHaveBeenCalled();
  });

  it('continues after a failure when failFast is false', async () => {
    const result = await runMigrations({
      failFast: false,
      steps: [
        step('boom', async () => {
          throw new Error('nope');
        }),
        step('ok', async () => ({ changed: 2 })),
      ],
    });

    expect(result.aborted).toBe(false);
    expect(result.results.boom.status).toBe('failed');
    expect(result.results.ok).toMatchObject({ status: 'done', changed: 2 });
  });

  it('persists checkpoints after every step', async () => {
    const saved: unknown[] = [];
    await runMigrations({
      steps: [step('a', async () => ({ changed: 1 })), step('b', async () => ({ changed: 2 }))],
      onCheckpoint: (checkpoint) => {
        saved.push({ ...checkpoint });
      },
    });
    expect(saved).toHaveLength(2);
    expect(Object.keys(saved[1] as object)).toEqual(['a', 'b']);
  });
});
