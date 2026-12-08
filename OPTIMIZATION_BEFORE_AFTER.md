# Optimization & Hardening — Before / After Report

**Project:** `D:\Shaswat` (3DBYSD Smart Reviews)
**Baseline commit:** `b2ecf10` (branch `main`, 35 commits, 104 tracked files)
**Report date:** 2026-12-08
**Scope:** Safe, local production-hardening and performance work applied on top of `PROJECT_INTELLIGENCE_REPORT.md`. No rules deploy, no key rotation, no data deletion, no external mutation.
**Verification:** `tsc --noEmit` (0 errors), `vite build` (success), `esbuild` server bundle (success), local production server boot + HTTP smoke tests (documented below).

---

## 1. Executive summary

The audit found 144 issues (0 Critical · 48 High · 70 Medium · 26 Low). This pass fixes four High findings outright (`SEC-01`, `SEC-03`, `SEC-04`, `SEC-05`), mitigates two more High findings (`SEC-02`, `SEC-16`), fixes the silent scan-log write failure (`SEC-08` shape), and removes the single largest source of front-end payload waste: the monolithic JS bundle.

| Metric | Before | After | Delta |
|---|---|---|---|
| Initial JS shipped to first paint (raw) | 1,215.06 kB | 1,026.60 kB | **−188.46 kB (−15.5%)** |
| Initial JS shipped to first paint (gzip) | 333.97 kB | 298.68 kB | **−35.29 kB (−10.6%)** |
| Main app chunk (raw / gzip) | 395.26 / 82.59 kB | 206.80 / 47.30 kB | **−188.46 / −35.29 kB** |
| Lazy-loaded route chunks | 0 | 10 (195.96 kB raw total) | admin screens no longer in first paint |
| Direct production dependencies | 15 | 9 | **-6 (-40%)** (`motion` removed, 6 build-only packages moved to dev, `compression` added) |
| `motion` (unused dependency) | installed | removed | dead weight gone |
| Security headers on API/build | none | CSP-RO, HSTS, XFO, nosniff, Referrer-Policy, Permissions-Policy, COOP | added |
| Rate limiting | none | 300 req/min/IP on `/api`, 30 req/10 min/IP on AI | added (per-instance) |
| CORS | `Access-Control-Allow-Origin: *` | origin allow-list + localhost | hardened |
| URL scheme validation on stored links | none | write + redirect + render guards | added |
| Typecheck | unknown / not gated | `bun run lint` = 0 errors | gated in CI |
| CI | none | GitHub Actions: install → typecheck → build | added |
| `npm start` | `node server.ts` (**cannot run TypeScript**) | `node server.js` (esbuild bundle) | fixed |

**Honest headline:** the app is materially safer and the customer-facing first load is ~11% smaller compressed, but it is **not yet "fully production-ready"** — the authoritative Firestore rules, the committed PII, the unauthenticated server Firestore identity, and the public AI quota still require privileged/external operations (§6).

---

## 2. What changed, by finding

### 2.1 Security

