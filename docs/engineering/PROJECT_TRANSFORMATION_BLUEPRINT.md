# 3DBYSD Smart Review System — Project Transformation Blueprint

**Document ID:** ENG-BLUEPRINT-001
**Version:** 2.0
**Status:** Living document (Phase 00)
**Last updated:** 2026-12-09
**Owner:** Engineering
**Source audit:** `PROJECT_INTELLIGENCE_REPORT.md` (144 findings: 0 Critical / 48 High / 70 Medium / 26 Low)

---

## 1. Purpose

This blueprint defines the target architecture and the safe, incremental path from
the current system to a production-grade one. It is the design counterpart to
`OPERATION_TRACKER.md` (execution state) and `FINDINGS_REVALIDATION.md` (audit
status per finding).

Guiding rule: **implement, measure, document** — never claim a control exists
without code and evidence. External/production actions that require credentials,
money, or irreversible data changes are explicitly marked **BLOCKED**.

---

## 2. Non-negotiable invariants

These must hold after every change:

1. **QR/NFC compatibility.** These entry formats keep working:
   `/r/:id`, `/c/:id`, `/review/:id`, `/nfc/:id`, hash forms (`#/r/:id`), and
   query forms (`?card=:id`) with the existing ID character set.
2. **No data loss.** `data/cards.json`, `data/users.json`, Firestore documents and
   uploaded logos are treated as potentially real customer data. No mutation,
   purge or deletion without explicit approval and a verified backup.
3. **Public path stays Firebase-free.** The customer scan route must not load
   Firestore/Auth SDK chunks. Admin functionality may.
4. **Admin isolation.** Lazy-loaded admin screens and Firebase Auth remain scoped
   to authenticated admin sessions.
5. **Legacy endpoints remain available** until their replacements are proven and
   traffic is migrated; removal is a separate, approved step.
6. **Fail closed on security decisions.** Missing credentials or unverifiable
   identity must not grant access or entitlement.
7. **Reversible by default.** Every migration is dry-runnable and idempotent.

---

## 3. Architecture — current vs target

### 3.1 Current (as-is)

```
Customer (QR/NFC)
  └─ React CustomerRoot → /api/public/cards/:id (sanitized) → Express
       └─ Admin SDK if configured, else Firebase client SDK, else local JSON
Admin (web)
  └─ React admin screens → Firebase Auth + Firestore client SDK
  └─ Express legacy admin routes (token verified, role checks mixed)
AI
  └─ /api/generate-review (Express) and api/generate-review.ts (Vercel)
       └─ shared src/services/aiReviewService.ts (new)
Data
  └─ Firestore (primary) + local JSON files (fallback/seed) — dual store
```

Key defects being addressed: dual persistence, unauthenticated public writes,
client-only entitlement, duplicated AI logic, drifting schemas, no observability,
no automated tests/CI, and PII exposure through public card reads and Git history.

### 3.2 Target (to-be)

```
                         ┌──────────────────────────────┐
Customer (QR/NFC) ──────▶│ Public API /api/public/*     │
                         │ - zod contracts               │
                         │ - server entitlement          │
                         │ - sanitized DTOs              │
                         │ - rate limit + idempotency    │
                         └──────────────┬───────────────┘
                                        │
Admin UI ── Firebase ID token ─────────▶│ Admin API (server-verified identity,
                         ┌──────────────▼───────────────┐ centralized permissions)
                         │ Application services         │
                         │ scanRecorder / review / ads  │
                         │ analytics / audit            │
                         └──────────────┬───────────────┘
                                        │
                         ┌──────────────▼───────────────┐
                         │ Persistence                  │
                         │ Firestore via Admin SDK      │
                         │ (rules = defense in depth)   │
                         └──────────────────────────────┘
AI: one service (aiReviewService) + quota store + usage sink + fallback
Obs: request IDs, structured redacted logs, metrics, health/readiness, runbooks
```

### 3.3 Trust boundaries

| Boundary | Trusted input | Enforcement |
|---|---|---|
| Browser → Public API | card ID, event ID, scan metadata | zod schema + server lookup + entitlement + rate limit |
| Browser → Admin API | Firebase ID token | Admin SDK/REST verification + permission matrix + ownership |
| Server → Firestore | service credentials | Admin SDK, transactions, rules as second layer |
| Server → Gemini | customer-provided text | length caps, sanitization, output caps, quota |
| Client storage | cached card snapshot | display-only cache; server response is authoritative |

---

## 4. Security design

### 4.1 Identity and authorization

- `server/auth/tokenVerifier.ts` verifies Firebase ID tokens.
  - Preferred: Firebase Admin SDK (`verifyIdToken`, revocation check).
  - Fallback: Identity Toolkit REST lookup (local/degraded deployments).
  - Short-lived in-process cache (SHA-256 token key, bounded size, TTL).
  - Never grants master without a **verified** email match.
- `server/security/permissions.ts` is the single role → permission matrix
  (`master`, `restricted`, `member`) with ownership helpers. Route handlers ask
  for a permission, never for a client-supplied role.
