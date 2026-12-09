/**
 * Local micro-benchmarks for hot pure functions.
 *
 *   npm run bench
 *
 * These are deterministic CPU measurements on the current machine, not load
 * tests. They exist to catch accidental order-of-magnitude regressions in the
 * request path (URL parsing, schema validation, entitlement, output cleanup,
 * permission checks) without requiring network access or credentials.
 */

import { performance } from 'node:perf_hooks';
import { extractCardId, isValidCardId } from '../../src/utils/cardId';
import { isSafeHttpUrl } from '../../src/utils/safeUrl';
import { evaluateReviewEntitlement } from '../../server/services/reviewEntitlement';
import { can, resolveRole } from '../../server/security/permissions';
import { reviewServiceInputSchema } from '../../src/services/aiReviewService';
import { finalizeReviewText } from '../../src/services/reviewGenerator';
import type { CardRecord } from '../../src/types';

interface Benchmark {
  name: string;
  iterations: number;
  run: (iteration: number) => void;
}

const reviewInput = {
  cardId: '0001',
  businessName: 'Sunrise Sports',
  category: 'Sports Shop',
  businessDescription: 'A neighbourhood sports store with friendly staff.',
  rating: 5,
  tags: ['Friendly Staff', 'Great Selection', 'Good Prices'],
  notes: 'Visited on a Saturday.',
  language: 'hinglish' as const,
  tone: 'warm' as const,
};

const assignedCard: CardRecord = {
  id: '0001',
  status: 'assigned',
  businessName: 'Sunrise Sports',
  category: 'Sports Shop',
  googleReviewUrl: 'https://g.page/r/demo/review',
  notes: '',
  aiReviewEnabled: true,
  scansCount: 42,
  subscriptionStartDate: '2026-01-01',
  subscriptionEndDate: '2026-12-31',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const longGenerated =
  'The staff were incredibly welcoming and helped me find exactly what I needed. '.repeat(20);

const benchmarks: Benchmark[] = [
  {
    name: 'extractCardId (path)',
    iterations: 100_000,
    run: () => void extractCardId('/r/0001?source=qr'),
  },
  {
    name: 'isValidCardId',
    iterations: 500_000,
    run: (i) => void isValidCardId(`card-${i % 1000}`),
  },
  {
    name: 'isSafeHttpUrl',
    iterations: 200_000,
    run: () => void isSafeHttpUrl('https://g.page/r/demo/review'),
  },
  {
    name: 'evaluateReviewEntitlement',
    iterations: 200_000,
    run: () => void evaluateReviewEntitlement(assignedCard),
  },
  {
    name: 'permission can()',
    iterations: 1_000_000,
    run: () => void can('restricted', 'cards:read_own'),
  },
  {
    name: 'resolveRole',
    iterations: 500_000,
    run: () => void resolveRole({ email: 'a@b.c', emailVerified: true, storedRole: 'restricted', masterEmail: 'm@x.y' }),
  },
  {
    name: 'zod review input parse',
    iterations: 50_000,
    run: () => void reviewServiceInputSchema.safeParse(reviewInput),
  },
  {
    name: 'finalizeReviewText (1.4 KB)',
    iterations: 50_000,
    run: () => void finalizeReviewText(longGenerated),
  },
];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function formatUs(ms: number): string {
  return ms < 0.001 ? `${(ms * 1_000_000).toFixed(0)} ns` : `${ms.toFixed(4)} ms`;
}

console.log(`Micro-benchmarks on Node ${process.version} (${process.platform}/${process.arch})\n`);
console.log(
  ['benchmark', 'ops/sec', 'p50', 'p95', 'p99'].map((h, i) => h.padEnd(i === 0 ? 34 : 12)).join('')
);

let failures = 0;
for (const benchmark of benchmarks) {
  // Warm up so JIT compilation is not part of the measurement.
  for (let i = 0; i < Math.min(2_000, benchmark.iterations); i += 1) benchmark.run(i);

  const samples: number[] = [];
  const batch = 1_000;
  let elapsedTotal = 0;
  for (let start = 0; start < benchmark.iterations; start += batch) {
    const count = Math.min(batch, benchmark.iterations - start);
    const t0 = performance.now();
    for (let i = 0; i < count; i += 1) benchmark.run(start + i);
    const elapsed = performance.now() - t0;
    elapsedTotal += elapsed;
    samples.push(elapsed / count);
  }

  samples.sort((a, b) => a - b);
  const opsPerSecond = benchmark.iterations / (elapsedTotal / 1000);
  const cells = [
    benchmark.name.padEnd(34),
    Math.round(opsPerSecond).toLocaleString('en-US').padEnd(12),
    formatUs(percentile(samples, 50)).padEnd(12),
    formatUs(percentile(samples, 95)).padEnd(12),
    formatUs(percentile(samples, 99)).padEnd(12),
  ];
  console.log(cells.join(''));

  // Very generous sanity floors: a modern machine handles all of these far
  // faster. A failure here means something pathological changed.
  const floors: Record<string, number> = {
    'extractCardId (path)': 50_000,
    isValidCardId: 100_000,
    isSafeHttpUrl: 50_000,
    evaluateReviewEntitlement: 50_000,
    'permission can()': 200_000,
    resolveRole: 100_000,
    'zod review input parse': 5_000,
    'finalizeReviewText (1.4 KB)': 5_000,
  };
  if (opsPerSecond < (floors[benchmark.name] || 0)) {
    failures += 1;
    console.error(`  ✗ below sanity floor: ${Math.round(opsPerSecond)} ops/sec`);
  }
}

if (failures > 0) {
  console.error(`\n${failures} benchmark(s) below the sanity floor.`);
  process.exitCode = 1;
} else {
  console.log('\nAll benchmarks above sanity floors.');
}
