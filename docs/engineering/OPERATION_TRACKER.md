# OPERATION: COMPLETE SYSTEM TRANSFORMATION V2.0 — Tracker

**Started:** 2026-12-09
**Mode:** Local, reversible, compatibility-first
**Baseline commit:** `aeffeaf` — `SLIOTUINAND OPTIMIZRING`
**Design:** `docs/engineering/PROJECT_TRANSFORMATION_BLUEPRINT.md`
**Finding status:** `docs/engineering/FINDINGS_REVALIDATION.md`

> This tracker is persistent. Update it after every phase with measured evidence.
> "Done" means implemented **and** verified. Blocked items require external
> approval/credentials and must never be simulated or claimed as done.

---

## Status legend

| Status | Meaning |
|---|---|
| ✅ DONE | Implemented and verified with evidence |
| 🟡 PARTIAL | Meaningful progress; residual work documented |
| ⛔ BLOCKED | Cannot proceed without approval/credentials/external action |
| ⬜ NOT STARTED | No implementation yet |

---

## Phase summary

| Phase | Name | Status | Key evidence |
|---|---|---|---|
| 00 | Baseline, revalidation & blueprint | 🟡 PARTIAL | Blueprint + tracker + 144-row matrix created |
| 01 | Test & verification harness | ✅ DONE | Vitest 18 files / 131 tests; coverage 31.2%; micro-bench script; tsc clean; CI runs tests |
| 02 | Schema & data contracts | 🟡 PARTIAL | zod + canonical enums; rules-drift contract test; admin bodies open |
| 03 | Security rules hardening | 🟡 PARTIAL | Rules edited in-file; deploy BLOCKED |
| 04 | Centralized authz & server identity | 🟡 PARTIAL | Token verifier + permission matrix + `requirePermission` on all admin routes; restricted card scoping; inline ownership checks remain |
| 05 | Backend modularization & public API | ✅ DONE | `/api/public/*` router, scan recorder, public client has no Firebase |
| 06 | AI unification & cost controls | 🟡 PARTIAL | One service, quotas, usage sink, entitlement, cache, output cap; no moderation/persistent cost ledger |
| 07 | Subscription enforcement | 🟡 PARTIAL | Server-side entitlement for public card + AI; rules still leak |
| 08 | Analytics & ad integrity | 🟡 PARTIAL | Server ad eligibility/metrics; no aggregation pipeline |
| 09 | Data migration & storage | 🟡 PARTIAL | Idempotent runner + logo extraction dry-run; not applied |
| 10 | Performance & bundle | ✅ DONE | Lazy admin chunks, no Firebase on public route, fonts self-hosted |
| 11 | Accessibility & UX resilience | 🟡 PARTIAL | Error boundary; accessible dialogs on every modal; table semantics open |
| 12 | Observability & operations | 🟡 PARTIAL | Logs/metrics/request IDs/health; no tracing/retention policy |
| 13 | Scalability & load validation | 🟡 PARTIAL | Local micro-benchmarks + scan concurrency tests; production load tests require approval |
| 14 | Final forensic audit & release gate | 🟡 REPORTED | `docs/engineering/FINAL_FORENSIC_AUDIT.md`; code gates PASS, release NO-GO on external blockers |

---

## Phase 00 — Baseline, revalidation & blueprint

**Status:** 🟡 PARTIAL (documents created; matrix statuses need continuous updates)

Completed:
- Read the original audit (`PROJECT_INTELLIGENCE_REPORT.md`, 144 findings).
- Confirmed baseline wins: customer/admin split, lazy admin screens, Firebase Auth
  isolation, QR chunk isolation, self-hosted fonts, compression/caching, URL
  validation, security headers, rate limiting, production server compile.
- Created `PROJECT_TRANSFORMATION_BLUEPRINT.md`.
- Created `OPERATION_TRACKER.md` (this file).
- Created `FINDINGS_REVALIDATION.md` with all 144 findings and evidence-based
  statuses.

Notes:
- Previous provisional counts (12 resolved / 6 partial / 126 open) were not
  trusted; every status below was re-derived from current code.
- Statuses are conservative: a mitigation that leaves a residual exploit path is
  `PARTIALLY_RESOLVED`, not `RESOLVED`.