- `requirePermission(permission)` verifies the token, resolves the effective role
  from the stored profile, degrades revoked/unreadable profiles to `member`, and
  only then applies the matrix.
- All admin routes declare a permission (`system:metrics`, `cards:*`,
  `admins:manage`, `users:manage`, `ads:manage`). `GET /api/cards` is
  role-scoped: master sees all, restricted sees owned cards only.
- Admin routes must verify the token server-side and then check permission +
  ownership. Client-side role state is presentation only.

### 4.2 Public API

- Only `/api/public/*` is used by the customer route.
- Responses contain a sanitized card DTO (no owner email/UID, no admin fields).
- `googleReviewUrl` is withheld unless the card is assigned **and** the
  subscription is active. Entitlement is recomputed server-side.
- Scan recording is server-authoritative; the client cannot increment counters
  directly in the target state.
- Short public cache (`max-age=30`, `stale-while-revalidate=60`) for card reads.

### 4.3 Firestore rules target

- Remove public `get` on `cards`; public reads go through the API.
- Remove anonymous `scansCount` and ad-metric increments once the API path is the
  only writer (keep a short compatibility window).
- Keep `connection` probe readable.
- Scan logs: creators may only write the exact server-shaped document; no
  update/delete.
- Users: revocation fields (`accessRevoked`, `revokedAt`) must be writable by
  master and respected by rules/queries.
- Rules changes are prepared in-file but **deployment is BLOCKED** until approved.

### 4.4 Transport and headers

- CORS allowlist (`ALLOWED_ORIGINS` + production defaults); localhost only in
  non-production.
- `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`,
  HSTS on HTTPS, CSP report-only.
- API responses `Cache-Control: no-store`; public card endpoint uses a short
  public cache.
- Body limit reduced to 4 MB (target: per-route limits, e.g. 64 KB JSON,
  larger only for logo upload).

### 4.5 Secrets and PII

- No service-account credentials committed; Admin SDK uses env/ADC/emulator.
- Logs are redacted (tokens, emails, keys, PII patterns).
- PII in Git history (`data/*.json`) is a **BLOCKED** remediation: needs owner
  approval for history rewrite/purge and credential rotation.

---

## 5. Data design

### 5.1 Canonical entities

| Entity | Canonical source | Notes |
|---|---|---|
| Card | `src/types.ts` `CardRecord` | Canonical; server aliases it (DATA-04 resolved) |
| User/Admin | `src/types.ts` `UserProfile` | Revocation fields must be part of the rules contract |
| Scan log | `server/services/scanRecorder.ts` shape | `{id, eventId, cardId, businessName, category, assignedToEmail, assignedToUid, source, outcome, subscriptionStatus, route, userAgent, scannedAt}` |
| Ad | `src/types.ts` `Advertisement` | Placement enum drift must be reconciled |
| AI usage | `aiReviewService` `AiUsageEvent` | Sink is console today; target persistent store |

### 5.2 Schema governance

- Zod schemas at every public boundary (`server/schemas/public.ts`,
  `reviewServiceInputSchema`).
- One enum definition per domain value in `src/domain/enums.ts`; a contract test
  (`tests/unit/domainEnums.test.ts`) parses `firestore.rules` and fails on drift.
- Migration runner (`server/migrations/runner.ts`): idempotent steps, dry-run by
  default, checkpoint file, fail-fast behavior, no writes in plan mode.

### 5.3 Migration strategy (no big-bang)

1. **Inventory** (done): counts/sizes only, no values printed.
2. **Plan**: generate a review artifact of intended changes.
3. **Apply locally**: extract embedded logos to files, write a plan/checkpoint.
4. **Dual-read validation**: compare server API output vs legacy reads.
5. **Cut over writers** to the Admin SDK/API path.
6. **Backfill** scan counts/analytics if required (idempotent, checkpointed).
7. **Retire** legacy paths only after a compatibility window and sign-off.

Every step must be re-runnable; `apply: false` must never mutate a store.

---

## 6. API design

### 6.1 Public contract (implemented)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/public/cards/:id` | Sanitized card + entitlement |
| GET | `/api/public/ads` | Eligible ads only |
| POST | `/api/public/scans` | Server-authoritative scan event |
| POST | `/api/public/ads/:id/:metric` | Impression/click counter |

Rules: zod validation, stable error envelope, rate limiting, scan idempotency via
`eventId`, no stack traces/PII in responses.

### 6.2 Error envelope

```json
{ "success": false, "error": "human message", "message": "human message", "errorCode": "STABLE_CODE" }
```

Adapters map `errorCode` → HTTP status (400/403/404/429/503). Legacy routes keep
their old shapes during the compatibility window.

### 6.3 Admin contract

- Bearer Firebase ID token required.
- Central permission check + ownership check.
- Prefer `PATCH` for partial updates (legacy `PUT` retained for compatibility).
- Idempotency keys for money/counter-affecting writes.

---

## 7. AI subsystem

- One implementation: `src/services/aiReviewService.ts`, used by Express and the
  Vercel adapter.
- Input: zod-validated, length-capped fields.
- Server-side entitlement: card assigned, subscription active, AI enabled.
- Quotas: per-card and global hourly windows (pluggable store; memory default).
- Usage accounting: `AiUsageEvent` via sink (console today; persistent sink is
  the target). Never fails a customer request.
