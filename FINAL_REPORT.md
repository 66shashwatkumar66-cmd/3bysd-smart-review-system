# FINAL REPORT — Audit → Hardening → Optimization

**Project:** 3DBYSD Smart Review System (`D:\Shaswat`)
**Baseline commit:** `b2ecf10` (35 commits, 104 tracked files)
**Head after this work:** `35d72f7` → `b134c3c` → `af07655` → this report (docs commit)
**Date:** 08 Dec 2026
**Toolchain used for every measurement:** Node `v26.13.1`, Bun `1.4.4`, npm `11.9.0`, Vite/Rolldown, esbuild
**Status:** all changes are committed **locally**. `git push` is blocked by GitHub account permission (see §10) — nothing is pushed yet.

---

## 1. Executive summary

This report is the single end-to-end record of the work: what the app is, what the audit found, what was changed and **why**, what was measured before/after, what was verified, and what is deliberately still open.

| Phase | What it was | Outcome |
|---|---|---|
| **Audit** | Read-only forensic review of the whole repo: security, correctness, performance, data, operations, debt | **144 findings** — 0 Critical · 48 High · 70 Medium · 26 Low (evidence: 139 VERIFIED, 2 INFERRED, 2 UNVERIFIED, 1 N/A). Written to `PROJECT_INTELLIGENCE_REPORT.md`. |
| **Pass 1** | Security / correctness / code split | 4 High fixed, 2 High mitigated, 10 admin screens lazy-loaded, CI added, `npm start` fixed |
| **Pass 2** | Server runtime | `cards.json` parse cache (1.67 MB re-parsed per request removed), gzip compression, immutable asset caching |
| **Pass 3** | Customer QR route split | Auth SDK + admin API + admin shell removed from the QR path |
| **Pass 4** | Fonts, QR chunk, transport caching | Zero third-party font requests, QR library off the public path, `no-store` on `/api/*`, immutable `/fonts/*` |

### The one number that matters

| Customer QR route — first-load JS | Before | After | Delta |
|---|---|---|---|
| Raw | **1,215.06 kB** | **771.35 kB** | **−443.71 kB (−36.5%)** |
| Gzip (what the user downloads) | **333.97 kB** | **232.04 kB** | **−101.93 kB (−30.5%)** |

The admin workspace also dropped from 333.97 → **291.54 kB gzip (−12.7%)**.

### What this work is *not*

It is **not** a declaration that the system is fully production-ready. Four High-severity items are intentionally left to you because they require privileged or destructive operations: Firestore rules deployment, committed-PII purge, a credentialed server identity (Admin SDK), and a public-AI quota/billing decision. §9 lists them with the exact action needed.

---

## 2. What this application is (context for the findings)

- **Frontend:** React 19 single-page app (Vite), Tailwind CSS, Firebase JS SDK (Auth + Firestore).
- **Admin console:** card/NFC generation, batch assignment, ad management, review presets, scan logs, print sheets, mobile simulator.
- **Public surface:** a QR/NFC URL per card (`/r/:id`, also `/c`, `/review`, `/nfc`) that looks up the card, records a scan, shows the business + optional sponsored ad, and sends the customer to the business's Google review page. A server-side AI proxy drafts a review text.
- **Backend:** Express (`server.ts`, ~1,400 lines) for self-hosting/Cloud Run, plus one Vercel serverless function (`api/generate-review.ts`).
- **Data:** `data/cards.json` (1.67 MB, 90 cards, base64 logos) is the seed; Firestore is the live store. `firestore.rules` is the authority for access.

Why this matters: the QR route is the only page a **real customer** ever sees, and it was downloading the entire admin application first.

---

## 3. How the work was done

### 3.1 Audit rules
- Audit phase was **strictly read-only** — no repo writes except the report file.
- Every finding carries an ID, category, evidence (path + lines), root cause, impact, severity, confidence, remediation, effort, and verification.
- Evidence classes: `VERIFIED` (observed in code/build/runtime), `INFERRED` (strong deduction), `UNVERIFIED` (could not confirm), `NOT FOUND`, `N/A`.
- No runtime write to Firestore, no live Gemini call, no rules deploy, no key rotation, no data deletion.