Exit criteria:
- [x] Blueprint exists with target architecture, security, data, API, migration,
      acceptance criteria and rollback.
- [x] All 144 findings have a status and evidence reference.
- [ ] Matrix re-reviewed after phases 02–13 land.

---

## Phase 01 — Test & verification harness

**Status:** ✅ DONE

Implemented:
- `vitest` + jsdom + React Testing Library + Supertest.
- `vitest.config.ts` with jsdom environment and setup file.
- Test suites:
  - `tests/api/server.test.ts` — Express contract tests.
  - `tests/api/publicRouter.test.ts` — public API + entitlement + idempotency.
  - `tests/components/CustomerReviewView.test.tsx` — customer UI states.
  - `tests/unit/*` — helpers, cache, ad eligibility, subscription, safe URL,
    token verifier, migration runner, review entitlement.
- `package.json` scripts: `test`, `test:watch`, `test:coverage`, `typecheck`,
  `bench`.
- CI (`.github/workflows/ci.yml`): install → typecheck → tests → build.

Measured evidence (2026-12-09):
```
tsc --noEmit ............ clean
vitest run .............. 18 files / 131 tests passed
vitest --coverage ....... 31.2% statements / 31.5% lines
npm run build ........... OK (server.js 121.6 kB)
npm run bench ........... all hot paths above sanity floors
```

Local micro-benchmark snapshot (`npm run bench`, Node 26, win32/x64):
```
extractCardId (path)        3,609,105 ops/sec   p50 237 ns
isValidCardId              20,645,971 ops/sec   p50 45 ns
isSafeHttpUrl               3,875,946 ops/sec   p50 234 ns
evaluateReviewEntitlement   2,541,109 ops/sec   p50 372 ns
permission can()          180,946,349 ops/sec   p50 5 ns
resolveRole                31,771,045 ops/sec   p50 29 ns
zod review input parse      1,181,268 ops/sec   p50 742 ns
finalizeReviewText (1.4 KB)    83,288 ops/sec   p50 0.0117 ms
```

Residual / next:
- Coverage is 31.2% statements: strong on new modules, weak on legacy UI and
  `server.ts`. Raise with route/admin tests before claiming broad coverage.
- Firestore rules tests need the emulator (Java/Firebase CLI absent) → BLOCKED.
- Playwright E2E not installed/verified.
- Benchmarks are CPU micro-measurements, not load tests; production concurrency
  validation remains BLOCKED without approval.
- Import note: `tests/api/server.test.ts` imports `'../../server.ts'` explicitly
  because the new `server/` directory shadows extensionless resolution.

---

## Phase 02 — Schema & data contracts

**Status:** 🟡 PARTIAL

Implemented:
- `server/schemas/public.ts`: card ID, scan event, ad metric, review request.
- `src/services/aiReviewService.ts`: zod input schema with length caps.
- `src/domain/enums.ts`: canonical card tone, AI tone, language, placement,
  scan source/outcome, subscription status, user role values.
- `tests/unit/domainEnums.test.ts`: parses `firestore.rules` and fails on drift.
- `server/services/reviewEntitlement.ts`: single entitlement decision used by
  Express and Vercel.
- `server/migrations/runner.ts`: idempotent migration contract.

Residual:
- Ad placement rules accept two legacy values (`top_banner`, `below_tags`) not
  rendered by the UI; the contract test allows the documented superset.
- No generated OpenAPI/API types; admin request bodies are not schema-validated.

Next:
- Add a contract test for admin request bodies.
- Add OpenAPI generation.

---

## Phase 03 — Security rules hardening

**Status:** 🟡 PARTIAL (code prepared, deployment BLOCKED)

Implemented in `firestore.rules` (in-file only):
- Scan-log create accepts the server `eventId` and validates its shape.
- Existing strict field allowlists for cards, users, admins, ads retained.
- Public ad metric increment limited to counter fields.

Residual:
- Public `cards` `get` still returns the full document (owner PII,
  `googleReviewUrl`) to anyone who knows an ID.
- Anonymous `scansCount +1` and ad metric increments still allowed.
- Email-based ownership survives account revocation.
- No App Check.

Fixed in-file:
- User rules now accept/validate `accessRevoked` and `revokedAt`
  (DATA-03), guarded by the enum contract test.