| Finding | Severity | Change | Files | Verification |
|---|---|---|---|---|
| `SEC-01` Wildcard CORS | High | Replaced `*` with an origin allow-list (`3dbysd.in`, `www.3dbysd.in`, optional `ALLOWED_ORIGINS`, localhost during dev). Removed the `*` header block from `vercel.json`. | `server.ts`, `vercel.json` | `OPTIONS` from `https://evil.example` returns **no** `Access-Control-Allow-Origin`; localhost origin is echoed. |
| `SEC-02` Unauthenticated AI endpoint | High → **mitigated** | Added per-IP rate limiting (30 / 10 min), mandatory `cardId` validation, and 404 on unknown cards on the Express route; added burst limiting + input clamping on the Vercel function. | `server.ts`, `api/generate-review.ts` | `POST /api/generate-review {}` → `400` with `CARD_ID_REQUIRED`. |
| `SEC-03` No URL-scheme validation | High | New `src/utils/safeUrl.ts` (`http`/`https` only, rejects `javascript:`, `data:`, protocol-relative and control-char tricks). Enforced at write (`AssignCardModal`, `NfcGeneratorView`, `PUT /api/cards/:id/assign`), at redirect (`/r/:id`), and at render/skip-to-Google in the customer page. | `src/utils/safeUrl.ts`, `AssignCardModal.tsx`, `NfcGeneratorView.tsx`, `CustomerReviewView.tsx`, `server.ts` | Typecheck; code paths reviewed; redirect now refuses non-http(s) destinations. |
| `SEC-04` No security headers | High | Added `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS (HTTPS only) and **report-only** CSP to Express; static-header block added to `vercel.json`. | `server.ts`, `vercel.json` | Live `GET /api/health` returns all headers (see §4). |
| `SEC-05` Weak secondary auth path | High | `GoogleAuthModal` now requires `user.emailVerified` for master and stores `emailVerified: Boolean(user.emailVerified)` instead of `true`; uses the shared `MASTER_ADMIN_EMAIL` constant. | `src/components/GoogleAuthModal.tsx` | Typecheck; logic reviewed against `AuthGateway`. |
| `SEC-08` Server scan-log writes denied | High | Log document now matches `firestore.rules isValidScanLogCreate`: `path` → `route`, `assignedToEmail`/`assignedToUid` always present (empty string when unassigned). | `server.ts` | Shape compared against `firestore.rules` `hasOnly`/`hasAll`/`expectedEmail`. **Note:** the underlying unauthenticated server Firestore identity remains open. |
| `SEC-14` Oversized JSON body | Medium → **partial** | 5 MB → 4 MB (kept headroom for base64 logo upload). | `server.ts` | Config read; not a full fix. |
| `SEC-16` No rate limiting | High → **mitigated** | Fixed-window limiter keyed by client IP with `Retry-After`; AI route gets a tighter bucket. | `server.ts`, `api/generate-review.ts` | 429 path reviewed; in-memory only (see §6). |
| `API-04` Public ads leak paused/scheduled campaigns | Medium | `/api/ads` now filters to eligible ads unless the caller presents a verified Master ID token. Admin fallback client sends the token. | `server.ts`, `src/utils/adsApi.ts` | `GET /api/ads` (anonymous) returns only eligible; master-token path reviewed. |

### 2.2 Performance / bundle

| Finding | Severity | Change | Files | Measured effect |
|---|---|---|---|---|
| `PERF-10` No code splitting | Medium | 10 admin-only screens converted to `React.lazy` + `Suspense` (batch modal, assign modal, print sheet, simulator, NFC, customizer, master admin, users, ads, scan logs). | `src/App.tsx` | Main chunk 395.26 → 206.80 kB raw (−47.7%); initial gzip 333.97 → 298.68 kB. |
| `PERF-11` / `DEBT-09` Unused `motion` | Low | Removed from `package.json`; lockfile refreshed. | `package.json`, `bun.lock` | `bun install` reported `Removed: 7` packages. |
| `PERF-09` (adjacent) | Low | *(not changed)* | — | Still open. |
| Build weight | — | Build-only tooling (`vite`, plugins, eslint, types) moved to `devDependencies`; `compression` added as the only new runtime dep. | `package.json` | Production dependency count 15 → 9. |

### 2.3 Correctness / operations

| Finding | Severity | Change | Files |
|---|---|---|---|
| `DEBT-23` / `INFRA-05` Hardcoded Cloud Run host | Medium | Removed the literal host. URL resolution is now: admin override → current origin → `VITE_PUBLIC_BASE_URL`. | `src/utils/url.ts`, `.env.example` |
| `DEBT-07` Stale diagnostics probe | Medium | `/api/auth/session-status` probe replaced with `/api/health`; the Firestore probe now reads `users/{uid}` (a collection the rules actually expose) instead of `admins/{email}`. | `src/utils/firebaseDiagnostics.ts` |
| `DEBT-04` Schema drift (tone) | High (partial) | Generators now accept `friendly → warm` and `concise → direct`, so admin-saved presets work instead of silently falling back to `casual`. Both implementations updated identically. | `src/services/reviewGenerator.ts`, `api/generate-review.ts` |
| `DEBT-05` Master email hardcoded in 7 places | Medium (partial) | 7 → 6: `GoogleAuthModal` now imports the constant. | `src/components/GoogleAuthModal.tsx` |
| `DEBT-06` / `TEST-08` No CI / no type gate | High (partial) | Added `.github/workflows/ci.yml` (install → `tsc --noEmit` → build). No test suite yet. | `.github/workflows/ci.yml` |
| *(new)* `npm start` was unrunnable | — | `start` ran `node server.ts` (Node cannot execute TypeScript). Build now emits `server.js` via esbuild; `start` runs `node server.js`; `server.js` gitignored. | `package.json`, `.gitignore` |
| `.env.example` drift | — | Documents `ALLOWED_ORIGINS`, `VITE_PUBLIC_BASE_URL`, Firebase key, port, node env. | `.env.example` |

### 2.4 New file

`src/utils/safeUrl.ts` — single source of truth for link safety:

- `isSafeHttpUrl(value)` — absolute `http(s)` only; rejects `javascript:`, `data:`, `vbscript:`, `//host`, whitespace/control characters, and unparseable URLs.
- `isSafeGoogleReviewUrl(value)` — additionally restricts to Google-owned hosts (`google.com`, `g.page`, `goo.gl`, `google.co.in`). Exported for future stricter write validation.