### 3.2 Baseline discipline
All before/after numbers come from the same machine and toolchain. The baseline was built from a **clean detached worktree at `b2ecf10`** (fresh install, fresh build), then the same commands were re-run on the working tree. Bundle figures are read from the **built chunk graph** (`index.html` → entry → route chunk → static imports), not estimated.

### 3.3 Verification limits (honest)
- No Playwright/Puppeteer on this machine → **no DOM-level browser click-through**.
- No Firestore write credentials used → the unauthenticated server identity issue is fixed **in shape only**, not proven to succeed.
- No live AI generation request was made.
- Runtime probes were local production-server HTTP checks (status, headers, chunk references).

---

## 4. Audit results (what was wrong)

**144 findings: 0 Critical · 48 High · 70 Medium · 26 Low.** The High cluster was concentrated in five themes:

| Theme | Example IDs | Why it was dangerous |
|---|---|---|
| Public API is wide open | `SEC-01`, `SEC-02`, `SEC-16` | Wildcard CORS + an unauthenticated AI endpoint with no rate limit = cost abuse and prompt-injection surface |
| Unvalidated URLs end up in `href`/redirects | `SEC-03`, `UX-06` | A stored `javascript:` URL becomes XSS on a public page |
| Weak/secondary auth paths | `SEC-05` | Master role granted by email alone; `emailVerified` forced true |
| Firestore rules vs server reality | `SEC-08`, `DATA-06` | Server writes lacked the identity + fields the rules require → scans silently lost |
| Monolithic delivery | `PERF-10`, `PERF-09`, `PERF-04` | Every visitor downloaded the whole admin app + render-blocking third-party fonts |

Full detail (every finding, Mermaid graphs, appendices) is in `PROJECT_INTELLIGENCE_REPORT.md` (27 sections).

---

## 5. What was changed, and why

### 5.1 Pass 1 — security, correctness, code split

| Finding | Problem (why it mattered) | Fix | Files |
|---|---|---|---|
| `SEC-01` | `Access-Control-Allow-Origin: *` on every API response let any site call the API with a stolen/borrowed token | Origin allow-list (`3dbysd.in`, `www.3dbysd.in`, `ALLOWED_ORIGINS`, localhost in dev); removed the `*` block from Vercel | `server.ts`, `vercel.json` |
| `SEC-02` | Public AI endpoint: no auth, no limit, up to 6 model calls per request | Per-IP limit (30 / 10 min), mandatory `cardId`, 404 on unknown card; burst limit + input clamp on Vercel | `server.ts`, `api/generate-review.ts` |
| `SEC-03` | Stored `googleReviewUrl` / ad `targetUrl` / social links were rendered/redirected without scheme checks | New single-source guard `safeUrl.ts` (`http(s)` only; rejects `javascript:`, `data:`, `//host`, control chars), enforced at **write**, **redirect** and **render** | `src/utils/safeUrl.ts` (new), `AssignCardModal`, `NfcGeneratorView`, `CustomerReviewView`, `server.ts` |
| `SEC-04` | No security headers | CSP (report-only), HSTS (HTTPS only), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP on Express; static header block on Vercel | `server.ts`, `vercel.json` |
| `SEC-05` | Secondary Google sign-in could become Master from an email string and stored `emailVerified: true` | Requires `user.emailVerified`; stores the real claim; uses shared `MASTER_ADMIN_EMAIL` | `GoogleAuthModal.tsx` |
| `SEC-08` | Scan-log doc used `path` (forbidden) and omitted owner fields (required) → rule-denied, swallowed | Doc now matches `isValidScanLogCreate`: `route` + `assignedToEmail` + `assignedToUid` | `server.ts` |
| `SEC-16` | No rate limiting anywhere | Fixed-window limiter keyed by IP with `Retry-After`; tighter bucket for AI | `server.ts`, `api/generate-review.ts` |
| `API-04` | Public ads endpoint leaked paused/scheduled campaigns | Anonymous callers get only eligible ads; Master ID token gets the full list | `server.ts`, `adsApi.ts` |
| `PERF-10` | One bundle for all screens | 10 admin-only screens → `React.lazy` + `Suspense` | `src/App.tsx` |
| `DEBT-04` | Saved tone presets silently fell back | Accept `friendly→warm`, `concise→direct` in both AI implementations | `reviewGenerator.ts`, `api/generate-review.ts` |
| `DEBT-06` | No CI / type gate | GitHub Actions: install → `tsc --noEmit` → build | `.github/workflows/ci.yml` |
| *(new)* | `npm start` ran `node server.ts` — Node cannot execute TypeScript | Build emits `server.js` via esbuild; `start` runs it; `server.js` gitignored | `package.json`, `.gitignore` |
| *(new)* | Hardcoded Cloud Run host | URL resolution: admin override → current origin → `VITE_PUBLIC_BASE_URL` | `src/utils/url.ts`, `.env.example` |
| *(new)* | Diagnostics probed endpoints/collections that do not exist | `/api/health` + `users/{uid}` probe | `firebaseDiagnostics.ts` |
| *(new)* | `motion` unused; heavy tooling in runtime deps | Removed `motion`, moved build tooling to `devDependencies`, added `compression` → **15 → 9 runtime deps** | `package.json`, `bun.lock` |