Blocker:
- `firebase deploy --only firestore:rules` requires owner approval, a verified
  backup and staging validation. Not executed.

Next (safe local):
- Add rules unit tests once the emulator is available.
- Prepare the stricter rules behind a documented compatibility window.

---

## Phase 04 — Centralized authz & server identity

**Status:** 🟡 PARTIAL

Implemented:
- `server/auth/tokenVerifier.ts`: Admin SDK first, Identity Toolkit REST
  fallback, SHA-256-keyed bounded cache, revocation check, fail closed.
- `server/security/permissions.ts`: role → permission matrix and ownership
  helpers.
- `server.ts` `requirePermission(permission)` middleware: verifies the token,
  resolves the effective role from the stored profile (Admin SDK or legacy
  client read), degrades revoked/unreadable profiles to `member`, then applies
  the matrix.
- All admin routes now declare a permission: `system:metrics`, `cards:*`,
  `admins:manage`, `users:manage`, `ads:manage`.
- `GET /api/cards` is role-scoped: master sees all, restricted sees only owned
  cards, members are rejected.
- `DELETE /api/users/:uid` and user listing use `users:manage`; profile
  revocation (`accessRevoked`) is enforced during role resolution.
- Route-level auth tests cover `/api/metrics`, `/api/cards`, `/api/admins`,
  `/api/users`, `/api/ads`.

Residual:
- `/api/cards/:id/assign`, `/api/upload-logo` and `/api/users` (self-service)
  still perform inline ownership/master checks rather than permission-only
  checks.
- Client-side role resolution still exists for presentation.
- `x-admin-id` header remains in allowed headers (legacy).

Next:
- Migrate the remaining inline checks to permission + ownership helpers.
- Add tests that exercise a restricted role end-to-end (needs emulator or
  seeded profile fixture).

---

## Phase 05 — Backend modularization & public API

**Status:** ✅ DONE

Implemented:
- `server/http/publicRouter.ts` with injected dependencies:
  - `GET /api/public/cards/:id`
  - `GET /api/public/ads`
  - `POST /api/public/scans`
  - `POST /api/public/ads/:id/:metric`
- `server/services/scanRecorder.ts`: Admin transaction first, client fallback
  with process-local dedupe.
- `src/customer/publicApi.ts`: public client with timeout, dedupe, cache.
- `src/customer/CustomerRoot.tsx`: no Firebase imports.
- Server mounts the public router; legacy endpoints retained.
- Public card responses are sanitized and entitlement-gated
  (`googleReviewUrl` withheld when inactive).

Measured evidence:
- Customer chunks: `index` 5.59 kB, `CustomerRoot` 3.31 kB,
  `CustomerReviewView` 52.33 kB, `vendor-react` 210.92 kB,
  `vendor-icons` 28.29 kB, CSS 80.82 kB (13.34 kB gzip).
- `vendor-firebase` 339.15 kB is **not** preloaded on the public route; grep found
  no `firebase|firestore` in customer chunks.

Residual:
- Legacy `/api/cards/:id` remains and duplicates behavior.
- Public API still falls back to client SDK writes when Admin is not configured.

---

## Phase 06 — AI unification & cost controls

**Status:** 🟡 PARTIAL

Implemented:
- `src/services/aiReviewService.ts`: schema, quotas, usage sink, fallback,
  `requestId`.
- `api/generate-review.ts` is now a thin adapter that performs card lookup +
  entitlement + authoritative field override.
- `server.ts` AI route uses the same service and entitlement.
- Rate limit on AI route; per-card and global hourly quota.
- In-process TTL/LRU response cache (SHA-256 keys) that skips provider + quota
  on hit; disabled under tests and via `AI_RESPONSE_CACHE_DISABLED`.
- Output normalization: markup stripped, whitespace collapsed, 1,200-char cap.
- Model IDs configurable via `AI_PRIMARY_MODEL` / `AI_SECONDARY_MODEL`.

Residual:
- Usage sink is console-only (no persistent cost ledger or budget alert).
- No moderation pipeline.
- Fallback is opt-in via env flag (deliberate).

Next:
- Persistent usage sink + alert threshold.
- Optional shared cache (Redis/Firestore) for multi-instance deployments.
- Moderation/length policy aligned with Google review policy.

---

## Phase 07 — Subscription enforcement

