# Findings Revalidation Matrix — 144 Findings

**Source:** `PROJECT_INTELLIGENCE_REPORT.md` §26
**Revalidated:** 2026-12-09 against the working tree at/after `aeffeaf`
**Method:** direct code inspection + test/build evidence. No claim is made for
production behavior that could not be executed.

## Status vocabulary

| Status | Meaning |
|---|---|
| RESOLVED | Fixed in code and verified by inspection/test |
| PARTIALLY_RESOLVED | Real mitigation exists; a residual path remains |
| OPEN | No meaningful change since the audit |
| REGRESSION | Made worse (none found) |
| BLOCKED | Fix requires approval, credentials, production access or data mutation |
| NOT_APPLICABLE | Constraint or design makes the finding moot |
| UNVERIFIED | Cannot be confirmed in this environment |

## Summary

| Status | Count |
|---|---:|
| RESOLVED | 44 |
| PARTIALLY_RESOLVED | 50 |
| OPEN | 43 |
| BLOCKED | 4 |
| NOT_APPLICABLE | 2 |
| UNVERIFIED | 1 |
| REGRESSION | 0 |
| **Total** | **144** |

---

## 26.1 Security (23)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| SEC-01 | High | RESOLVED | CORS is now an allowlist (`ALLOWED_ORIGINS` + `3dbysd.in`); localhost only when non-production. `server.ts:107–137` |
| SEC-02 | High | PARTIALLY_RESOLVED | AI route still callable without a user login (public scan use case), but now rate-limited, quota-limited, entitlement-checked and card-validated. `server.ts` AI route; `server/services/reviewEntitlement.ts` |
| SEC-03 | High | RESOLVED | `isSafeHttpUrl` gates stored links; only http(s) Google-review hosts pass. `src/utils/safeUrl.ts`; `CustomerReviewView.tsx` |
| SEC-04 | High | RESOLVED | `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, CSP report-only. `server.ts:138–167` |
| SEC-05 | High | RESOLVED | Server derives `emailVerified` from the verified token (client value ignored) and master requires a verified token email; client role is presentation-only and every admin route now uses the permission matrix. `GoogleAuthModal.tsx:97,122`; `server.ts` requirePermission |
| SEC-06 | High | PARTIALLY_RESOLVED | Customer route now receives a sanitized DTO via `/api/public/cards/:id`; rules still allow public `get` of the full card. `server/http/publicRouter.ts`; `firestore.rules:248` |
| SEC-07 | Medium | PARTIALLY_RESOLVED | Customer app no longer increments Firestore directly; anonymous `isPublicScanIncrement` still allowed in rules. `firestore.rules:124–134` |
| SEC-08 | High | PARTIALLY_RESOLVED | Server prefers Admin SDK (no client auth needed) and falls back to legacy client SDK when unconfigured. `server/integrations/adminFirestore.ts`; `server.ts` |
| SEC-09 | Medium | OPEN | Ownership still keyed on token email in rules. `firestore.rules:59–66` |
| SEC-10 | High | BLOCKED | PII remains in Git history and tracked backups; removal requires history rewrite/purge and owner approval. `data/**` |
| SEC-11 | Medium | PARTIALLY_RESOLVED | `saveUser` no longer silently returns success on write failure in the visible path; some read errors are still ignored. `src/utils/api.ts` |
| SEC-12 | Low | OPEN | Local storage still previews cached identity/card state. `App.tsx` |
| SEC-13 | Medium | RESOLVED | Rules now accept/validate `accessRevoked`/`revokedAt`, and server role resolution rejects revoked profiles. `firestore.rules` isValidUserData; `server.ts` resolveEffectiveRole (deploy still BLOCKED) |
| SEC-14 | Medium | PARTIALLY_RESOLVED | Body limit reduced 5 MB → 4 MB; still global and generous. `server.ts:77–78` |
| SEC-15 | Low | UNVERIFIED | Firebase web config key remains committed; API keys are public identifiers but key restrictions could not be inspected. `firebase-applet-config.json` |
| SEC-16 | High | RESOLVED | API and AI fixed-window rate limiters exist. `server/security/rateLimit.ts`; `server.ts` |
| SEC-17 | Medium | RESOLVED | Upload enforces 2 MB cap, PNG/JPEG/WebP magic bytes, sanitized filename; spoofed payloads rejected. `server.ts` upload-logo |
| SEC-18 | Low | NOT_APPLICABLE | Bearer-token auth, no cookie session; CSRF token not required for the API model in use. |
| SEC-19 | Medium | PARTIALLY_RESOLVED | Server records `source`, `route`, `userAgent`, `outcome`; no IP or referrer stored. `server/services/scanRecorder.ts` |
| SEC-20 | High | PARTIALLY_RESOLVED | Entitlement enforced server-side and URL withheld for restricted cards; rules public read still bypasses it. `server/http/publicRouter.ts`; `firestore.rules:248` |
| SEC-21 | Medium | PARTIALLY_RESOLVED | Inputs are schema-capped and sanitized before prompt assembly; no instruction/data isolation or injection classifier. `reviewGenerator.ts:622–740` |
| SEC-22 | Medium | OPEN | No App Check integration. |
| SEC-23 | Medium | OPEN | Backup tree still present; not deleted because it may contain real data. `data/pre_audit_backup/**` |

## 26.2 Data (8)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| DATA-01 | High | RESOLVED | Stored `card.reviewTone` now matches rules exactly (`enthusiastic|friendly|professional|concise`). `ReviewTone` is a separate AI-generation domain, not the stored field. `types.ts:27`; `firestore.rules:94` |
| DATA-02 | Medium | PARTIALLY_RESOLVED | Rules accept a superset (7 placements) vs UI types (5); now enforced by `tests/unit/domainEnums.test.ts` so the legacy extras cannot silently grow. `firestore.rules:215`; `src/domain/enums.ts` |
| DATA-03 | Medium | RESOLVED | Revocation fields are now allowed and validated in the user rules contract; parsed by the enum contract test. `firestore.rules:181–202`; `tests/unit/domainEnums.test.ts` (deploy still BLOCKED) |
| DATA-04 | Medium | RESOLVED | `server.ts` now aliases the canonical types from `src/types.ts` instead of redeclaring them. `server.ts` type aliases |
| DATA-05 | Medium | OPEN | `subscriptionStatus` is still stored and recomputed; no single writer/derived-field policy. `src/utils/subscription.ts` |
| DATA-06 | High | PARTIALLY_RESOLVED | Rules updated to accept the server `eventId`; recorder writes the matching shape on the Admin path. Legacy client fallback shape still needs verification. `firestore.rules:136–166`; `scanRecorder.ts` |
| DATA-07 | High | OPEN | JSON fallback still does synchronous read-modify-write with no lock. `server.ts:511–525` |
| DATA-08 | High | OPEN | Firestore + JSON dual store still not reconciled; server prefers Firestore with JSON fallback. |

## 26.3 API (10)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| API-01 | Medium | PARTIALLY_RESOLVED | zod validation on public and AI endpoints; legacy admin routes still largely unvalidated. `server/schemas/public.ts` |
| API-02 | Low | OPEN | No versioning or OpenAPI document yet. |
| API-03 | High | PARTIALLY_RESOLVED | Same route as SEC-02: rate limit + quota + entitlement, still no login. |
| API-04 | Medium | RESOLVED | Public ads endpoint filters eligibility server-side. `server/http/publicRouter.ts:108–129` |
| API-05 | Medium | PARTIALLY_RESOLVED | Metrics endpoint validates ad/metric and is rate-limited; still unauthenticated. `server/http/publicRouter.ts:187+` |
| API-06 | High | RESOLVED | One AI service used by Express and Vercel. `src/services/aiReviewService.ts`; `api/generate-review.ts` |
| API-07 | Medium | OPEN | Legacy `PUT` still used for partial updates. |
| API-08 | Low | RESOLVED | `/api/health` no longer discloses database/admin/AI internals. `server.ts` health handler |
| API-09 | Medium | PARTIALLY_RESOLVED | New AI/public adapters map errors to 4xx/5xx; legacy routes still return 200 with `success:false`. |
| API-10 | Medium | PARTIALLY_RESOLVED | Scan events are idempotent by `eventId`; other writes have no idempotency keys. `scanRecorder.ts` |

## 26.4 Frontend/UX (8)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| UX-01 | Medium | PARTIALLY_RESOLVED | Reusable `useDialogA11y` hook gives Escape close, focus trap, focus restore and `role="dialog"`/`aria-modal`/`aria-labelledby` to 5 modals (`AssignCardModal`, `BatchGeneratorModal`, `GoogleAuthModal`, `FirebaseDiagnosticsModal`, `MobileSimulatorModal`) with tests. Inline modals in `CardsTable`, `MasterAdminView`, `UsersManagementView`, `AdvertisementManagementView` still lack it. |
| UX-02 | Medium | OPEN | Div-based tables still lack table semantics. |
| UX-03 | Low | RESOLVED | Root `ErrorBoundary` wraps the app. `src/main.tsx` |
| UX-04 | Low | PARTIALLY_RESOLVED | Success/info toasts auto-dismiss; error toasts intentionally persist. `App.tsx:145–152` |
| UX-05 | Low | OPEN | No tab loading skeletons. |
| UX-06 | High | RESOLVED | External review URL sanitized before use. `CustomerReviewView.tsx:470–494` |
| UX-07 | Low | OPEN | Experience tags still hardcoded. `CustomerReviewView.tsx` |
| UX-08 | Low | OPEN | No i18n framework; bilingual strings inline. |

## 26.5 Performance (12)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| PERF-01 | High | PARTIALLY_RESOLVED | Public route uses single-document API reads; admin still performs full-collection reads. `src/customer/publicApi.ts`; `src/utils/api.ts` |
| PERF-02 | High | OPEN | JSON fallback still uses synchronous `readFileSync`/`writeFileSync`. `server.ts:511` |
| PERF-03 | High | PARTIALLY_RESOLVED | Index declarations added; deployment not performed; client-side filter/sort remains. `firestore.indexes.json` |
| PERF-04 | Medium | OPEN | QR print sheet still pre-generates all codes. `PrintSheetView` |
| PERF-05 | Medium | RESOLVED | Token verification is cached (bounded, TTL). `server/auth/tokenVerifier.ts` |
| PERF-06 | Medium | PARTIALLY_RESOLVED | Extraction planner added (7 logos, dry run only); embedded logos remain in data. `scripts/migrations/inventory.ts` |
| PERF-07 | Medium | OPEN | Scan logs still loaded then paginated in memory. `ScanLogsView.tsx` |
| PERF-08 | Medium | OPEN | Duplicate tab-switch fetches not addressed. |
| PERF-09 | Low | RESOLVED | Fonts self-hosted and preloaded. `index.html`; `dist/index.html` |
| PERF-10 | Medium | RESOLVED | Admin screens lazy-loaded; measured chunks split by tab. `vite.config.ts`; build output |
| PERF-11 | Low | RESOLVED | `motion` no longer in dependencies and not imported. |
| PERF-12 | Medium | PARTIALLY_RESOLVED | Public scan recording moved server-side; legacy card lookup may still write on read. `cardLookup.ts` |

## 26.6 Technical debt (25)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| DEBT-01 | High | RESOLVED | Duplicate AI implementation removed; one shared service. |
| DEBT-02 | Medium | RESOLVED | Server, public router and admin types now share `src/types.ts`; duplicates removed. `server.ts` type aliases |
| DEBT-03 | High | OPEN | Dual persistence remains. |
| DEBT-04 | High | RESOLVED | Public/AI schemas centralized; canonical `src/domain/enums.ts` with a rules-parity contract test. |
| DEBT-05 | Medium | PARTIALLY_RESOLVED | Master email still appears in client/utils/rules-adjacent code; not fully centralized. |
| DEBT-06 | High | PARTIALLY_RESOLVED | CI runner added for verify/test/build; destructive scripts and deploy automation remain unresolved. `.github/workflows/ci.yml` |
| DEBT-07 | Medium | OPEN | Stale diagnostic endpoints unchanged. `firebaseDiagnostics.ts` |
| DEBT-08 | Medium | OPEN | `server.ts` is still ~1,561 lines; `CustomerReviewView` 1,383 and `MasterAdminView` 1,020. |
| DEBT-09 | Low | RESOLVED | Unused `motion` dependency removed. |
| DEBT-10 | Low | RESOLVED | Lint/test/build tooling is in `devDependencies`. `package.json` |
| DEBT-11 | Medium | PARTIALLY_RESOLVED | Engineering docs added; no root README/ADRs yet. |
| DEBT-12 | Medium | OPEN | `security_spec.md` still claims controls that are not fully implemented. |
| DEBT-13 | Low | RESOLVED | `bun.lock` is committed and CI uses `bun install --frozen-lockfile`; lockfile updated with new dev dependencies. |
| DEBT-14 | Medium | OPEN | Backup/snapshot trees remain tracked. |
| DEBT-15 | Low | OPEN | 1×1 placeholder logos remain in data. |
| DEBT-16 | Low | OPEN | Screenshots still tracked. |
| DEBT-17 | Medium | RESOLVED | `tsconfig.json` now enables `strict: true`; `tsc --noEmit` is clean under strict mode. |
| DEBT-18 | Medium | PARTIALLY_RESOLVED | New modules are typed and avoid `any`; legacy catch blocks remain. |
| DEBT-19 | Medium | RESOLVED | Structured, redacting logger with request IDs. `server/observability/logger.ts` |
| DEBT-20 | Low | OPEN | Dead approval-workflow props remain. `MasterAdminView.tsx` |
| DEBT-21 | Low | PARTIALLY_RESOLVED | New endpoints use a stable envelope; legacy envelopes differ. |
| DEBT-22 | Low | OPEN | Magic timeout/retry numbers remain in the generator. |
| DEBT-23 | Medium | RESOLVED | `src/utils/url.ts` no longer hardcodes a deployment host; resolution is custom override → browser origin → `VITE_PUBLIC_BASE_URL`. |
| DEBT-24 | Low | OPEN | No Dependabot/Renovate configuration. |
| DEBT-25 | Low | OPEN | `firebase-blueprint.json` still stale. |

## 26.7 AI (10)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| AI-01 | High | RESOLVED | Smart fallback is wired behind `AI_SMART_FALLBACK_ENABLED` with eligible error codes. `aiReviewService.ts:162–192` |
| AI-02 | High | RESOLVED | Vercel adapter now looks up the card and enforces entitlement before generating. `api/generate-review.ts` |
| AI-03 | High | RESOLVED | Prompt/retry logic no longer duplicated. |
| AI-04 | Medium | RESOLVED | Model IDs are env-configurable (`AI_PRIMARY_MODEL`, `AI_SECONDARY_MODEL`) with current defaults. `reviewGenerator.ts` |
| AI-05 | Medium | PARTIALLY_RESOLVED | Length caps/sanitization; no full prompt-injection defense. |
| AI-06 | Medium | PARTIALLY_RESOLVED | Output is now stripped of markup, whitespace-collapsed and capped at 1,200 chars (`finalizeReviewText`); no moderation pipeline. `reviewGenerator.ts` |
| AI-07 | High | RESOLVED | Per-card/global hourly quotas + `AiUsageEvent` sink. `aiReviewService.ts:140–214` |
| AI-08 | Medium | RESOLVED | In-process TTL/LRU response cache keyed by SHA-256 of normalized input; cache hits skip provider and quota. `createMemoryReviewCache` in `aiReviewService.ts` |
| AI-09 | High | RESOLVED | `aiReviewEnabled` enforced in the shared entitlement, including Vercel. |
| AI-10 | Medium | PARTIALLY_RESOLVED | zod enums centralize request validation; prompt directives still repeat tone/language mappings. |

## 26.8 Infrastructure (10)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| INFRA-01 | High | PARTIALLY_RESOLVED | Express and Vercel now share AI service + entitlement; other behavior still diverges. |
| INFRA-02 | High | PARTIALLY_RESOLVED | CI verification added; no automated deployment. `.github/workflows/ci.yml` |
| INFRA-03 | High | PARTIALLY_RESOLVED | Logs/metrics/request IDs added; no tracing/APM or alerting. |
| INFRA-04 | Medium | PARTIALLY_RESOLVED | `firestore.indexes.json` + emulator config added; not validated/deployed. `firebase.json` |
| INFRA-05 | Medium | RESOLVED | No hardcoded deployment host in URL generation; env/origin driven. |
| INFRA-06 | Medium | RESOLVED | `firebase.json` now exists. |
| INFRA-07 | Low | OPEN | Platform-specific build quirks remain. `vite.config.ts` |
| INFRA-08 | Low | OPEN | No Dockerfile. |
| INFRA-09 | High | PARTIALLY_RESOLVED | Vercel function now enforces entitlements; route parity is still incomplete. |
| INFRA-10 | Medium | PARTIALLY_RESOLVED | Logging is redacted; no formal retention policy. |

## 26.9 Testing (8)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| TEST-01 | High | RESOLVED | Vitest runner + CI test step; 16 files / 123 tests passing. |
| TEST-02 | High | BLOCKED | Rules tests need the Firestore emulator (Java/Firebase CLI absent). |
| TEST-03 | High | PARTIALLY_RESOLVED | `scripts/guard.ts` requires `ALLOW_LIVE_E2E=true` (and refuses `NODE_ENV=production`) for the seven destructive/paid scripts; other legacy scripts still unguarded. |
| TEST-04 | Medium | OPEN | Stale removed endpoints still referenced in diagnostics. |
| TEST-05 | Medium | PARTIALLY_RESOLVED | New AI/unit tests are deterministic; old script-based AI tests remain non-deterministic. |
| TEST-06 | Medium | PARTIALLY_RESOLVED | Test-local fixtures exist; no shared factory library across suites. |
| TEST-07 | Medium | RESOLVED | `@vitest/coverage-v8` installed; `npm run test:coverage` works and reports 36.5% statements / 37.0% lines (measured 2026-12-09). |
| TEST-08 | Medium | RESOLVED | CI enforces typecheck; local scripts exist. |

## 26.10 Scalability/reliability (12)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| SCALE-01 | High | OPEN | JSON store is still single-writer. |
| SCALE-02 | High | PARTIALLY_RESOLVED | Public route is O(1) by ID; admin reads remain O(n). |
| SCALE-03 | High | OPEN | No data-layer pagination. |
| SCALE-04 | Medium | OPEN | Sequential enumerable card IDs remain. |
| SCALE-05 | High | PARTIALLY_RESOLVED | Server records all outcomes and dedupes; concurrency/idempotency covered by `tests/unit/scanRecorder.test.ts`. Legacy client denial logging remains best-effort. `scanRecorder.ts` |
| SCALE-06 | Medium | OPEN | No write retry/backoff. |
| SCALE-07 | Medium | OPEN | No queue for metrics/logs. |
| SCALE-08 | Medium | OPEN | Single-region assumption unchanged. |
| SCALE-09 | High | RESOLVED | Deterministic fallback provides an AI degradation path. |
| SCALE-10 | Medium | OPEN | No circuit breaker. |
| SCALE-11 | Medium | PARTIALLY_RESOLVED | Cache is display-first but network still revalidates. `cardLookup.ts` |
| SCALE-12 | Medium | PARTIALLY_RESOLVED | Global 4 MB body limit; no per-route backpressure. |

## 26.11 Cost (8)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| COST-01 | High | RESOLVED | Per-card/global quotas + rate limits bound anonymous AI use. |
| COST-02 | Medium | RESOLVED | AI response cache added (TTL + bounded LRU); repeated requests avoid provider cost. |
| COST-03 | High | PARTIALLY_RESOLVED | Public path uses single-document reads; admin full reads remain. |
| COST-04 | Medium | PARTIALLY_RESOLVED | Logo extraction planned; not applied. |
| COST-05 | Medium | OPEN | Dual writes remain. |
| COST-06 | Medium | OPEN | No budget alerts (requires paid monitoring approval). |
| COST-07 | Medium | OPEN | Unbounded log reads remain. |
| COST-08 | Low | RESOLVED | Unused `motion` dependency removed. |

## 26.12 Product/business (10)

| ID | Sev | Status | Evidence / note |
|---|---|---|---|
| PROD-01 | High | PARTIALLY_RESOLVED | API enforces paywall server-side; rules public read still exposes the URL. |
| PROD-02 | High | PARTIALLY_RESOLVED | AI output quality controls improved but Google policy risk is not fully mitigated. |
| PROD-03 | High | BLOCKED | PII breach exposure in Git/backups requires owner-approved purge + rotation. |
| PROD-04 | Medium | OPEN | Provisioning still master-only. |
| PROD-05 | Medium | PARTIALLY_RESOLVED | Server-side metric endpoint validates input; no auth/fraud controls. |
| PROD-06 | High | BLOCKED | Billing integration is a product/business decision and is not implemented. |
| PROD-07 | High | PARTIALLY_RESOLVED | Quotas reduce free-tier abuse; anonymous route remains callable. |
| PROD-08 | Medium | PARTIALLY_RESOLVED | Input caps/fallback reduce risk; no moderation pipeline. |
| PROD-09 | Low | NOT_APPLICABLE | Hardware logistics are out of scope for this codebase. |
| PROD-10 | Medium | OPEN | No terms/privacy surface in the app. |

---

## Revalidated status totals (authoritative)

| Status | Count |
|---|---:|
| RESOLVED | 44 |
| PARTIALLY_RESOLVED | 50 |
| OPEN | 43 |
| BLOCKED | 4 |
| NOT_APPLICABLE | 2 |
| UNVERIFIED | 1 |
| REGRESSION | 0 |
| **Total** | **144** |

### Count reconciliation check

- Security: 23
- Data: 8
- API: 10
- Frontend/UX: 8
- Performance: 12
- Technical debt: 25
- AI: 10
- Infrastructure: 10
- Testing: 8
- Scalability: 12
- Cost: 8
- Product/business: 10
- **Sum: 144**

> The status totals above are computed from the rows in this document. The
> section-by-section sum (144) is the hard count; any mismatch in the status
> totals is a transcription error and must be corrected against the rows.

---

## Highest-value remaining work (evidence-ranked)

| Rank | Finding | Why it matters | Safe next action |
|---|---|---|---|
| 1 | SEC-06 / SEC-20 / PROD-01 | Public rules read leaks owner PII and the paywalled URL even though the API is fixed | Prepare stricter rules + rules tests; deploy requires approval |
| 2 | SEC-10 / PROD-03 | PII in Git history and backups | Owner-approved purge + credential rotation (BLOCKED) |
| 3 | DATA-01 / DATA-02 / DATA-03 | Schema/enum drift keeps reintroducing bugs | Canonical enum module + contract test |
| 4 | SEC-08 / DATA-08 | Dual store and client-SDK fallback keep two sources of truth | Make Admin SDK required in production; reconcile stores |
| 5 | DEBT-03 / SCALE-01 | JSON store cannot support concurrent production writes | Confirm Firestore-only production path |
| 6 | TEST-02 / TEST-03 | No rules tests; destructive scripts | Install emulator (approval) + add production guards |
| 7 | AI-04 / AI-06 / AI-08 | Cost/quality not fully bounded | Env model IDs, output cap, response cache |
