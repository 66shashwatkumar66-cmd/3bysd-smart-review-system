/**
 * Minimal, dependency-free migration runner.
 *
 * The runner is deliberately conservative:
 *   - steps are idempotent by contract and are skipped once recorded as done;
 *   - `apply: false` (the default) must not mutate any store;
 *   - a checkpoint file can be persisted between runs;
 *   - a failing step never marks itself done.
 *
 * It is used by the local migration scripts and is safe to unit-test without
 * Firestore or credentials.
 */

export interface MigrationStepContext {
  apply: boolean;
  log: (message: string) => void;
}

export interface MigrationStepResult {
  changed: number;
  details?: string;
}

export interface MigrationStep {
  id: string;
  description: string;
  run: (context: MigrationStepContext) => Promise<MigrationStepResult>;
}

export type MigrationStatus = 'done' | 'failed' | 'skipped';

export interface MigrationCheckpointEntry {
  status: MigrationStatus;
  at: string;
  changed: number;
  details?: string;
  error?: string;
}

export type MigrationCheckpoint = Record<string, MigrationCheckpointEntry>;

export interface RunMigrationsOptions {
  steps: MigrationStep[];
  apply?: boolean;
  checkpoint?: MigrationCheckpoint;
  now?: () => Date;
  log?: (message: string) => void;
  onCheckpoint?: (checkpoint: MigrationCheckpoint) => Promise<void> | void;
  /** Re-run steps already marked done. Default false. */
  force?: boolean;
  /** Stop at the first failure. Default true. */
  failFast?: boolean;
}

export interface RunMigrationsResult {
  apply: boolean;
  results: MigrationCheckpoint;
  aborted: boolean;
}

export async function runMigrations(options: RunMigrationsOptions): Promise<RunMigrationsResult> {
  const apply = Boolean(options.apply);
  const now = options.now || (() => new Date());
  const log = options.log || (() => {});
  const results: MigrationCheckpoint = { ...(options.checkpoint || {}) };
  let aborted = false;

  for (const step of options.steps) {
    const previous = results[step.id];
    if (!options.force && previous?.status === 'done') {
      log(`skip ${step.id}: already done`);
      continue;
    }

    log(`${apply ? 'run' : 'plan'} ${step.id}: ${step.description}`);
    try {
      const result = await step.run({ apply, log });
      results[step.id] = {
        status: 'done',
        at: now().toISOString(),
        changed: result.changed,
        details: result.details,
      };
      log(`${step.id}: ${apply ? 'applied' : 'planned'} ${result.changed} change(s)`);
    } catch (err) {
      results[step.id] = {
        status: 'failed',
        at: now().toISOString(),
        changed: 0,
        error: (err as Error)?.message || 'unknown error',
      };
      log(`${step.id}: FAILED ${(err as Error)?.message || ''}`);
      if (options.failFast !== false) {
        aborted = true;
      }
    }

    if (options.onCheckpoint) {
      await options.onCheckpoint(results);
    }
    if (aborted) break;
  }

  return { apply, results, aborted };
}