**Status:** 🟡 PARTIAL

Implemented:
- Server recomputes `isSubscriptionAccessible`.
- Restricted cards do not receive `googleReviewUrl` from the public API.
- AI generation blocked for disabled/unassigned/expired/upcoming/AI-off cards.

Residual:
- Firestore rules still expose `googleReviewUrl` via public card `get`.
- No billing integration; subscription state is date-based only.
- No server-side subscription mutation/audit trail.

Blocker:
- Billing/product decisions require owner approval.

---

## Phase 08 — Analytics & ad integrity

**Status:** 🟡 PARTIAL

Implemented:
- Public ads filtered by eligibility server-side (no paused/scheduled ads).
- Server-side impression/click endpoint validates ad ID and metric.
- Scan recording captures outcome and subscription status.

Residual:
- No aggregation pipeline or dashboards.
- Ad metrics remain unauthenticated (rate limited only).
- No anomaly detection / click fraud controls.
- Scan analytics still partly client-driven on legacy paths.

---

## Phase 09 — Data migration & storage

**Status:** 🟡 PARTIAL

Implemented:
- `server/migrations/runner.ts`: dry-run default, idempotent steps, checkpoint,
  fail-fast, no partial "done" on failure.
- `scripts/migrations/inventory.ts`: inventory + embedded-logo extraction.
- Dry run output: 90 cards, 1,669,651 bytes; 7 embedded logos planned.

Residual:
- Extraction not applied (needs approval because `data/cards.json` may be real).
- No production Firestore migration/backfill executed.
- Dual store not reconciled.

Blocker:
- Any mutation of real customer data requires explicit approval + verified backup.

---

## Phase 10 — Performance & bundle

**Status:** ✅ DONE (local measurements)

Implemented:
- Customer route split from admin/Firebase.
- Lazy-loaded admin screens.
- Self-hosted fonts with preload.
- Compression and caching headers.
- Public card response short cache.
- Removed unused `motion` dependency.

Measured evidence:
- `dist/index.html` preloads only runtime, icons, react and the self-hosted font.
- No Firestore/Auth SDK on the public path.
- Build completes in ~1.7 s (Vite) + ~68 ms (esbuild server bundle).

Residual:
- Admin `vendor-firebase` chunk is still 339 kB gzip 101.58 kB (admin-only).
- `PERF-02` synchronous JSON I/O remains on the fallback path.
- No runtime Lighthouse/Web Vitals measurement in this environment.

---

## Phase 11 — Accessibility & UX resilience

**Status:** 🟡 PARTIAL

Implemented:
- Root `ErrorBoundary` in `src/main.tsx`.
- Safe external URL handling in `CustomerReviewView`.
- Success/info toasts auto-dismiss; errors intentionally persist.
- Subscription/expired/upcoming states have clean customer copy.
- `src/hooks/useDialogA11y.ts`: Escape close, focus trap, focus restore.
- Applied to `AssignCardModal`, `BatchGeneratorModal`, `GoogleAuthModal`,
  `FirebaseDiagnosticsModal`, `MobileSimulatorModal` and the inline modals in
  `CardsTable`, `MasterAdminView`, `UsersManagementView` and
  `AdvertisementManagementView`, with `role="dialog"`, `aria-modal`,
  `aria-labelledby` and labelled close buttons.
- `tests/hooks/useDialogA11y.test.tsx` covers focus move, Escape, Tab and
  Shift+Tab wrapping; `tests/components/CardsTable.test.tsx` asserts the inline
  delete confirmation exposes dialog semantics and closes on Escape.

Residual:
- Div-based tables lack table semantics.
- No tab loading skeletons.
- No i18n framework.
- Hardcoded experience tags.

Next:
- Add semantic table roles or real tables.

---

## Phase 12 — Observability & operations

**Status:** 🟡 PARTIAL

Implemented:
- `server/observability/logger.ts`: structured, redacting.
- `server/observability/metrics.ts`: counters, timings, uptime snapshot.
- Request IDs on requests/responses/logs.
- `/api/metrics` detailed; `/api/health` minimal.
- Graceful shutdown and process error handlers.

Residual:
- No distributed tracing/APM.
- No persistent metrics backend or alerting.
- No log/PII retention policy.
- No incident runbooks yet.