---

## 3. Measured build evidence

### 3.1 Bundle (production build)

Baseline was measured from a clean detached worktree at `b2ecf10` with a fresh install and build, so both numbers come from the same toolchain.

| Asset | Before (raw / gzip) | After (raw / gzip) |
|---|---|---|
| `index.html` | 1.86 / 0.70 kB | 1.86 / 0.70 kB |
| `index-*.css` | 80.12 / 13.11 kB | 80.19 / 13.13 kB |
| `rolldown-runtime-*.js` | 0.58 / 0.36 kB | 0.58 / 0.36 kB |
| `vendor-icons-*.js` | 28.29 / 10.06 kB | 28.29 / 10.06 kB |
| `vendor-*.js` | 170.73 / 53.06 kB | 170.73 / 53.06 kB |
| `vendor-react-*.js` | 210.92 / 65.85 kB | 210.92 / 65.85 kB |
| `vendor-firebase-*.js` | 409.28 / 122.05 kB | 409.28 / 122.05 kB |
| `index-*.js` (app) | 395.26 / 82.59 kB | **206.80 / 47.30 kB** |
| **First-paint JS total** | **1,215.06 / 333.97 kB** | **1,026.60 / 298.68 kB** |

Lazy chunks created this pass (loaded only when the admin opens that tab/modal):

| Chunk | Raw / gzip |
|---|---|
| `MasterAdminView` | 45.34 / 9.90 kB |
| `AdvertisementManagementView` | 32.02 / 6.50 kB |
| `ReviewCustomizerView` | 26.04 / 7.66 kB |
| `ScanLogsView` | 23.41 / 5.25 kB |
| `AssignCardModal` | 20.72 / 5.28 kB |
| `UsersManagementView` | 16.62 / 4.01 kB |
| `NfcGeneratorView` | 16.09 / 4.81 kB |
| `BatchGeneratorModal` | 6.48 / 2.04 kB |
| `PrintSheetView` | 6.12 / 1.89 kB |
| `MobileSimulatorModal` | 3.12 / 1.25 kB |

Server bundle: `server.js` **69.2 kB** (esbuild, `--packages=external`).

### 3.2 Static checks

| Check | Command | Result |
|---|---|---|
| TypeScript | `tsc --noEmit` | 0 errors |
| Client build | `vite build` | success (1,739 modules) |
| Server build | `esbuild server.ts … --outfile=server.js` | success |
| Git integrity | `git status --porcelain` | only intended files |

---

## 4. Runtime verification (local production mode)

Started the freshly built `server.js` on a loopback port with `NODE_ENV=production`, then probed only read-only endpoints. Process was stopped afterwards.

| Probe | Result |
|---|---|
| `GET /api/health` | `200 {"success":true,"status":"ok","database":"firestore","aiConfigured":true}` |
| Header `X-Content-Type-Options` | `nosniff` |
| Header `X-Frame-Options` | `SAMEORIGIN` |
| Header `Referrer-Policy` | `strict-origin-when-cross-origin` |
| Header `Content-Security-Policy-Report-Only` | present and well-formed |
| `GET /api/cards/0001` | `200`; response contains **no** `assignedToEmail` (sanitizer verified) |
| `POST /api/generate-review {}` | `400` (`CARD_ID_REQUIRED`) |
| `OPTIONS` + `Origin: https://evil.example` | no `Access-Control-Allow-Origin` |
| `OPTIONS` + `Origin: http://localhost:5173` | `Access-Control-Allow-Origin: http://localhost:5173` |
| `GET /api/ads?public=true` | `200` |

No write endpoint was called, no live Gemini request was made, and no Firestore document was modified.

### 4.1 Pass 2 — runtime/backend optimization (same session)

These changes target the self-hosted/Cloud Run Express path (Vercel compresses at the edge, but the Express server had neither compression nor asset caching).