Why lazy-loading helps: admin tabs are opened rarely and never by a QR scanner, but their code was in the first download. Splitting them cut the main chunk from **395.26 → 206.80 kB raw** immediately.

### 5.2 Pass 2 — server runtime

| Change | Problem | Fix | Verification |
|---|---|---|---|
| `cards.json` parse cache | Every `/api/cards` request re-read and re-parsed **1.67 MB** (median **2.32 ms** of pure parse) | In-memory cache invalidated by file **mtime + size**, so edits still reload | Live endpoint smoke test |
| Response compression | Express shipped uncompressed JS/CSS/JSON when self-hosted | `compression()` middleware | Live `Content-Encoding: gzip` |
| Asset caching | Hashed assets revalidated on every visit | Hashed `/assets/*` → `public, max-age=31536000, immutable`; `index.html` → `no-cache` | Live `Cache-Control` header |

Wire effect example: the old 206.80 kB app chunk reached the browser as **47.30 kB** gzip (~4.4× smaller) without a CDN.

### 5.3 Pass 3 — customer QR route split (the biggest win)

**Problem:** the QR page booted the same bundle as the admin console — Firebase **Auth**, a ~900-line admin API layer, the admin shell, admin components. None of that is needed to read one card and show a review page.

**Fix — one entry router, two applications:**

| Change | Why | File |
|---|---|---|
| Entry is a **5.5 kB router**: `/r|c|review|nfc/:id` → customer chunk, everything else → admin chunk (both dynamic) | The QR path must not touch admin code | `src/main.tsx` |
| New self-contained public entry: card lookup + scan record + `CustomerReviewView` | No Auth, no admin API imports | `src/customer/CustomerRoot.tsx` (new) |
| Firebase split: `firebaseCore.ts` = app + Firestore; `firebase.ts` = Auth on top | Anonymous card reads need Firestore only | `src/firebaseCore.ts` (new), `src/firebase.ts` |
| Public ads helpers separated from admin ads (token-based) | Admin layer dragged Auth in | `src/utils/ads.ts` (new), `adsApi.ts` |
| Review HTTP client extracted from admin API | Decouples the public page from the admin module | `src/utils/reviewClient.ts` (new), `api.ts` |
| `cleanForFirestore` moved to a Firebase-free module | Same reason | `src/utils/firestoreClean.ts` (new) |
| Vite emits `@firebase/auth` as its own chunk | Guarantees the customer graph cannot pull Auth | `vite.config.ts` |
| Pre-React splash + chunk-load failure screen | No blank screen while the route chunk loads; honest error instead of a white page | `index.html`, `main.tsx` |