- Resilience: deterministic smart fallback available behind
  `AI_SMART_FALLBACK_ENABLED`, limited to transient/eligible error codes.
- Models: `AI_PRIMARY_MODEL` / `AI_SECONDARY_MODEL` (current defaults preserved).
- Cache: in-process TTL/LRU keyed by SHA-256 of normalized input; cache hits skip
  provider and quota. `AI_RESPONSE_CACHE_DISABLED=true` disables it; production
  multi-instance should supply a shared cache.
- Output: markup stripped, whitespace collapsed and capped at 1,200 chars; no
  raw HTML. Prompt-injection isolation and moderation remain open items.
- Cost: no paid monitoring/AI spend without approval.

---

## 8. Observability and operations

- Request IDs on every request/response and log line.
- Structured logger with redaction (`server/observability/logger.ts`).
- In-process metrics (`server/observability/metrics.ts`): counters, timings,
  uptime; `/api/metrics` is the detailed surface.
- `/api/health` is deliberately minimal (no dependency/secret disclosure).
- Graceful shutdown; process-level error handlers.
- Runbooks (target): incident triage, Firestore outage, AI provider outage,
  rate-limit tuning, migration rollback, credential rotation.
- Log/PII retention policy: **OPEN** (needs organizational decision).

---

## 9. Testing strategy

| Layer | Tool | Status |
|---|---|---|
| Pure unit helpers | Vitest | Implemented |
| Server modules/services | Vitest | Implemented |
| API contracts (Supertest) | Vitest + Supertest | Implemented |
| React components (RTL + jsdom) | Vitest + RTL | Implemented |
| Dialog a11y (focus/Escape) | Vitest + RTL + jsdom | Implemented |
| Firestore rules | Emulator | **BLOCKED** (no Java/Firebase CLI) |
| Browser E2E | Playwright | Not installed/verified |
| Load/scalability | k6/autocannon (local) | Pending; micro-bench script implemented |
| Coverage | `@vitest/coverage-v8` | Implemented (36.5% statements baseline) |

CI (`.github/workflows/ci.yml`) runs install → typecheck → tests → build.
Deployment and rules/index deploys are intentionally not automated yet.

Local micro-benchmarks (`npm run bench`) cover URL parsing, card-id validation,
safe URL checks, review entitlement, permission lookups, role resolution, zod
input parsing and output normalization. They are CPU sanity checks, not load
tests.

---

## 10. Performance and scalability targets

- Public route: no Firebase SDK; entry + route chunks stay small (measured:
  ~5.6 kB entry, ~3.3 kB CustomerRoot, ~52 kB customer view, no Firestore chunk).
- Admin screens lazy-loaded per tab (done).
- Self-hosted fonts with preload (done).
- Firestore: single-document public reads; owned-scope queries; indexes declared
  in `firestore.indexes.json`.
- Pagination at the data layer for scan logs and large collections (target).
- JSON store is a fallback only; single-writer limitation is documented and must
  not be used for concurrent production traffic.
- Load validation is **BLOCKED** against production; local benchmarks only.

---

## 11. Acceptance criteria

A phase is complete only when:

1. Code compiles (`tsc --noEmit`) and the full test suite passes.
2. New behavior has a test or a documented manual verification with evidence.
3. Security decisions fail closed and are enforced server-side.
4. Compatibility invariants (§2) are verified (QR/NFC URL forms, legacy routes).
5. No secrets/PII are added to logs, reports or Git.
6. Documentation and `OPERATION_TRACKER.md` are updated with measured evidence.
7. External actions are explicitly marked BLOCKED with the required approval.

---

## 12. Rollback strategy

- All code changes are committed locally and reversible via Git; no history
  rewrite.
- Migration steps are idempotent and dry-run first; checkpoints allow resume.
- Logo extraction writes **new** files and a plan; it never rewrites
  `data/cards.json`.
- Rules/index changes are prepared but not deployed; rollback is "do not deploy".
- If a compatibility regression is found, revert the specific commit; legacy
  routes and URL forms remain available during the transition.

---

## 13. Blockers and required approvals

| Blocker | Required to proceed |
|---|---|
| GitHub push denied | Repository access for the correct account or owner action |
| Firestore rules/index deploy | Explicit production approval + backup + staging validation |
| Admin SDK production credentials/ADC | Infrastructure owner provisioning |
| PII purge / history rewrite | Owner approval + credential rotation plan |
| Paid Redis/monitoring/AI budget | Budget approval |
| Firebase emulator / Playwright / load tests | Local tooling install approval |
| Billing/subscription product decisions | Product/business owner decision |

---

## 14. Related documents

- `PROJECT_INTELLIGENCE_REPORT.md` — original audit and 144 findings.
- `docs/engineering/FINDINGS_REVALIDATION.md` — per-finding status.
- `docs/engineering/OPERATION_TRACKER.md` — phase execution state.
- `FINAL_REPORT.md`, `OPTIMIZATION_BEFORE_AFTER.md` — prior measured baselines.