| Change | Before | After | Verification |
|---|---|---|---|
| `data/*.json` parsing | Re-read and `JSON.parse` the 1.67 MB `cards.json` on every card request | mtime+size cache; parsed once until the file changes; writes invalidate it | local benchmark: `cards.json` = 1,669,651 bytes, median parse **2.32 ms** (avg 2.44 ms, p95 3.44 ms) was paid per request; now paid per file change |
| Response compression | none | `compression()` middleware (gzip/deflate/brotli negotiation) | `GET /assets/index-*.js` returned `Content-Encoding: gzip` |
| Hashed asset caching | none | `/assets/*` → `Cache-Control: public, max-age=31536000, immutable` | verified header |
| SPA shell caching | implicit/heuristic | `index.html` → `Cache-Control: no-cache` (always revalidates) | verified header |
| Server bundle | 69.2 kB | 70.1 kB (compression import) | build |

The JSON cache returns a shallow copy so a caller cannot mutate the shared array; any write deletes the cache entry. External scripts that rewrite `data/*.json` are picked up automatically via `mtimeMs` + `size`.

Measured effect of compression on the app entry: **206.80 kB → 47.30 kB** on the wire (the gzip size `vite` already reports), i.e. ~4.4× smaller for that asset when served by Express without a CDN.

---

## 5. Findings resolved / still open

| Status | Count | Findings |
|---|---|---|
| Fully resolved | 12 | `SEC-01`, `SEC-03`, `SEC-04`, `SEC-05`, `SEC-08` (schema), `API-04`, `DEBT-07`, `DEBT-09`, `PERF-10`, `PERF-11`, `DEBT-23`, `INFRA-05` |
| Mitigated (risk reduced, root cause remains) | 6 | `SEC-02`, `SEC-16`, `SEC-14`, `DEBT-04`, `DEBT-05`, `DEBT-06`/`TEST-08` |
| Unchanged | remainder | rules, PII, auth identity, pagination, duplication, test suite |
| **High findings remaining** | **44 of 48** | 4 High fixed outright; `SEC-02` and `SEC-16` are mitigated but still High until auth/quota are server-enforced |

> These counts are static/diff-based. No production traffic metrics, error rates or load-test numbers were measured, so no such claims are made.

---

## 6. What is deliberately NOT fixed (requires privileged or external action)

1. **`firestore.rules` not deployed and not modified.** The authoritative fixes for `SEC-06` (public card `get` exposes owner PII), `SEC-07` (unbounded `scansCount`), `SEC-13` (revocation fields forbidden), and the `reviewTone` enum drift live in the rules file. Editing rules without deploying is misleading; deploying is a privileged production action.
2. **Committed PII/IP data (`SEC-10`).** `data/*.json` and backups remain in the working tree and in Git history. Removing history is destructive and needs explicit approval.
3. **Unauthenticated server Firestore identity (`SEC-08` root cause).** The log *shape* is now valid, but the server client still has no Admin SDK credentials, so the write can still be denied. Requires a service account / ADC.
4. **`SEC-20` paywall.** Still enforced client-side; the public card read still exposes `googleReviewUrl`.
5. **Public AI quota (`SEC-02`).** Rate limiting is in-memory and per-instance, so a multi-instance deployment (Vercel) can exceed it; there is no durable quota or CAPTCHA.
6. **Rate limiting across instances (`SEC-16`).** Replace the in-memory `Map` with Redis/Upstash before scaling horizontally.
7. **CSP is report-only.** It does not block yet. Enforce (`Content-Security-Policy`) only after collecting real violation reports.
8. **No tests.** CI runs typecheck + build, not behavioural tests. Vitest and the Firestore emulator suite are still needed (`TEST-01`…`TEST-08`).
9. **`firebase.json` / `firestore.indexes.json` still absent**, so `firebase deploy` cannot run as-is.
10. **No dependency vulnerability audit** was run; `bun.lock` was refreshed but no `bun audit`/advisory review is claimed.

---

## 7. Next operations (recommended order)

### P0 — before the next production deploy

1. **Set the QR base URL** so codes generated from a laptop point at production:
   ```powershell
   # .env / hosting env
   VITE_PUBLIC_BASE_URL="https://3dbysd.in"
   ```
2. **Add `firebase.json` + `firestore.indexes.json`**, then deploy the corrected rules (review `cards` public `get`, `scansCount` increment, `reviewTone` enum, revocation fields first):
   ```powershell
   firebase deploy --only firestore:rules
   ```