**Safety net:** the admin shell still contains its original customer handling, so any URL form the router does not match (`#/r/…`, `?card=…`) still works — it just misses the perf win. Shared modules (`CustomerReviewView`, `cardLookup`, `subscription`, `socialLinks`, `safeUrl`) are unchanged.

**Result:** Auth SDK (`68.85 kB` raw / `20.55 kB` gzip) and the admin shell (`141.90 / 31.10 kB`) are no longer fetched on a QR scan. Customer first-load: **771.35 kB raw / 232.04 kB gzip**.

### 5.4 Pass 4 — fonts, QR chunk, transport caching

| Change | Why | File |
|---|---|---|
| Self-hosted variable fonts (Plus Jakarta Sans, JetBrains Mono; latin subset) + preload | Google Fonts CSS was render-blocking and added two third-party origins to the critical path | `public/fonts/*.woff2` (new), `src/index.css`, `index.html` |
| `qrcode` in its own chunk | It sat in the shared vendor chunk, so **the QR page downloaded a QR generator** | `vite.config.ts` |
| `/api/*` → `Cache-Control: no-store` | Per-user/admin data must not be stored by browsers or proxies | `server.ts` |
| `/fonts/*` → 1-year immutable | Repeat visits reuse the font | `server.ts`, `vercel.json` |
| CSP font sources tightened to `'self' data:` | No third-party font host anymore | `server.ts` |
| Ad image `loading="lazy" decoding="async"`, logo `decoding="async"` | Avoid blocking render on optional images | `CustomerReviewView.tsx` |

Font files: `plus-jakarta-sans-latin.woff2` **27,348 B**, `jetbrains-mono-latin.woff2` **31,432 B**. The families, weights and latin subset match the previous design — **no visual change**.

---

## 6. Measured results

### 6.1 Bundle (production build, same toolchain both sides)

| Asset | Before (raw / gzip) | Final (raw / gzip) |
|---|---|---|
| `index.html` | 1.86 / 0.70 kB | 2.22 / 0.99 kB |
| CSS | 80.12 / 13.11 kB | 78.90 / 12.72 kB |
| Entry router | 395.26 / 82.59 kB | **5.50 / 2.51 kB** |
| `App` (admin shell) | — | 141.90 / 31.10 kB |
| `CustomerRoot` | — | 1.49 / 0.74 kB |
| `CustomerReviewView` | — | 54.42 / 13.76 kB |
| `firebaseCore` | — | 0.80 / 0.52 kB |
| Firebase Firestore | 409.28 / 122.05 kB | 331.21 / 98.20 kB |
| Firebase Auth | — | 68.85 / 20.55 kB (admin only) |
| `qrcode` | 22.92 / 8.59 kB (inside shared vendor) | 22.92 / 8.59 kB (admin only) |
| shared vendor | 170.73 / 53.06 kB | 143.75 / 42.77 kB |
| React | 210.92 / 65.85 kB | 205.98 / 63.50 kB |
| icons | 28.29 / 10.06 kB | 27.63 / 9.69 kB |
| **Customer QR first load** | **1,215.06 / 333.97 kB** | **771.35 / 232.04 kB** |
| **Admin first load** | **1,215.06 / 333.97 kB** | **1,003.54 / 291.54 kB** |

Admin screens load on demand: `MasterAdminView` 44.32/9.62, `AdvertisementManagementView` 33.57/7.09, `ReviewCustomizerView` 25.48/7.47, `ScanLogsView` 22.91/5.13, `AssignCardModal` 20.28/5.15, `UsersManagementView` 16.23/3.91, `NfcGeneratorView` 15.76/4.71, `BatchGeneratorModal` 6.33/2.00, `PrintSheetView` 5.99/1.85, `MobileSimulatorModal` 3.09/1.25 (kB raw/gzip).