Blocker:
- Paid monitoring/APM requires budget approval.

---

## Phase 13 — Scalability & load validation

**Status:** 🟡 PARTIAL (local only)

Prepared:
- Rate limiter has a pluggable store contract (memory default, Redis/Firestore
  possible).
- Scan recording prefers transactions.
- Index file and emulator config exist.
- `scripts/bench/micro.ts` (`npm run bench`) measures the hot pure functions
  with warmup, p50/p95/p99 and engine-specific sanity floors.
- `tests/unit/scanRecorder.test.ts` covers same-instance dedupe, concurrent
  retries, existing-log duplicates and client-fallback counter failures.

Measured local snapshot (2026-12-09, Node 26, win32/x64):
```
extractCardId (path)          788,425 ops/sec
isValidCardId               4,332,429 ops/sec
isSafeHttpUrl               1,064,346 ops/sec
evaluateReviewEntitlement     535,221 ops/sec
permission can()           44,539,660 ops/sec
resolveRole                 7,481,950 ops/sec
zod review input parse        242,340 ops/sec
finalizeReviewText (1.4 KB)    29,427 ops/sec
```

Blocked:
- Production load tests, autoscaling validation and Firestore quota tests require
  approval and non-production infrastructure.
- Java/Firebase CLI absent → emulator-based concurrency tests unavailable.
- Redis/queue integration would add cost/infrastructure.

Local next steps:
- Add public-router request benchmarks with a mocked Firestore.
- Add a sustained-soak test once a staging project is approved.

---

## Phase 14 — Final forensic audit & release gate

**Status:** 🟡 REPORTED (code gates PASS; production release NO-GO)

Entry criteria review:
- Phases 02–13 are DONE or explicitly accepted as PARTIAL/BLOCKED.
- Full test suite (123), typecheck (strict) and build are green.
- Revalidation matrix updated (45 resolved / 49 partial / 43 open / 4 blocked /
  1 unverified / 2 n/a).
- No secrets or PII were introduced in this pass.
- Rollback remains trivial: all changes are local commits; no deploy or data
  migration occurred.

Deliverable:
- `docs/engineering/FINAL_FORENSIC_AUDIT.md` — verdict, evidence, compatibility,
  security posture, release blockers and residual risk register.

Release decision:
- **NO-GO** until rules/indexes are deployed to a non-production project, Admin
  SDK identity is provisioned, emulator/Playwright/load validation is approved,
  PII-in-history is decided, and Git push access is restored.

Reported outputs:
- Final forensic re-audit report ✅
- Release checklist with go/no-go and residual risk register ✅
- Updated measured before/after evidence ✅

---

## Current verification snapshot (2026-12-09)

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `vitest run` | 18 files / 131 tests passed |
| `vitest run --coverage` | 31.2% statements / 31.5% lines |
| `npm run build` | OK; `server.js` 121.6 kB |
| `npm run bench` | all hot paths above sanity floors |
| Public route Firebase-free | verified by chunk grep/preload |
| QR/NFC URL compatibility | preserved (no route changes) |
| Git push | ⛔ blocked (permissions) |
| Rules/index deploy | ⛔ blocked (approval) |

---

## Commit log (local)

| Commit | Message | Scope |
|---|---|---|
| `aeffeaf` | SLIOTUINAND OPTIMIZRING | V2 slice: server modules, public API, AI service, tests |
| `1d9c82b` | feat: central authz, AI cache, accessible dialogs and local benchmarks | authz, AI, a11y, tests |
| `cb09a6a` | chore: strict TS, live E2E consent guard and final audit report | strict, guards, docs |
| `a198999`… | prior audit/optimization commits | baseline |

New work after `aeffeaf` is committed as local follow-up commits; nothing is
pushed.

---

## Next actions (ordered)

1. Extend the accessible-dialog pass to table semantics and loading skeletons
   (Phase 11 residual).
2. Add zod contracts for legacy admin request bodies without tightening
   compatibility (Phase 02 residual).
3. Add pagination/cursor reads for scan logs (Phase 07 residual).
4. Prepare (not deploy) stricter Firestore rules with a compatibility plan.
5. Provision a staging project, then run rules/emulator, Playwright and load
   validation (blocked on approval/credentials).
6. Restore Git push access and back up local commits.