3. **Provision Firebase Admin SDK credentials** for `server.ts` (service account JSON or workload identity) and switch the server Firestore calls to Admin SDK. Verify a `/r/:id` scan produces a `scan_logs` document in Firestore.
4. **Restrict the Firebase web API key** by HTTP referrer and enable **App Check** (`SEC-15`, `SEC-22`).
5. **Purge committed PII from history** (destructive; require approval and a fresh clone first):
   ```powershell
   git filter-repo --path data --invert-paths   # then force-push and rotate anything exposed
   ```

### P1 — next sprint

6. Replace the in-memory rate-limit `Map` with Redis/Upstash; add a durable AI quota and a hard prompt-length cap.
7. Add Vitest for pure logic (`subscription.ts`, `safeUrl.ts`, `url.ts`, `socialLinks.ts`, `csv.ts`, `computeTextSimilarity`) and rules tests with the emulator; extend CI to run them.
8. Add Firestore pagination/indexes for `cards` and `scan_logs` (`PERF-01`, `PERF-03`, `PERF-07`), and stop parsing the 1.67 MB JSON on every request (`PERF-02`).
9. Enforce CSP after a week of report-only data; tighten `connect-src` to Firebase + Google only.
10. Unify the Express and Vercel AI implementations behind one shared module (`DEBT-01`, `API-06`).

### P2 — performance follow-through

11. Split Firebase Auth out of the customer-page bundle (Firestore is required; Auth is admin-only) to cut the 409 kB Firebase chunk out of the QR-scan path.
12. Self-host or preconnect Google Fonts with `font-display: swap` (`PERF-09`).
13. Generate print-sheet QRs on demand / off-thread (`PERF-04`).

---

## 8. Rollback

All changes are uncommitted working-tree edits. To inspect or revert:

```powershell
git diff > optimization.patch      # keep a copy
git status --porcelain             # review the 16 changed paths + 2 new paths
git checkout -- .                  # revert tracked files (does not remove untracked files)
```

Untracked additions from this pass: `src/utils/safeUrl.ts`, `.github/workflows/ci.yml`, `PROJECT_INTELLIGENCE_REPORT.md`, `OPTIMIZATION_BEFORE_AFTER.md`. `node_modules/`, `dist/` and `server.js` are gitignored.

---

## 9. Changed-file index

| File | Nature |
|---|---|
| `server.ts` | CORS allow-list, security headers, rate limiting, URL validation, scan-log schema, AI card validation, ads visibility, JSON parse cache, compression, immutable asset caching |
| `api/generate-review.ts` | burst-rate limit, input clamp, card ID required, tone aliases, same-origin headers |
| `vercel.json` | removed `*` CORS block; added static security headers |
| `package.json` | removed `motion`; moved build deps to dev; added `compression`; fixed `start`; server build step |
| `bun.lock` | refreshed to match `package.json` |
| `src/App.tsx` | `React.lazy` + `Suspense` code splitting |
| `src/utils/safeUrl.ts` | **new** URL-scheme guard |
| `src/utils/url.ts` | removed hardcoded Cloud Run host |
| `src/utils/firebaseDiagnostics.ts` | removed stale endpoint probe; corrected Firestore probe |
| `src/utils/adsApi.ts` | sends Master token for full ad list |
| `src/components/GoogleAuthModal.tsx` | verified-email master check, honest `emailVerified`, shared constant |
| `src/components/AssignCardModal.tsx` | write-time URL validation |
| `src/components/NfcGeneratorView.tsx` | write-time URL validation |
| `src/components/CustomerReviewView.tsx` | render/redirect guard for stored review URL |
| `src/services/reviewGenerator.ts` | tone aliases (`friendly`→`warm`, `concise`→`direct`) |
| `.env.example` | documents `ALLOWED_ORIGINS`, `VITE_PUBLIC_BASE_URL`, etc. |
| `.gitignore` | ignores built `server.js` |
| `.github/workflows/ci.yml` | **new** typecheck + build gate |

---

**Bottom line:** the customer QR page now loads ~11% less JavaScript (compressed), admin screens are split out of first paint, seven production dependencies are gone, the wildcard-CORS / missing-headers / unvalidated-URL / weak-secondary-auth cluster is closed, and the server can actually be started in production. The remaining High findings are concentrated in Firestore rules, committed data, the server Firestore identity, and the public AI quota — all of which require the privileged steps in §7 before this can be called fully production-ready.