Server bundle: `server.js` **70.1 kB** (esbuild, `--packages=external`).

### 6.2 Runtime verification (local production server)

| Probe | Result |
|---|---|
| `GET /api/health` | `200 {"success":true,"status":"ok","database":"firestore","aiConfigured":true}` |
| Security headers | `nosniff`, `SAMEORIGIN`, `strict-origin-when-cross-origin`, Permissions-Policy, COOP, CSP-Report-Only |
| `GET /api/cards/0001` | `200`; response contains **no** `assignedToEmail` (sanitizer) |
| `POST /api/generate-review {}` | `400 CARD_ID_REQUIRED` |
| `OPTIONS` + `Origin: https://evil.example` | **no** `Access-Control-Allow-Origin` |
| `OPTIONS` + `Origin: http://localhost:5173` | origin echoed |
| `GET /api/ads?public=true` | `200`, eligible ads only |
| Compression | `Content-Encoding: gzip` |
| Asset caching | `public, max-age=31536000, immutable` |
| `GET /r/0001` | `200`; entry chunk `200`; `CustomerRoot` chunk `200`; chunk does **not** reference `vendor-firebase-auth` |
| `GET /fonts/plus-jakarta-sans-latin.woff2` | `200`, `font/woff2`, immutable, 27,348 B |
| `/api/health` cache header | `no-store` |
| CSP font sources | `'self' data:`; no `gstatic`/`googleapis` |
| TypeScript | `tsc --noEmit` → **0 errors** |
| Build | `vite build` + `esbuild` → **success** |

No Firestore write, live Gemini call or rules deploy was performed.

---

## 7. Files changed

**35 files changed vs `b2ecf10`** before this report was added (3,959 insertions, 657 deletions); this report is the 36th.

New files: `src/utils/safeUrl.ts`, `src/firebaseCore.ts`, `src/utils/firestoreClean.ts`, `src/utils/ads.ts`, `src/utils/reviewClient.ts`, `src/customer/CustomerRoot.tsx`, `public/fonts/*.woff2`, `.github/workflows/ci.yml`.

Rewritten/split: `src/main.tsx` (router), `src/firebase.ts` (Auth on core), `src/utils/api.ts` (re-exports), `src/utils/adsApi.ts` (admin on public helpers), `vite.config.ts` (chunk strategy).

Hardened: `server.ts`, `api/generate-review.ts`, `vercel.json`, `index.html`, `src/index.css`.

Full per-file table is in `OPTIMIZATION_BEFORE_AFTER.md` §9.

---

## 8. Risks introduced and how they were contained

| Risk | Containment |
|---|---|
| Route regex could mis-route an admin URL | Only `/r|c|review|nfc/:id` prefixes take the light path; the admin shell keeps the original customer logic as fallback for `#`/query forms |
| Split modules could drift from the originals | Extracted verbatim; `api.ts` re-exports the same symbols; typecheck gates it |
| Self-hosted fonts could change metrics | Same families/weights/latin subset; `font-display: swap`; preload main font |
| `vendor-qrcode` split could break print/NFC | Admin still statically pulls it via the cards table; print/NFC screens still resolve it |
| CSP could break sign-in | Report-only, and `frame-ancestors`/`form-action`/connect rules unchanged; popup sign-in still allowed |
| Compression could break streaming | Standard middleware; verified `Content-Encoding: gzip` |
| JSON cache could serve stale cards | Invalidated on mtime **or** size change |

**Rollback:** `git revert <sha>` (history preserved) or `git reset --hard b2ecf10` (discards all work). `dist/`, `server.js`, `node_modules/` are gitignored.

---

## 9. Deliberately NOT done (and why)

These are the remaining High items. They need your decision or privileged access; doing them silently would be unsafe.

| Item | Why not done | What you need to do |
|---|---|---|
| **Deploy `firestore.rules`** / add config | `firebase.json` + `firestore.indexes.json` are absent, so `firebase deploy` cannot run as-is. Rules are the real authority; changing them without review could lock out the app | Review rules, create Firebase config, deploy in a staging project first |
| **Purge committed PII** | `data/cards.json` / seed data contain business + assignment data; deletion is destructive and irreversible | Back up, decide what is public, then migrate |
| **Credentialed server Firestore identity** (`SEC-08` root cause) | Server writes are still evaluated as an unauthenticated principal; fixing needs an Admin SDK service account or an authenticated BFF | Provide a service account / Cloud Run identity, or move writes to an authenticated BFF |
| **Logo externalization** | Base64 logos make `cards.json` 1.67 MB and every card doc large; migration touches live Firestore | Approve a migration plan (backup → dry-run → upload to Storage → rewrite refs) |
| **Public AI quota / billing cap** | Rate limit is in-memory per instance; a real quota is a product/billing decision | Set a Gemini spend cap or move to authenticated generation |
| **Distributed rate limiting** | Current limiter is per-process; multiple instances multiply the limit | Use Redis/Firestore-backed counters or an edge WAF |
| **CSP enforcement** | Report-only is intentional; enforcing without browser data can break the app | Collect a week of reports, then flip to enforcing |
| **`firebase/firestore/lite`** | Biggest remaining weight (Firestore 331 kB + vendor 144 kB), but `onSnapshot` usage must be audited and rules/browser verified | Approve a spike branch with browser testing |
| **Print-sheet QR on demand** (`PERF-04`) | Admin-only; no effect on the QR path | Optional follow-up |
| **Test suite / emulator** | No tests existed; adding them is a larger project than this pass | Start with route-split smoke tests + rules unit tests via emulator |

---

## 10. Commit & delivery status

```
af07655  docs: record measured before/after optimization results
b134c3c  perf(web): split customer QR route, self-host fonts, isolate QR chunk
35d72f7  perf(web): split admin screens, harden server, trim first paint
b2ecf10  refactor: improve AI error handling and admin state   ← baseline
```

**Push status: blocked.** GitHub rejected the push:

```
remote: Permission to 66shashwatkumar66-cmd/3bysd-smart-review-system.git denied to sg-surya.
fatal: ... 403
```

The machine's stored credential is `sg-surya`; the repository is owned by `66shashwatkumar66-cmd`, and `gh` is not logged in. To finish delivery, do one of:

1. `gh auth login` as the repository owner, **or**
2. add `sg-surya` as a collaborator, **or**
3. provide a PAT for the owner account.

Then run `git push origin main`.

---

## 11. Appendix — evidence classes and caveats

| Class | Meaning | Count in audit |
|---|---|---|
| VERIFIED | Directly observed in code, build output or runtime probe | 139 |
| INFERRED | Strong deduction from code/config, not executed | 2 (`SEC-18`, `PERF-05`) |
| UNVERIFIED | Could not confirm in this environment | 2 (`SEC-15`, `SEC-23`) |
| N/A | Not applicable / already handled | 1 (`PROD-09`) |

**Static vs runtime:** bundle sizes are static analysis of the built output; header/health/route results are runtime probes against `server.js`. No browser rendering, Lighthouse score, or Firestore write was executed, so no such claim is made.

**Known caveats:** in-memory rate limits are per instance; the CSP is report-only; the server's Firestore identity is still unauthenticated; `data/cards.json` still contains embedded logos.

---

**Bottom line:** the customer QR page dropped from **333.97 → 232.04 kB gzip (−30.5%)** and from **1,215.06 → 771.35 kB raw (−36.5%)**, the admin workspace is **12.7% lighter**, the wildcard-CORS / missing-headers / unvalidated-URL / weak-secondary-auth cluster is closed, server parsing/compression/caching are fixed, and the app can actually be started in production. The remaining High items are the ones only you can authorize.
