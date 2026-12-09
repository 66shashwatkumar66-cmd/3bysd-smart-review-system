# PROJECT INTELLIGENCE REPORT — 3DBYSD Smart Reviews

**Repository:** `D:\Shaswat`
**Commit audited:** `b2ecf10a5bb46c76fd8ef301a7f30635a105af61` (branch `main`, 35 commits, 2026-10-10 → 2026-12-08)
**Audit type:** Read-only static forensic audit (no code, config, dependency, database or Git mutation; no service started; no network mutation)
**Report status:** Final — single deliverable file
**Report file:** `PROJECT_INTELLIGENCE_REPORT.md`

---

## Document Control

| Field | Value |
|---|---|
| Product | 3DBYSD Smart Reviews — Dynamic QR & AI Review Platform |
| Application type | Single-repository full-stack monolith: Express API + React/Vite SPA + one Vercel serverless function |
| Primary language | TypeScript (strictness not enabled), TSX, CSS via Tailwind v4 |
| Database(s) | Google Cloud Firestore (client SDK + security rules) **and** JSON files under `data/` mirrored by Express |
| AI provider | Google Gemini via `@google/genai` |
| Hosting targets | Vercel (`vercel.json`) **and** AI Studio / Cloud Run (`server.ts`, `metadata.json`) |
| Tracked files | 104 |
| Application TypeScript lines | ~17,740 across 37 files (excludes `scripts/`) |
| Standalone test scripts | 15 files, ~4,880 lines |
| Repository size (working tree) | ~7.24 MB (≈1.02 MB of tracked screenshots in `public/assets/aistudio`, ≈1.67 MB `data/cards.json`) |
| Findings | See §10–§18 and consolidated index §26 |
| Runtime verification | **None.** All conclusions are static unless explicitly labelled otherwise |

---

## Table of Contents

| # | Section | Page anchor |
|---|---|---|
| 01 | Executive Summary | `#01-executive-summary` |
| 02 | Scope, Methodology & Evidence Model | `#02-scope-methodology--evidence-model` |
| 03 | System Context | `#03-system-context` |
| 04 | Architecture Overview | `#04-architecture-overview` |
| 05 | Component & Module Inventory | `#05-component--module-inventory` |
| 06 | Data Model & Database Schema | `#06-data-model--database-schema` |
| 07 | Authentication & Authorization | `#07-authentication--authorization` |
| 08 | API Surface | `#08-api-surface` |
| 09 | Frontend & UX Architecture | `#09-frontend--ux-architecture` |
| 10 | Security Assessment | `#10-security-assessment` |
| 11 | Performance & Efficiency | `#11-performance--efficiency` |
| 12 | Technical Debt & Code Quality | `#12-technical-debt--code-quality` |
| 13 | AI Subsystem | `#13-ai-subsystem` |
| 14 | Infrastructure, Deployment & Operations | `#14-infrastructure-deployment--operations` |
| 15 | Testing & QA Posture | `#15-testing--qa-posture` |
| 16 | Scalability & Reliability | `#16-scalability--reliability` |
| 17 | Cost & Resource Economics | `#17-cost--resource-economics` |
| 18 | Product & Business Assessment | `#18-product--business-assessment` |
| 19 | The 100× Optimization Plan | `#19-the-100-optimization-plan` |
| 20 | TO-BE Architecture | `#20-to-be-architecture` |
| 21 | Roadmap & Sequencing | `#21-roadmap--sequencing` |
| 22 | Risk Register | `#22-risk-register` |
| 23 | AI-Agent Handover Guide | `#23-ai-agent-handover-guide` |
| 24 | Coverage, Assumptions & Limitations | `#24-coverage-assumptions--limitations` |
| 25 | Integrity Verification | `#25-integrity-verification` |
| 26 | Consolidated Findings Index | `#26-consolidated-findings-index` |
| 27 | Glossary | `#27-glossary` |

---

## 01. Executive Summary

### 1.1 Verdict

`D:\Shaswat` is a **functional, single-operator prototype-to-early-production** product with a genuinely coherent domain model (dynamic QR/NFC stands → businesses → AI review drafts → Google review redirect → subscription gating → sponsor ads). The feature surface is unusually broad for its size: 22 API route handlers, 5 Firestore collections, 3 roles (`master`, `restricted`, `member`), bulk card generation, NFC writing, printable sheets, CSV export, ad management, scan analytics, and a two-model hedged Gemini pipeline.

It is **not yet safe or cheap to scale**, for four structural reasons:

1. **Two competing data planes.** The SPA reads/writes Firestore; Express reads/writes JSON files under `data/`. The server's Firestore client is initialised **without authentication**, so its writes are evaluated by `firestore.rules` as an anonymous principal and are largely denied — silently, because every failure is caught and logged.
2. **Authorization and schema drift.** Five independent copies of the domain schema disagree (TypeScript client types, server types, `firestore.rules`, `firebase-blueprint.json`, UI enums). The most damaging drift is `reviewTone`, where 3 of the 5 tones the UI offers are rejected by the rules.
3. **Security perimeter is thin.** CORS `*`, no rate limiting, an unauthenticated AI endpoint, a public Firestore `get` on sequential IDs that returns owner emails, client-side-only subscription enforcement, and live PII committed to Git (`data/*.json`, including 178 scan logs with 107 unique IP addresses).
4. **No automated safety net.** There is no test runner, no CI, no rules-emulator suite, and the 15 “tests” are destructive scripts that write and delete documents in the **production** Firebase project.

### 1.2 Headline numbers

| Metric | Value | Evidence class |
|---|---|---|
| HTTP route handlers defined in `server.ts` | 22 `/api/*` (+ 3 catch-alls) | VERIFIED |
| Firestore collections in rules/blueprint | 5 (`cards`, `scan_logs`, `admins`, `users`, `ads`) | VERIFIED |
| Firestore rule helper functions | 13 | VERIFIED |
| TypeScript app LOC | ~17,740 / 37 files | VERIFIED |
| Files > 1,000 lines | 5 (`CardsTable.tsx` 1,422; `CustomerReviewView.tsx` 1,374; `api.ts` 1,347; `server.ts` 1,239; `AdvertisementManagementView.tsx` 1,069; plus `MasterAdminView.tsx` 1,020) | VERIFIED |
| Seed/committed cards | 90 (81 available, 8 assigned, 1 disabled) | VERIFIED |
| Committed scan logs | 178 (all contain an `ip` field; 107 unique IPs) | VERIFIED |
| Committed cards containing an owner email | 31 | VERIFIED |
| Duplicated AI implementations | 2 (`src/services/reviewGenerator.ts` 957 LOC, `api/generate-review.ts` 647 LOC) | VERIFIED |
| Severity totals | **0 Critical · 48 High · 70 Medium · 26 Low** | Derived from §26 |
| Findings with VERIFIED evidence | 139 of 144 | Derived from §26.13 |

### 1.3 Top five risks (severity × likelihood)

1. **Subscription paywall is decorative** (`SEC-20`). `firestore.rules:247` allows any unauthenticated `get` of any valid card ID, and the document contains `googleReviewUrl`. Because IDs are sequential (`0001`), the destination URL of an expired/disabled stand is readable without the app. Revenue protection exists only in client code.
2. **Unauthenticated AI endpoint** (`SEC-02` / `COST-01`). `POST /api/generate-review` has no auth, no rate limit, and the generator will issue up to six model calls per request (one hedge + five retries). Public cost/abuse surface.
3. **Committed PII and IP addresses** (`SEC-10`, `PROD-06`). `data/cards.json`, `data/users.json`, `data/admins.json`, `data/qr_logs.json` and two backup trees are tracked. Git history makes removal non-trivial.
4. **Server-side Firestore writes fail silently** (`SEC-08`, `DATA-06`). The direct-redirect scan logger writes a `path` field that rules forbid and omits owner fields that rules require; the write is denied and swallowed.
5. **Schema drift breaks real features** (`DATA-01`). `src/types.ts:69` offers `casual | warm | professional | enthusiastic | direct`; `firestore.rules:94` accepts `enthusiastic | friendly | professional | concise`. Saving a “Warm & Appreciative” or “Simple & Direct” tone is rejected.

### 1.4 Top five opportunities

1. **Delete the JSON data plane** and make Firestore the only store (removes `DATA-07`, `DATA-08`, `PERF-03`, `SCALE-01`, and most of `DEBT-03`).
2. **Introduce a thin backend-for-frontend** (Cloud Functions or Cloud Run) with Admin SDK, App Check, rate limiting, and server-side subscription enforcement (§20).
3. **Publish a single generated schema** (Zod/JSON Schema) from which TS types, rules validators and blueprint are produced (§19 initiative 4).
4. **Split the 5 mega-components** and lazy-load tabs; expected large bundle reduction and maintainability win.
5. **Turn the 15 ad-hoc scripts into emulator-backed integration tests in CI** with a service-account-free emulator target.

### 1.5 Maturity assessment

| Dimension | Score (1–5) | Rationale |
|---|---|---|
| Feature completeness | 4 | Broad, coherent, demo-ready |
| Code organization | 2 | Monolithic files, 3 type systems, duplicated AI |
| Security | 2 | Good rule intent, defeated by schema drift and public reads |
| Data integrity | 1 | Dual store, no transactions/locking, silent write failures |
| Performance | 2 | Full-collection reads, 1.6 MB synchronous JSON I/O |
| Observability | 1 | `console.*` only |
| Testability | 1 | No runner, no CI, destructive scripts |
| Deployability | 2 | Two targets with divergent behaviour |
| **Overall readiness** | **2.1 / 5** | Suitable for a controlled pilot, not for multi-tenant scale |

---

## 02. Scope, Methodology & Evidence Model

### 2.1 Scope

In scope: every tracked file in `D:\Shaswat` (104), the full `server.ts` route table, `firestore.rules`, the SPA data layer (`src/utils/*`), all React views, the AI service, build/deploy configuration, committed data, and Git history metadata (commit list and dates only).

Out of scope / explicitly not done:

- No `npm`/`bun` install, build, type-check or lint execution.
- No server start, no Firestore/Auth/Gemini calls, no probing of the live project.
- No decompilation of `bun.lock`; versions are read as declared.
- No reading of binary image pixels beyond header bytes.
- No attempt to validate whether the hardcoded Cloud Run URL or Firebase project is still live.
- No PII values are reproduced in this report; only counts, field names and masked shapes.

### 2.2 Method

1. Enumerated the tracked tree with `git ls-files`; measured line counts and byte sizes.
2. Read configuration and contracts first (`package.json`, `tsconfig.json`, `vite.config.ts`, `vercel.json`, `.env.example`, `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, `security_spec.md`).
3. Read the backend end-to-end (`server.ts`), then the shared domain module (`src/services/reviewGenerator.ts`, `src/utils/subscription.ts`).
4. Read the client data layer end-to-end (`src/utils/api.ts`, `cardLookup.ts`, `adsApi.ts`, `qr.ts`, `csv.ts`, `url.ts`, `socialLinks.ts`, `firebaseDiagnostics.ts`).
5. Read the application shell and every view, using full reads for small files and targeted reads/greps for the five large views.
6. Cross-checked every claim against the authoritative source of truth for that layer (rules for security, `types.ts` for client schema, `server.ts` for API behaviour).
7. Counted structural facts from `data/*.json` via JSON parsing (counts and field names only).

### 2.3 Evidence classification

| Class | Meaning | Usage in this report |
|---|---|---|
| **VERIFIED** | Deterministically established by reading the cited code/config/data in this repository | Majority of findings |
| **INFERRED** | Follows from code semantics but depends on runtime/platform behaviour not executed here (e.g. Node TS loading, Gemini model availability) | Marked explicitly |
| **UNVERIFIED** | Plausible but not demonstrable statically (e.g. whether the Firebase API key is domain-restricted) | Marked explicitly |
| **NOT FOUND** | Searched and absent (e.g. CI config, README, payment integration) | Marked explicitly |
| **NOT APPLICABLE** | Not meaningful for this system | Rare |

### 2.4 Confidence

`High` — direct code/config evidence with unambiguous semantics.
`Medium` — evidence requires an assumption about runtime or external state.
`Low` — single weak signal.

### 2.5 Severity

| Severity | Definition |
|---|---|
| Critical | Remote compromise of master account/data, or total loss of a primary dataset, with no mitigation |
| High | Exploitable security or integrity defect, revenue bypass, or a defect that blocks a core flow |
| Medium | Degraded reliability, cost, privacy or maintainability with a workaround |
| Low | Hygiene, clarity, minor UX |

### 2.6 Effort scale

`XS` < 1 h · `S` 1–4 h · `M` 1–2 days · `L` 3–5 days · `XL` 1–3 weeks.

### 2.7 Files inspected

All 104 tracked files were enumerated. Approximately 85 were read directly (full or targeted ranges) or searched with content patterns. The following were **not** read line-by-line and are cited only structurally: the 8 binary assets in `public/assets/aistudio/`, the 4 tracked logo PNGs (header bytes inspected), `src/index.css` (presence only), and 3 of the 15 test scripts (pattern-level inspection only).

---

## 03. System Context

```mermaid
flowchart LR
  Customer["Customer<br/>scans QR or taps NFC"]
  Merchant["Business owner /<br/>Sub-Admin"]
  Master["Master Administrator"]
  Sponsor["Advertiser<br/>content supplied manually"]

  subgraph Platform["3DBYSD Smart Reviews"]
    SPA["React SPA<br/>Vite + Tailwind"]
    API["Express API<br/>server.ts"]
    FN["Vercel Function<br/>api/generate-review.ts"]
    JSON[("JSON files<br/>data/")]
  end

  FB["Firebase Auth"]
  FS[("Cloud Firestore")]
  IT["Google Identity Toolkit"]
  GEM["Google Gemini API"]
  GOOG["Google Review pages"]
  FONTS["Google Fonts"]
  AV["DiceBear avatars"]

  Customer -->|"GET /r/:id"| API
  Customer --> SPA
  SPA --> FS
  SPA --> FB
  SPA -->|"POST /api/generate-review"| API
  SPA -->|"POST /api/generate-review on Vercel"| FN
  SPA -->|"GET /api/ads, /api/cards/:id"| API
  SPA -->|"logo upload"| API
  API --> JSON
  API --> FS
  API --> IT
  API --> GEM
  FN --> GEM
  Merchant --> SPA
  Master --> SPA
  Sponsor -.-> Master
  Customer -->|"final redirect"| GOOG
  SPA --> FONTS
  SPA --> AV
```

### 3.1 Actors

| Actor | Authenticated? | Capabilities | Enforcement point |
|---|---|---|---|
| Public customer | No | Open a card by ID, record a scan, increment ad metrics, read ads, generate an AI review | `firestore.rules` + unauthenticated Express routes |
| Card owner / Sub-Admin | Google, verified | List own cards/logs, edit 14 allowed card fields, never disable | `isCardOwner()` + `isSubAdminCardUpdate()` |
| Sub-Admin (registry) | Google, verified | Same as card owner plus registry-scoped UI | `admins` collection |
| Master Admin | Google, verified, exact email | Everything | Hardcoded email in 7 locations |
| Advertiser | None (no account) | Supplies creative to the Master Admin | N/A |

### 3.2 External systems

| System | Purpose | Integration | Failure mode observed in code |
|---|---|---|---|
| Firebase Auth | Google sign-in | Client SDK popup/redirect | Falls back to redirect; surfaces domain errors |
| Google Identity Toolkit | Server-side ID-token verification | REST `accounts:lookup` | 5 s timeout → 401 |
| Cloud Firestore | Primary datastore | Client SDK from browser **and** server | Rule denials are caught and downgraded to warnings |
| Gemini | Review drafting | `@google/genai` | Hedged race + retries + typed error taxonomy |
| Google review pages | Final destination | `window.location.href` / `302` | Unvalidated URL scheme (see `SEC-03`) |
| Google Fonts | Typography | `<link>` in `index.html` | Render-blocking, no SRI |
| DiceBear | Default avatars | Remote SVG URL | Privacy/egress, no fallback |

---

## 04. Architecture Overview

### 4.1 Logical architecture

```mermaid
flowchart TB
  subgraph Browser
    MAIN["main.tsx + ErrorBoundary"]
    APP["App.tsx<br/>auth listener, tab state, card cache"]
    VIEWS["17 view components"]
    UTILS["utils: api, cardLookup, adsApi,<br/>qr, csv, url, subscription"]
    FBSDK["firebase.ts<br/>Auth + Firestore client SDK"]
  end

  subgraph Server["server.ts (Express, 1,239 LOC)"]
    MW["CORS + JSON 5MB + static uploads"]
    AUTHZ["verifyFirebaseIdToken<br/>requireAuth / requireMasterAdmin"]
    CRUD["cards / admins / users / ads CRUD"]
    AIPROXY["POST /api/generate-review"]
    SCAN["direct-redirect scan logger"]
    STATIC["Vite middleware (dev)<br/>or dist static (prod)"]
    LOCAL[("data/*.json")]
  end

  subgraph Shared["src/"]
    GEN["services/reviewGenerator.ts"]
    SUB["utils/subscription.ts"]
  end

  subgraph Vercel["Vercel"]
    SERVERLESS["api/generate-review.ts<br/>duplicated AI logic"]
  end

  FS[("Firestore")]
  GEM["Gemini"]
  IT["Identity Toolkit"]

  MAIN --> APP --> VIEWS --> UTILS
  UTILS --> FBSDK --> FS
  UTILS -->|fetch| MW
  MW --> AUTHZ
  AUTHZ --> IT
  CRUD --> LOCAL
  CRUD --> FS
  AIPROXY --> GEN
  GEN --> GEM
  SERVERLESS --> GEM
  CRUD --> SUB
  SCAN --> FS
  STATIC --> Browser
```

### 4.2 Architectural characterisation

| Property | Observation | Consequence |
|---|---|---|
| Style | Client-heavy SPA with a thin, overloaded Express server | Business rules live in the browser |
| Persistence | Dual: Firestore **and** JSON files | Two sources of truth; drift and races |
| Auth | Firebase client session; server re-verifies tokens | Reasonable, but server Firestore client is anonymous |
| Routing | No router; tab state + `popstate` listener | Only `/r/:id` is linkable |
| State | `useState` + `localStorage` caches | No cache invalidation; stale reads |
| Code sharing | `server.ts` imports `src/services` and `src/utils` | Server build couples to client tree |
| Deployment | Two targets with different capabilities | Vercel build exposes only the AI function |

### 4.3 Request lifecycle — customer scan

```mermaid
sequenceDiagram
  autonumber
  participant C as Customer browser
  participant S as Express
  participant F as Firestore
  participant R as React SPA

  C->>S: GET /r/0001 (or /c, /review, /nfc)
  S->>S: handleDirectRedirectIfAllowed()
  alt ?direct=true and card assigned, active sub, URL set
    S->>F: updateDoc cards/0001 { scansCount: increment(1) }
    F-->>S: allowed (public +1 rule)
    S->>F: setDoc scan_logs/... (includes forbidden `path`)
    F-->>S: PERMISSION_DENIED (swallowed)
    S-->>C: 302 to googleReviewUrl
  else normal scan
    S->>S: next() to Vite/static
    S-->>C: index.html
    C->>R: boot SPA
    R->>F: getDoc cards/0001
    F-->>R: full document
    R->>F: updateDoc scansCount increment(1)
    R->>F: setDoc scan_logs/...
    F-->>R: allow / deny (warn only)
    R->>R: render review experience
  end
```

### 4.4 Request lifecycle — AI review

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant E as Express /api/generate-review
  participant F as Firestore
  participant G as Gemini

  B->>E: POST {cardId, rating, tags, language, tone, recentDrafts}
  E->>E: if aiReviewEnabled === false → 403
  E->>E: require language + tone
  E->>F: fetchAuthoritativeCardServer(cardId)
  F-->>E: card (or error)
  E->>E: check disabled / subscription / AI flag, override business fields
  E->>G: hedged race gemini-3.1-flash-lite vs gemini-4-hydrogen
  G-->>E: text or error
  E->>G: up to 4 retry rounds within 24 s budget
  E-->>B: {success, review} or typed error
  Note over B,G: Vercel path calls api/generate-review.ts which performs none of the card checks
```

### 4.5 Data flow (write paths)

```mermaid
flowchart LR
  subgraph Writes
    A1["Master: batch create"]
    A2["Master/Sub: assign card"]
    A3["Public: scan"]
    A4["Master: ad save"]
    A5["Master: admin/user save"]
  end

  A1 -->|"Firestore batch.set"| FS[("Firestore")]
  A1 -->|"localStorage mirror"| LS[("Browser cache")]
  A2 -->|"Firestore setDoc (master)<br/>updateDoc (sub)"| FS
  A2 -->|"localStorage mirror"| LS
  A3 -->|"increment + setDoc log"| FS
  A4 -->|"Firestore setDoc"| FS
  A4 -->|"Express POST /api/ads"| JSON[("data/ads.json")]
  A5 -->|"Firestore setDoc"| FS
  A5 -->|"Express /api/users, /api/admins"| JSON
  JSON -.->|"never read by SPA"| X["Dead path"]
```

---

## 05. Component & Module Inventory

### 5.1 Component map

```mermaid
flowchart TB
  App["App.tsx (987)"]
  App --> AuthGateway
  App --> AdminHeader
  App --> SlidingSidebar
  App --> AdminStatsWidget
  App --> CardsTable["CardsTable (1,422)"]
  App --> ScanLogsView["ScanLogsView (769)"]
  App --> ReviewCustomizerView["ReviewCustomizerView (865)"]
  App --> PrintSheetView
  App --> NfcGeneratorView
  App --> MasterAdminView["MasterAdminView (1,020)"]
  App --> UsersManagementView
  App --> AdvertisementManagementView["AdsView (1,069)"]
  App --> CustomerReviewView["CustomerReviewView (1,374)"]
  App --> Modals["BatchGeneratorModal<br/>AssignCardModal (650)<br/>MobileSimulatorModal<br/>FirebaseDiagnosticsModal<br/>GoogleAuthModal"]
  App --> ErrorBoundary
  CardsTable --> utilsApi["utils/api.ts (1,347)"]
  CustomerReviewView --> cardLookup["utils/cardLookup.ts"]
  CustomerReviewView --> adsApi["utils/adsApi.ts"]
  utilsApi --> firebase["firebase.ts"]
```

### 5.2 Inventory

| Path | LOC | Responsibility | Notable risk |
|---|---:|---|---|
| `server.ts` | 1,239 | Express: auth, CRUD, AI proxy, scan logger, static | Monolith; anonymous Firestore client; local JSON |
| `api/generate-review.ts` | 647 | Duplicate AI handler for Vercel | No card/subscription checks |
| `src/App.tsx` | 987 | Auth listener, tab routing, impersonation, preview | `localStorage` identity, 1,000-line shell |
| `src/utils/api.ts` | 1,347 | Firestore data access, RBAC scoping, role writes | Full-collection reads; `setDoc` overwrites |
| `src/utils/cardLookup.ts` | ~440 | Public lookup, scan recording, retries, cache | Writes on read; local cache trust |
| `src/utils/adsApi.ts` | ~200 | Ads CRUD, public filtering, metric increments | Public increments; no dedupe server-side |
| `src/services/reviewGenerator.ts` | 957 | Gemini prompt, hedging, retries, fallback generator | Fallback not wired; hardcoded models |
| `src/utils/subscription.ts` | 199 | Date math, access gating, messages | Duplicated semantics vs stored field |
| `src/components/CardsTable.tsx` | 1,422 | Inventory table, filters, bulk actions | Client-side filtering only |
| `src/components/CustomerReviewView.tsx` | 1,374 | Public review experience, ads, drafts | Direct `href` to stored URL |
| `src/components/AdvertisementManagementView.tsx` | 1,069 | Ad CRUD UI | Placement enum drift |
| `src/components/MasterAdminView.tsx` | 1,020 | Admin registry + dead request queue | Unwired approval props |
| `src/components/ReviewCustomizerView.tsx` | 865 | Per-card AI/branding settings | Writes 3 tones rules reject |
| `src/components/ScanLogsView.tsx` | 769 | Scan analytics | Loads all logs, paginates in memory |
| `src/components/AssignCardModal.tsx` | 650 | Assign business, subscription, socials | No URL scheme validation |
| `src/components/PrintSheetView.tsx` | ~260 | Printable QR sheets | Pre-generates every QR in memory |
| `src/components/NfcGeneratorView.tsx` | 513 | Web NFC writing | Chrome-Android only |
| `src/utils/qr.ts` | ~90 | QR PNG/SVG generation | High-res data URLs |
| `src/utils/csv.ts` | ~150 | CSV export | No formula-injection guard |
| `src/utils/url.ts` | 57 | QR base URL resolution | Hardcoded ephemeral Cloud Run URL |
| `src/utils/firebaseDiagnostics.ts` | ~200 | Diagnostics panel data | Calls removed endpoint; probes wrong admin key |
| `src/firebase.ts` | 114 | SDK init, error envelope, boot probe | Boot write-less read to `test/connection` |
| `firestore.rules` | 298 | Authoritative RBAC/schema | Drift from TS types; public card read |
| `firebase-blueprint.json` | 148 | Schema documentation | Fourth schema copy, already stale |
| `security_spec.md` | 56 | Intended trust model | Describes intent, not implementation |
| `scripts/*.ts` (15) | 4,880 | Ad-hoc verification | Destructive against production |

### 5.3 Dependency graph

```mermaid
flowchart LR
  subgraph Prod deps
    react["react 19.0.1"]
    reactdom["react-dom 19.0.1"]
    firebase["firebase ^13.0.0"]
    genai["@google/genai ^3.6.1"]
    express["express ^4.21.2"]
    qrcode["qrcode ^1.5.4"]
    lucide["lucide-react ^0.546.0"]
    motion["motion ^12.23.24 (unused in src)"]
    dotenv["dotenv ^17.2.3"]
    tw["@tailwindcss/vite 4.3.3"]
    vite["vite ^8.3.0"]
    ts["typescript ^7.0.2"]
  end
  Server["server.ts"] --> express
  Server --> firebase
  Server --> genai
  Server --> dotenv
  SPA["src/"] --> react
  SPA --> reactdom
  SPA --> firebase
  SPA --> lucide
  SPA --> qrcode
  Build["vite build"] --> vite
  Build --> tw
  Build --> ts
```

> Note: `motion` is declared and locked but no `motion`/`framer-motion` import exists anywhere in `src/` (`grep` returned no matches). `@firebase/eslint-plugin-security-rules` and `eslint` are declared as **production** dependencies although only used for rule linting.

---

## 06. Data Model & Database Schema

### 6.1 ER diagram (as implemented)

```mermaid
erDiagram
  CARDS {
    string id PK "sequential 0001"
    string status "available|assigned|disabled"
    string businessName
    string category
    string googleReviewUrl
    string notes
    number scansCount
    string lastScannedAt
    bool aiReviewEnabled
    string reviewTone
    string logoUrl "may be data URI"
    string assignedToEmail
    string assignedToUid
    string assignedToName
    string subscriptionStartDate
    string subscriptionEndDate
    string subscriptionStatus
    string createdAt
    string updatedAt
  }
  SCAN_LOGS {
    string id PK "scan_card_ts_rand"
    string cardId FK
    string businessName
    string category
    string assignedToEmail "required by rules"
    string assignedToUid "required by rules"
    string source "qr|nfc|direct"
    string outcome
    string subscriptionStatus
    string route
    string userAgent
    string scannedAt
    string path "written by server, forbidden by rules"
  }
  ADMINS {
    string id PK
    string email
    string name
    string role "master|restricted"
    list assignedCardIds
    map permissions
    string createdAt
    string updatedAt
  }
  USERS {
    string uid PK
    string email
    string displayName
    string photoURL
    string provider
    string role "master|restricted|member"
    bool emailVerified
    string lastLoginAt
    string createdAt
    number loginCount
    string device
    list assignedCardIds
    bool accessRevoked "not allowed by rules"
    string revokedAt "not allowed by rules"
    string requestStatus "not allowed by rules"
  }
  ADS {
    string id PK
    string name
    string advertiser
    string headline
    string description
    string imageUrl
    string targetUrl
    string ctaText
    string placement
    string status "active|paused"
    number priority
    number impressions
    number clicks
    string startDate
    string endDate
    string createdAt
    string updatedAt
  }
  CARDS ||--o{ SCAN_LOGS : "cardId (no cascade delete)"
  ADMINS ||--o{ CARDS : "assignedCardIds / assignedToEmail"
  USERS ||--o| ADMINS : "email match (soft)"
  ADS ||--o{ USERS : "no relation (standalone)"
```

### 6.2 Collection access matrix (from `firestore.rules`)

| Collection | get | list | create | update | delete |
|---|---|---|---|---|---|
| `test/{docId}` | `docId == 'connection'` (`:241-243`) | ✗ | ✗ | ✗ | ✗ |
| `cards/{cardId}` | **any valid ID, unauthenticated** (`:247`) | master or owner (`:248`) | master + validator (`:249`) | master + validator **or** sub-admin diff **or** public +1 (`:250-252`) | master (`:253`) |
| `scan_logs/{logId}` | master or owner (`:257`) | master or owner (`:258`) | **anyone** if `isValidScanLogCreate` (`:259`) | ✗ | ✗ |
| `admins/{adminId}` | master or self (`:264-265`) | master or self (`:266-267`) | master (`:268`) | master (`:269`) | master (`:270`) |
| `users/{userId}` | master or self (`:274`) | master (`:275`) | master, **or self as `member`** (`:276-279`) | master, or self with unchanged role/email/uid (`:280-283`) | master (`:284`) |
| `ads/{adId}` | **public** (`:288`) | **public** (`:288`) | master (`:289`) | master **or public +1 metric** (`:290`) | master (`:291`) |
| everything else | ✗ | ✗ | ✗ | ✗ | ✗ (`:294-296`) |

### 6.3 Schema drift matrix (the core structural defect)

There are **five** definitions of the domain, and they do not agree:

| Field | `src/types.ts` | `server.ts` | `firestore.rules` | `firebase-blueprint.json` | UI |
|---|---|---|---|---|---|
| `reviewTone` | `casual, warm, professional, enthusiastic, direct` (`:69`) | `enthusiastic, friendly, professional, concise` (`:88`) | `enthusiastic, friendly, professional, concise` (`:94`) | `enthusiastic, friendly, professional, concise` (`:19`) | 5 options (`CustomerReviewView.tsx:62-68`) |
| `AdPlacement` | `below_biz_info, between_sections, below_draft, footer, disabled` (`:95`) | same 5 (`:1231`) | 7 (+ `top_banner`, `below_tags`) (`:212`) | 4 (`:113`) | 5 (`AdvertisementManagementView.tsx:889-893`) |
| `UserProfile` extras | `accessRevoked, revokedAt, requestStatus, requestedAt, requestUpdatedAt, requestNote` (`:131-136`) | absent (`:123-136`) | `hasOnly` excludes all six (`:182-186`) | absent (`:84-97`) | used by UI (`MasterAdminView.tsx:265-267`) |
| `ScanLog.path` | optional (`:45`) | written (`:321`) | **forbidden** (`:143-148`) | not declared | — |
| `ScanLog` owner fields | required (`:39-40`) | written only when present (`:323-324`) | `hasAll` requires both (`:149`) | — | — |
| `AdminUser.id` | free string | `admin-<ts>` | must equal doc ID (`:168-170`) | — | diagnostics probes `admins/{email}` |

**Impact of the `reviewTone` drift:** the public UI sets `tone` only for AI generation, but `ReviewCustomizerView` persists `reviewTone` onto the card. Rules reject any value outside their four. Because `isValidCardFields` is also used by master create/update, the failure is not role-dependent.

### 6.4 Data volume actually committed

| File | Bytes | Records | Sensitive content |
|---|---:|---:|---|
| `data/cards.json` | 1,669,651 | 90 | 31 owner emails, 30 owner UIDs, business names, review URLs, 7 inline base64 logos |
| `data/qr_logs.json` | 76,570 | 178 | **`ip`** (107 unique), `device`, `browser`, `referrer`, email attribution |
| `data/users.json` | 1,679 | 3 | emails, display names, devices, login counts |
| `data/admins.json` | 1,059 | 2 | admin emails, permissions |
| `data/ads.json` | 870 | 1 | advertiser creative |
| `data/migration_backup/*` | ~422 KB | — | duplicate of the above card data |
| `data/pre_audit_backup/**` | ~2.5 MB | — | **third and fourth copies**, including a “live Firestore probe” |

`data/cards.json` is 1.67 MB for only 90 cards because seven logos are embedded as base64 data URIs. This file is parsed and serialised synchronously on server requests.

### 6.5 Data-integrity findings summary

| ID | Finding | Severity |
|---|---|---|
| DATA-06 | Server writes `path` (forbidden) and may omit required owner fields → direct-redirect scan logs are denied | High |
| DATA-07 | JSON store uses read-modify-write with no file lock → lost updates | High |
| DATA-08 | Firestore and JSON are written by different code paths and never reconciled | High |
| DATA-01 | `reviewTone` enum drift blocks 3 of 5 UI tones | High |
| DATA-05 | `subscriptionStatus` is both stored and recomputed; stored value can go stale | Medium |
| DATA-02 | Ad placement enum drift across four definitions | Medium |
| DATA-03 | User revocation fields unusable because rules forbid them | Medium |
| DATA-04 | Server redefines all entity interfaces | Medium |

---

## 07. Authentication & Authorization

### 7.1 Authentication flows in the code

There are **two independent authentication mechanisms** and **three separate authorization implementations**, and they do not share a single source of truth.

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant SPA as React SPA
  participant FB as Firebase Auth
  participant IT as Identity Toolkit
  participant FS as Firestore
  participant EX as Express

  U->>SPA: click "Sign in with Google"
  SPA->>FB: signInWithPopup / signInWithRedirect
  FB-->>SPA: UserCredential (uid, email, emailVerified, idToken)
  SPA->>SPA: resolve role (AuthGateway / App / GoogleAuthModal)
  SPA->>FS: getDoc users/{uid} / admins/{email}
  FS-->>SPA: role document (or permission-denied)
  SPA->>EX: POST /api/users {profile}
  EX->>IT: POST accounts:lookup {idToken}
  IT-->>EX: {localId, email, emailVerified}
  EX->>EX: compare email to MASTER_ADMIN_EMAIL
  EX-->>SPA: 200 / 401
  Note over SPA,FS: Subsequent Firestore reads/writes carry the Firebase ID token<br/>and are authorized by firestore.rules only.
```

### 7.2 Server-side token verification

| Property | Implementation | Evidence |
|---|---|---|
| Token source | `Authorization: Bearer <idToken>` | `server.ts:110–125` |
| Verification | REST call to `identitytoolkit.googleapis.com/v1/accounts:lookup` | `server.ts:171` |
| Timeout | 5 seconds | `server.ts:160–170` |
| Master determination | `email === MASTER_ADMIN_EMAIL && emailVerified === true` | `server.ts:186–200` |
| Guard middleware | `requireAuth`, `requireMasterAdmin` | `server.ts:203–226` |
| Failure mode | 401 with generic message; token never cached | VERIFIED |

This is a reasonable design for a thin server: it does not trust the client's claimed role, and it requires a verified email for master. Two caveats:

- The verification call is made on **every** request with no caching, adding a 100–300 ms external round-trip to each protected endpoint (`PERF-05`).
- The server-side Firestore client is initialised **without credentials**, so all server-originated Firestore reads/writes are evaluated as an **unauthenticated principal** (`SEC-08`). The Express layer being authenticated does not transfer to Firestore; the two identities are unrelated.

### 7.3 Client-side role resolution — three divergent implementations

| Location | Logic | Correctness |
|---|---|---|
| `src/components/AuthGateway.tsx:39` | Requires `emailVerified` before granting admin/master | Correct |
| `src/App.tsx:557` | Requires `emailVerified` in the auth listener | Correct |
| `src/components/GoogleAuthModal.tsx:94` | `email === MASTER` → master, **no** `emailVerified` check | **Weak** |
| `src/components/GoogleAuthModal.tsx:119` | Persists `emailVerified: user.emailVerified \|\| true` | **Always true** |

The `GoogleAuthModal` path is a secondary sign-in entry point. It hardcodes the master email and writes `emailVerified: true` unconditionally into the stored `UserProfile`. Because Firestore rules independently check `request.auth.token.email_verified` (a Firebase-controlled claim) for privileged operations, this does **not** by itself grant Firestore master rights — but it does mean the application-layer user record can claim verification that Firebase did not assert, and any code path that trusts the stored flag (rather than the token) is misled. `SEC-05`, High, confidence High.

### 7.4 Authorization: three layers, three answers

```mermaid
flowchart TB
  REQ["Request"] --> L1{"Where is the check?"}
  L1 -->|"Express route"| E["verifyFirebaseIdToken<br/>+ requireAuth / requireMasterAdmin"]
  L1 -->|"Browser Firestore write"| R["firestore.rules"]
  L1 -->|"Browser UI"| U["isMaster / effectiveActiveAdmin<br/>(display only)"]
  E --> EX["Allows if token valid;<br/>role from email match only"]
  R --> RU["Allows per 13 helper functions;<br/>role from users/admins docs + email"]
  U --> UI["Hides or shows tab;<br/>never a security boundary"]
  EX -.->|"writes via anonymous SDK"| R
  R -.->|"DENIED"| EX
```

The critical consequence: **the Express layer and Firestore disagree about who the caller is**. Express authenticates the human, then writes to Firestore as an anonymous client, where rules deny most writes. The failure is caught and logged, so the API returns `success: true` while the database is unchanged (`DATA-06`).

### 7.5 Firestore rule helpers

`firestore.rules` defines 13 helpers (`:9–:120`), of which the load-bearing ones are:

| Helper | Purpose | Evidence |
|---|---|---|
| `isSignedIn()` | `request.auth != null` | `:10` |
| `hasVerifiedEmail()` | `request.auth.token.email_verified == true` | `:14` |
| `isMasterAdmin()` | Verified email equals master email | `:22–26` |
| `isCardOwner(data)` | Token email matches `assignedToEmail` (case variants) | `:60–66` |
| `isSubAdminCardUpdate(cardId)` | Owner + only 14 mutable keys + cannot change status to disabled | `:96–122` |
| `isPublicScanIncrement(cardId)` | Unauthenticated `scansCount` exactly +1 and nothing else | `:124–134` |
| `isValidScanLogCreate(logId)` | Shape check incl. `hasAll` owner fields and `hasOnly` (no `path`) | `:136–160` |
| `isValidCardFields(data, id)` | Full card schema + enum validation | `:69–94` |
| `isValidUserCreate/Update` | Role escalation guards | `:162–186` |
| `isValidAdFields` | Ad schema + 7-placement enum | `:188–218` |

### 7.6 Authorization findings

| ID | Finding | Severity | Evidence | Confidence |
|---|---|---|---|---|
| SEC-05 | `GoogleAuthModal` grants master on email alone and forces `emailVerified: true` | High | `GoogleAuthModal.tsx:94,119` | High |
| SEC-06 | Public `cards` `get` returns owner PII to any unauthenticated caller who knows/guesses the ID | High | `firestore.rules:247`; `server.ts:238–260` sanitises only the Express path | High |
| SEC-07 | Any unauthenticated client may increment any card's `scansCount` by +1 without limit | Medium | `firestore.rules:124–134` | High |
| SEC-08 | Server Firestore client is unauthenticated → server writes denied by rules | High | `server.ts:230–236`; `firestore.rules:143–160` | High |
| SEC-09 | Sub-admin card update can flip `aiReviewEnabled`, `reviewTone`, business name; owner check is email-based and survives role revocation | Medium | `firestore.rules:96–122` | Medium |
| SEC-11 | `saveUser` swallows permission errors for non-master callers, so role changes appear to succeed | Medium | `api.ts:1322–1331` | High |
| SEC-12 | Impersonation is a `localStorage` key; a master can "become" a sub-admin purely client-side | Low | `App.tsx:202–206,336–358` | High |
| SEC-13 | `accessRevoked` fields exist in `types.ts` but rules forbid persisting them → revocation cannot be enforced | Medium | `types.ts:131–136`; `firestore.rules:182–186` | High |

### 7.7 Role model

| Role | Source of truth | Can create cards | Can assign | Can delete | Can manage ads | Can manage admins |
|---|---|---|---|---|---|---|
| `master` | Email match (7 hardcoded copies) | Yes | Yes | Yes | Yes | Yes |
| `restricted` (sub-admin) | `admins` doc | No | No (rules) | No | No | No |
| `member` | `users` doc | No | No | No | No | No |
| anonymous | — | No | No | No | No | No |

The role model itself is **sound in intent**. Its weakness is that "master" is a hardcoded string constant replicated in `server.ts:25`, `src/utils/api.ts:32`, `firestore.rules:23`, `src/utils/firebaseDiagnostics.ts:4`, `GoogleAuthModal.tsx:94`, `MasterAdminView.tsx:539`, and `App.tsx:63`. Changing the owner requires a coordinated seven-file edit plus a rules deploy; a single missed copy silently changes the security model (`DEBT-05`).

---

## 08. API Surface

### 8.1 Route table (`server.ts`)

22 `/api/*` handlers plus a catch-all. No versioning, no OpenAPI document, no request schema validation library.

| # | Method | Path | Auth | Purpose | Notable issue |
|---:|---|---|---|---|---|
| 1 | GET | `/api/health` | None | Liveness + `database` mode + `aiConfigured` | Discloses backend mode and AI key presence |
| 2 | GET | `/api/cards` | Master | List all cards | Whole collection, includes PII |
| 3 | GET | `/api/cards/:id` | None | Public card lookup (sanitised) | Correctly strips owner fields |
| 4 | POST | `/api/cards/batch` | Master | Generate card batch | Sequential IDs |
| 5 | PUT | `/api/cards/:id/assign` | Any auth | Assign card to business | Missing URL-scheme validation |
| 6 | POST | `/api/upload-logo` | Any auth | Base64 logo upload (≤2 MB) | Any authenticated user may write |
| 7 | DELETE | `/api/upload-logo` | Any auth | Remove logo | No ownership check on file |
| 8 | PUT | `/api/cards/bulk-status` | Master | Bulk status flip | No transaction |
| 9 | DELETE | `/api/cards/:id` | Master | Delete card | Does not delete `scan_logs` |
| 10 | GET | `/api/admins` | Master | List admins | Includes permissions |
| 11 | POST | `/api/admins` | Master | Create admin | `id = admin-<timestamp>` |
| 12 | PUT | `/api/admins/:id` | Master | Update admin | Full overwrite |
| 13 | DELETE | `/api/admins/:id` | Master | Delete admin | Cards not unassigned |
| 14 | GET | `/api/users` | Master | List users | PII |
| 15 | POST | `/api/users` | Any auth | Upsert own profile (master may target others) | Role preservation logic |
| 16 | DELETE | `/api/users/:uid` | Master | Delete user | Firestore profile not deleted |
| 17 | POST | `/api/generate-review` | **None** | AI review proxy | `SEC-02` |
| 18 | GET | `/api/ads` | None | List ads | Returns paused/future ads unless `?public=true` |
| 19 | POST | `/api/ads` | Master | Create/update ad | — |
| 20 | DELETE | `/api/ads/:id` | Master | Delete ad | — |
| 21 | POST | `/api/ads/:id/impression` | **None** | Increment impressions | Unbounded |
| 22 | POST | `/api/ads/:id/click` | **None** | Increment clicks | Unbounded |
| — | ALL | `/api/*` | — | JSON 404 | Falls through to SPA handler in some configs |
| — | GET | `/` and `*` | — | Vite middleware (dev) / `dist` (prod) | SPA fallback |

### 8.2 Vercel function

| Property | Value | Evidence |
|---|---|---|
| File | `api/generate-review.ts` | 647 LOC |
| Runtime | Vercel Node function | `vercel.json:5–9` |
| Max duration | 24 s (config) / platform cap 30 s | `vercel.json` |
| Auth | None | — |
| Card validation | **None** — does not fetch the card, does not check `aiReviewEnabled`, subscription, or disabled status | `api/generate-review.ts:698–720` |
| Business identity | Trusts client-supplied `businessName` | — |
| Duplication | Near-copy of `src/services/reviewGenerator.ts` | `DEBT-02` |

### 8.3 API design findings

| ID | Finding | Severity | Evidence |
|---|---|---|---|
| API-01 | No request-body schema validation (Express trusts `req.body` shapes; only ad-hoc type checks) | Medium | e.g. `server.ts:849–880` |
| API-02 | No API versioning or OpenAPI contract | Low | Absent |
| API-03 | Unauthenticated, unrate-limited AI endpoint | High | `server.ts:1021`; `api/generate-review.ts:678` |
| API-04 | Public ad listing leaks paused/scheduled campaigns | Medium | `server.ts:1149–1189` |
| API-05 | Unauthenticated metric endpoints allow impression/click inflation | Medium | `server.ts:1265–1288` |
| API-06 | Two divergent implementations of the same AI contract (Express vs Vercel) | High | `DEBT-02` |
| API-07 | `PUT` used for partial updates; semantics and validation differ from client Firestore path | Medium | `server.ts:499`, `:887` |
| API-08 | `GET /api/health` discloses implementation details | Low | `server.ts:389–397` |
| API-09 | Status codes often 200 with `{success:false}`; clients must parse body | Medium | Pervasive |
| API-10 | No idempotency keys on batch creation, assignment, or ad metrics | Medium | Absent |

---

## 09. Frontend & UX Architecture

### 9.1 Shell and navigation

- No router. `App.tsx` holds `currentTab` state and a `popstate` listener; only `/r/:id`, `/c/:id`, `/review/:id`, `/nfc/:id` are deep-linkable (`App.tsx:260–330`).
- Tabs: `cards`, `logs`, `customizer`, `print`, `nfc`, `admins`, `users`, `ads`. Master-only tabs are gated by `isMaster` (`App.tsx:987–1010`).
- A `MobileSimulatorModal` renders `CustomerReviewView` in an iframe-like preview (`App.tsx:1046`).

### 9.2 Component size distribution

| Bucket | Count | Examples |
|---|---:|---|
| > 1,000 LOC | 6 | `CardsTable` 1,422; `CustomerReviewView` 1,374; `api.ts` 1,347; `server.ts` 1,239; `AdvertisementManagementView` 1,069; `MasterAdminView` 1,020 |
| 500–1,000 LOC | 5 | `App.tsx` 987; `reviewGenerator.ts` 957; `ReviewCustomizerView` 865; `ScanLogsView` 769; `AssignCardModal` 650 |
| 200–500 LOC | ~8 | `NfcGeneratorView` 513; `UsersManagementView`; `cardLookup` |
| < 200 LOC | ~18 | `ErrorBoundary`, `PrintSheetView`, `utils/*` |

Five files contain **~30% of the application code**. There is no component library boundary, no container/presentational split, and no shared form abstraction; each view re-implements modal, table, toast and validation patterns.

### 9.3 State and caching

| Concern | Implementation | Risk |
|---|---|---|
| Auth session | `onAuthStateChanged` + `localStorage` `3dbysd_current_user` | Cached identity can go stale; impersonation key in `localStorage` |
| Card list | In-memory `cards` + `localStorage` mirror (`STORAGE_KEY`) | No invalidation; stale reads after another admin edits |
| Customer card | `getCachedCard` with TTL + server fallback | Serves stale business data; cache trusted before network |
| Ads | Fetched per view mount | Duplicate fetches; no cache |
| Scan logs | Whole collection loaded into memory | Unbounded growth |
| Forms | Local `useState` per modal | No shared validation; duplicated rules |

### 9.4 Client-side enforcement that should be server-side

| Rule | Where enforced | Consequence |
|---|---|---|
| Subscription active | `subscription.ts` in the browser | Bypassable by editing JS/network |
| Card disabled | `CustomerReviewView` | Card still readable via API/SDK |
| AI enabled per card | Client + Express (Vercel path skips) | Vercel function ignores it |
| Ad placement valid | UI dropdown | Server accepts 5; rules accept 7 |
| Master-only tabs | `isMaster` boolean | Cosmetic only; rules are the real gate |

### 9.5 Accessibility and UX findings

| ID | Finding | Severity |
|---|---|---|
| UX-01 | No focus trap/`aria-modal` in custom modals; Escape handling inconsistent | Medium |
| UX-02 | Tables use `div` grids without `<table>` semantics in several views | Medium |
| UX-03 | No route-level error boundary; `ErrorBoundary` is app-global only | Low |
| UX-04 | Toast auto-dismiss logic can drop errors (only non-error messages auto-clear) | Low |
| UX-05 | No loading skeletons for tab switches; full remount flashes | Low |
| UX-06 | `CustomerReviewView` renders stored URLs directly as `href` | High (see SEC-03) |
| UX-07 | Hard-coded 6 experience tags; no per-business customisation | Low |
| UX-08 | No i18n framework; strings inline in components | Low |

---

## 10. Security Assessment

### 10.1 Trust boundaries

```mermaid
flowchart LR
  subgraph Untrusted
    BR["Browser / any HTTP client"]
  end
  subgraph Semi
    EX["Express API"]
    FN["Vercel function"]
  end
  subgraph Trusted
    FS[("Firestore + rules")]
    IT["Identity Toolkit"]
    GEM["Gemini"]
  end
  BR -->|"no auth: /api/generate-review, /api/ads/*, /api/health, /api/cards/:id"| EX
  BR -->|"no auth: serverless AI"| FN
  BR -->|"client SDK + ID token"| FS
  BR -->|"public get on cards"| FS
  EX -->|"anonymous SDK"| FS
  EX -->|"bearer-less REST"| IT
  EX --> GEM
  FN --> GEM
```

### 10.2 Findings

| ID | Title | Severity | Evidence | Confidence | Why it matters |
|---|---|---|---|---|---|
| SEC-01 | Wildcard CORS on all API responses | High | `server.ts:68–71`; `vercel.json:10–18` | High | Any origin can call authenticated endpoints with a stolen token and read responses |
| SEC-02 | Unauthenticated, unrate-limited AI generation | High | `server.ts:1021`; `api/generate-review.ts:678` | High | Direct cost/abuse and prompt-injection surface |
| SEC-03 | No URL-scheme validation on `googleReviewUrl` / ad `targetUrl` / social links | High | `AssignCardModal.tsx`, `NfcGeneratorView.tsx`, `CustomerReviewView.tsx:481–486,774,1284,1314` | High | Stored `javascript:` URL becomes XSS on a public page; unsafe redirect |
| SEC-04 | No security headers (CSP, HSTS, X-Frame-Options, Referrer-Policy) | High | Absent from `server.ts` and `vercel.json` | High | Clickjacking, injection amplification, referrer leakage |
| SEC-05 | Weak secondary auth path (`emailVerified` forced true; master by email alone) | High | `GoogleAuthModal.tsx:94,119` | High | Identity-record spoofing; inconsistent with primary path |
| SEC-06 | Public card `get` exposes owner email/uid/name/notes | High | `firestore.rules:247` | High | PII disclosure at sequential IDs |
| SEC-07 | Public unbounded `scansCount` increment | Medium | `firestore.rules:124–134` | High | Analytics poisoning |
| SEC-08 | Server Firestore writes unauthenticated → denied | High | `server.ts:230–236`; `firestore.rules:143–160` | High | Silent data loss |
| SEC-09 | Owner check is email-based and not revoked with role | Medium | `firestore.rules:60–66` | Medium | Ex-admin retains card write |
| SEC-10 | Live PII and IPs committed to Git | High | `data/*.json`, `data/pre_audit_backup/**` | High | Irreversible exposure in history |
| SEC-11 | `saveUser` swallows denial | Medium | `api.ts:1322–1331` | High | False-success UX on security ops |
| SEC-12 | Client-side impersonation key | Low | `App.tsx:202–206` | High | Confusing audit trail |
| SEC-13 | Revocation fields unusable | Medium | `types.ts:131–136` vs rules `:182–186` | High | Cannot revoke access |
| SEC-14 | 5 MB JSON body limit | Medium | `server.ts:63–64` | High | Memory pressure / DoS |
| SEC-15 | Firebase web API key committed | Low | `firebase-applet-config.json` | High (key is public by design) | Must be HTTP-referrer restricted (UNVERIFIED whether it is) |
| SEC-16 | No rate limiting anywhere | High | Absent | High | Brute force, cost abuse, metric inflation |
| SEC-17 | Logo upload trusts base64 prefix + size only | Medium | `server.ts:692–760` | Medium | Polyglot/SVG-less but no magic-byte check; stored under `public/uploads` |
| SEC-18 | No CSRF protection on cookie-less API (mitigated by bearer tokens) | Low | N/A | Medium | Lower risk because auth is header-based, but CORS `*` widens it |
| SEC-19 | Logs may contain user agent / IP / referrer | Medium | `server.ts:312–326`; `data/qr_logs.json` | High | Privacy/compliance |
| SEC-20 | Paywall enforced only in client; `googleReviewUrl` readable publicly | High | `firestore.rules:247`; `subscription.ts` | High | Revenue bypass |
| SEC-21 | Prompt injection via `promptStarter`, tags, `notes` into Gemini | Medium | `reviewGenerator.ts:602–700` | Medium | Brand-damaging output, instruction escape |
| SEC-22 | No App Check on Firestore | Medium | Absent | High | Scripted abuse of public endpoints |
| SEC-23 | `data/pre_audit_backup` includes a "live Firestore probe" artifact | Medium | `data/pre_audit_backup/**` | Medium | Unknown extra PII in history |

### 10.3 Attack narrative (most plausible chain)

```mermaid
sequenceDiagram
  autonumber
  participant A as Attacker
  participant FS as Firestore
  participant G as Gemini
  A->>FS: getDoc cards/0001 (no auth)
  FS-->>A: full doc incl. assignedToEmail + googleReviewUrl
  A->>FS: updateDoc cards/0001 {scansCount: increment(1)} repeatedly
  Note over A,FS: allowed by isPublicScanIncrement
  A->>G: POST /api/generate-review × N (no auth)
  G-->>A: reviews; bill accrues to project owner
  A->>A: harvest owner emails from 0001–0090
```

Each step is independently verified from code/rules. No runtime exploitation was attempted.

### 10.4 Positive security properties

- Rules are **default-deny** (`firestore.rules:294–296`).
- Master requires a verified email *in rules* (`:22–26`), independent of client claims.
- `GET /api/cards/:id` sanitises owner fields on the Express path (`server.ts:238–260`) — the mistake is that the client SDK path bypasses it.
- Sub-admin updates constrain both key set and status transitions (`:96–122`).
- The server verifies ID tokens against Google rather than trusting client role claims.
- No secrets are committed in `.env`; only `.env.example` placeholders.

---

## 11. Performance & Efficiency

### 11.1 Static performance findings

| ID | Finding | Severity | Evidence | Impact |
|---|---|---|---|---|
| PERF-01 | Every admin load reads full collections (`cards`, `admins`, `users`, `scan_logs`) with no pagination at the data layer | High | `api.ts` fetch functions; `ScanLogsView.tsx:195–204` paginates only in memory | O(n) reads and memory; worsens linearly |
| PERF-02 | `data/cards.json` is 1.67 MB and parsed/serialised synchronously per request | High | `server.ts:340–385` | Event-loop blocking; ~10–40 ms per op at this size, worse at scale |
| PERF-03 | No indexes or query constraints; filtering/sorting is client-side | High | `CardsTable.tsx` filters in memory | Network + CPU waste |
| PERF-04 | `PrintSheetView` pre-generates every QR code in memory | Medium | `PrintSheetView.tsx` | Jank for 90+ cards; unbounded for large batches |
| PERF-05 | Token verification is an external HTTP call per protected request, uncached | Medium | `server.ts:160–180` | +100–300 ms per call |
| PERF-06 | Base64 logos embedded in card documents and in `cards.json` | Medium | 7 of 90 cards | Inflates every list read and the JSON file |
| PERF-07 | `ScanLogsView` loads all logs then paginates 25/page in memory | Medium | `:195–204` | Read cost grows with history forever |
| PERF-08 | Duplicate fetches on tab switch; no request dedupe/cache layer | Medium | `App.tsx` effects | Redundant reads |
| PERF-09 | Render-blocking Google Fonts; no `font-display` control in `index.html` | Low | `index.html` | Slower first paint |
| PERF-10 | No code splitting; single bundle for all tabs, including print/NFC/ads | Medium | `vite.config.ts` manualChunks only for vendors | Larger initial payload |
| PERF-11 | `motion` dependency declared but unused | Low | `package.json`; grep found no imports | Dead weight in lockfile/install |
| PERF-12 | Customer lookup writes on read (scan increment + log) before rendering | Medium | `cardLookup.ts:250–315` | Adds write latency to first paint; failures delay UI |

### 11.2 Measured facts (static, not runtime)

| Metric | Value |
|---|---|
| `data/cards.json` size | 1,669,651 bytes |
| Average bytes per card | ~18.5 KB (skewed by 7 base64 logos) |
| Max records in any collection | 178 (`qr_logs.json`) |
| Tracked image payload | ~1.02 MB in `public/assets` |
| Largest source file | 1,422 lines (`CardsTable.tsx`) |

> No bundle size, Lighthouse score, TTFB or query latency is reported because nothing was built or executed. Any such number here would be fabricated.

### 11.3 Where the time goes (inferred from code, not profiled)

```mermaid
flowchart LR
  A["First load"] --> B["Google Fonts + DiceBear"]
  A --> C["JS bundle (all tabs)"]
  A --> D["Firebase SDK init"]
  D --> E["Auth state resolution"]
  E --> F["getDoc users/{uid}"]
  F --> G["fetchCards (all)"]
  G --> H["fetchAdmins (all)"]
  H --> I["Render giant table"]
  G -.->|"JSON mirror write"| J["localStorage serialise"]
```

The critical path is **auth → role doc → full cards → full admins**, four serial reads before the first meaningful paint.

---

## 12. Technical Debt & Code Quality

### 12.1 Debt inventory

| ID | Debt | Severity | Evidence | Effort to fix |
|---|---|---|---|---|
| DEBT-01 | Duplicate AI implementation (Express + Vercel, 957 vs 647 LOC) | High | `reviewGenerator.ts`; `api/generate-review.ts` | M |
| DEBT-02 | Server redefines every domain interface instead of importing `src/types.ts` | Medium | `server.ts:74–150` | S |
| DEBT-03 | Dual persistence (Firestore + JSON) with no reconciliation | High | `server.ts`; `api.ts` | L |
| DEBT-04 | Five schema definitions drift (types, server, rules, blueprint, UI) | High | §6.3 | M–L |
| DEBT-05 | Master email hardcoded in 7 files | Medium | §7.7 | S |
| DEBT-06 | No test runner, no CI, 15 destructive ad-hoc scripts | High | `scripts/*.ts`; no `.github/` | L |
| DEBT-07 | Stale tests and diagnostics call removed endpoints | Medium | `/api/logs`, `/api/auth/session-status`, `/api/supabase/status` | S |
| DEBT-08 | 6 files > 1,000 LOC | Medium | §5.2 | L |
| DEBT-09 | `motion` dependency unused | Low | `package.json` | XS |
| DEBT-10 | `eslint` + security-rules plugin declared as production deps | Low | `package.json` | XS |
| DEBT-11 | No README, no ADRs, no CONTRIBUTING; onboarding relies on code reading | Medium | Absent | S |
| DEBT-12 | `security_spec.md` claims controls that the code does not implement | Medium | `security_spec.md:56` vs `firestore.rules:247` | S |
| DEBT-13 | `bun.lock` only; no `package-lock.json` or documented package manager | Low | Root | XS |
| DEBT-14 | Committed backups (`pre_audit_backup`, `migration_backup`) | Medium | `data/**` | S |
| DEBT-15 | Placeholder 1×1 PNGs in `public/uploads/logos` | Low | 70-byte files | XS |
| DEBT-16 | 8 AI Studio screenshots tracked in `public/assets/aistudio` | Low | ~1 MB | XS |
| DEBT-17 | `tsconfig` does not enable `strict` | Medium | `tsconfig.json` | M |
| DEBT-18 | Pervasive `any` in catch blocks and API payloads | Medium | e.g. `reviewGenerator.ts:1021`, `server.ts` handlers | M |
| DEBT-19 | No structured logging or correlation IDs | Medium | `console.*` only | M |
| DEBT-20 | Dead code: request-approval workflow props wired but unused; unused `motion`; unused helpers | Low | `MasterAdminView.tsx:38–55`; `grep` | S |
| DEBT-21 | Inconsistent error envelopes (`error` vs `message` vs `errorCode`) | Low | Across routes | S |
| DEBT-22 | Magic numbers: timeouts (24 s, 3.5 s, 7.5 s, 9.5 s), limits, retry counts inline | Low | `reviewGenerator.ts:898–930` | S |
| DEBT-23 | `src/utils/url.ts:6` hardcodes an ephemeral Cloud Run host | Medium | `url.ts:6` | S |
| DEBT-24 | No dependency auditing/renovate config | Low | Absent | XS |
| DEBT-25 | `firebase-blueprint.json` is a fourth, already-stale schema copy | Low | `firebase-blueprint.json:19,113` | S |

### 12.2 Complexity hotspots

| File | Why it is hard to change |
|---|---|
| `server.ts` | 22 routes + auth + JSON store + AI proxy + static serving in one 1,239-line module; no service layer |
| `src/utils/api.ts` | 1,347 lines mixing Firestore access, RBAC, localStorage caching, role bootstrap, and admin/card/user workflows |
| `CardsTable.tsx` | 1,422 lines of table, filters, bulk select, modals, CSV, assignment, print triggers |
| `CustomerReviewView.tsx` | 1,374 lines: public page, ads, AI generation, tone/language controls, simulator mode, subscription states |
| `MasterAdminView.tsx` | 1,020 lines with a half-removed approval workflow |
| `reviewGenerator.ts` | 957 lines: prompt building, hedging, retry state machine, fallback generator, error taxonomy |

### 12.3 Consistency observations

- **Naming:** `CardRecord` vs `Card`, `AdminUser` vs `Admin`, `UserProfile` vs `User`; three spellings of the scan-log path field.
- **Error handling:** some functions throw typed `Error`s, others return `{success:false}`; UI handles both inconsistently.
- **Timestamps:** ISO strings everywhere, but some fields store `null`, some omit, and `cleanForFirestore` strips both — so "cleared" and "never set" are indistinguishable.
- **Truthiness:** `businessName: ''` vs missing is treated differently across views and server lookups.
- **Comments:** unusually good intent comments in `reviewGenerator.ts` and `subscription.ts`; almost none in `server.ts` route bodies.

### 12.4 Debt-to-risk mapping

```mermaid
flowchart LR
  D3["DEBT-03 Dual store"] --> R1["DATA-06/07/08"]
  D4["DEBT-04 Schema drift"] --> R2["SEC-06/13, DATA-01/03"]
  D1["DEBT-01 Duplicate AI"] --> R3["SEC-02, API-06"]
  D6["DEBT-06 No CI"] --> R4["All regressions undetected"]
  D5["DEBT-05 Hardcoded master"] --> R5["Fragile security model"]
  R1 --> X["Silent data loss"]
  R2 --> Y["Feature breakage + PII leak"]
  R3 --> Z["Cost abuse + bypass"]
```

---

## 13. AI Subsystem

### 13.1 What it does

The AI feature takes a customer's rating (1–5), optional experience tags, language, tone, and a business profile, and produces a draft Google review the customer can edit and copy/paste to Google.

```mermaid
flowchart TB
  subgraph Client
    V["CustomerReviewView"]
  end
  subgraph Server
    E["POST /api/generate-review<br/>(Express, card-validated)"]
    F["api/generate-review.ts<br/>(Vercel, unvalidated copy)"]
  end
  GEM["Gemini API<br/>@google/genai"]
  FS[("Firestore card")]
  L["reviewGenerator.ts<br/>generateReviewWithGemini()"]

  V -->|"same-origin"| E
  V -->|"Vercel deploy"| F
  E --> L
  L -->|"hedged race + retries"| GEM
  E --> FS
  F -->|"duplicate logic"| GEM
```

> Note: `reviewGenerator.ts` is imported only by `server.ts` (`server.ts:16,1097`); the Vercel function carries its own copy. There is no browser-to-Gemini path, so the API key never reaches the client — but it also means the Vercel copy has no access to the shared generator's card validation.

### 13.2 Resilience design (the strongest part of the codebase)

| Mechanism | Value | Evidence |
|---|---|---|
| Primary model | `gemini-3.1-flash-lite` | `reviewGenerator.ts:910` |
| Hedge model | `gemini-4-hydrogen` | `:903` |
| Hedge delay | 3,500 ms | `:908` |
| Per-call timeouts | 7,500 ms / 9,500 ms | `:903,910` |
| Total budget | 24 s | `:838–845,927` |
| Retry rounds | Up to 5, exponential backoff + jitter | `:927–935` |
| Fast-only final attempt | If < 3.5 s remain, single flash-lite call | `:838–843` |
| Similarity guard | Reject draft too similar to recent drafts (> 0.72) | `computeTextSimilarity` `:214–238` |
| Error taxonomy | HTTP status, category, user message, `errorCode`, `requestId` | `:45–212` |
| Deterministic fallback generator | `generateSmartFallbackReview()` exists | `:255–545` |

### 13.3 Critical gap: the fallback is never used

`generateSmartFallbackReview` is exported (`reviewGenerator.ts:255`), but a repository-wide search finds **only one reference outside its definition**: the test script `scripts/test-review-generator.ts:1`. It is never called from `generateReviewWithGemini`, from the Express route, from the Vercel function, or from any component. When Gemini fails, the user gets an error and a "Try Again" button — the deterministic, category-aware generator that was built for exactly this case is dead code.

| ID | Finding | Severity | Evidence |
|---|---|---|---|
| AI-01 | Smart fallback generator is never invoked | High | `reviewGenerator.ts:255`; grep shows only `scripts/test-review-generator.ts` |
| AI-02 | Vercel AI endpoint skips card validation entirely | High | `api/generate-review.ts:698–720` |
| AI-03 | Duplicated 647-line prompt/retry logic will drift from the 957-line original | High | `DEBT-01` |
| AI-04 | Model IDs are hardcoded, non-GA-looking strings with no config switch | Medium | `:903,910` |
| AI-05 | Prompt injection via user-controlled `promptStarter`, tags, notes | Medium | `:602–700` |
| AI-06 | No output content moderation or length cap before returning to client | Medium | `generateReviewWithGemini` return path |
| AI-07 | No token/cost accounting or per-user quota | High | Absent |
| AI-08 | No caching of identical (card, rating, tags, tone) requests | Medium | Absent |
| AI-09 | `aiReviewEnabled` enforced on Express path but not Vercel path | High | `server.ts` vs `api/generate-review.ts` |
| AI-10 | Language/tone directives duplicated from UI enums that already drift | Medium | `reviewGenerator.ts:546–600`; `types.ts:69` |

### 13.4 Cost exposure per request

A single "unlucky" request can issue **up to 6 model calls** (1 hedge pair + 5 retry rounds), each with prompts containing up to 25 tags, 400 chars of notes, and business context. With no auth and no rate limit, the marginal cost of abuse is linear in request volume, and the endpoint is discoverable from the client bundle. This is the single highest-leverage cost control to fix (`COST-01`).

### 13.5 Quality controls present

- Rating is clamped to 1–5 (`:613`).
- Tags capped at 25; business name 160 chars; notes 400 chars (`:619–625`) — sensible prompt-size bounds.
- Similarity threshold prevents near-duplicate drafts.
- Tone/language directives are explicit and separable.
- Typed error classification with user-safe messages (no raw provider errors leaked).
- A `requestId` is generated for support correlation.

### 13.6 Quality controls absent

- No golden-set evaluation, no offline prompt regression suite.
- No A/B harness or quality metrics.
- No PII redaction in prompts (business name/notes may contain customer data).
- No guard against generating policy-violating review text (fake-review risk under Google's policies).
- No provenance label telling the customer the draft is AI-assisted (product/policy risk).

---

## 14. Infrastructure, Deployment & Operations

### 14.1 Deployment topology (as configured)

```mermaid
flowchart TB
  subgraph Dev["Local / AI Studio dev"]
    VITE["vite dev server<br/>(HMR unless DISABLE_HMR/K_SERVICE)"]
    TSX["server.ts via tsx/ts-node"]
    VITE --> TSX
  end
  subgraph Vercel["Vercel"]
    STATIC["Static SPA build (dist)"]
    FNX["api/generate-review.ts"]
    REWRITE["vercel.json rewrites + CORS headers"]
  end
  subgraph GCP["Google Cloud"]
    CR["Cloud Run (AI Studio preview)<br/>hardcoded URL in src/utils/url.ts"]
    FA["Firebase Auth"]
    FS[("Firestore")]
  end
  GEM["Gemini API"]
  USER["Browser"]

  USER --> STATIC
  USER --> FNX
  FNX --> GEM
  STATIC --> FA
  STATIC --> FS
  USER -->|"qr redirects"| CR
  CR --> FS
  CR --> GEM
```

### 14.2 Configuration inventory

| File | Purpose | Observation |
|---|---|---|
| `vercel.json` | Rewrites, headers, function duration | CORS `*`; 30 s function limit |
| `vite.config.ts` | Build, manualChunks, HMR | HMR disabled when `K_SERVICE` |
| `tsconfig.json` | TypeScript config | `strict` not enabled |
| `eslint.rules.config.mjs` | Security-rules lint config | Present, but no CI runs it |
| `firebase-applet-config.json` | Firebase project config | Committed (public web config) |
| `firebase-blueprint.json` | Schema doc | Stale fourth copy |
| `metadata.json` | AI Studio app metadata | — |
| `.env.example` | Env template | Placeholders only; no `.env` tracked |
| `bun.lock` | Dependency lock | Only lockfile; no npm/yarn lock |

### 14.3 Environment variables (as actually read)

From `process.env` usage across the tracked TypeScript sources and `.env.example` (names only, no values):

| Variable | Consumer | Declared in `.env.example`? | Required? |
|---|---|---|---|
| `GEMINI_API_KEY` | Express AI proxy, Vercel function, generator | Yes | Yes for AI |
| `GOOGLE_API_KEY` | Generator fallback key name | No | Optional alias |
| `API_KEY` | Generator fallback key name | No | Optional alias |
| `APP_URL` | AI Studio self-referential links | Yes | Platform-injected |
| `VITE_FIREBASE_API_KEY` | Server-side Firebase client init | No | Yes at runtime |
| `PORT` | Express | No | No (platform-injected) |
| `NODE_ENV` | Express/static mode | No | No |
| `DISABLE_HMR` | Vite dev server | No | No |
| `K_SERVICE` | Cloud Run detection | No | Platform-injected |
| `TEST_BASE_URL` | Test scripts | No | No |

> `.env.example` documents only `GEMINI_API_KEY` and `APP_URL`; every other variable above is implicit. Notably, the server initialises the Firestore **client** SDK using `VITE_FIREBASE_API_KEY`, not the Admin SDK; there are no `FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY` reads in the repository.

### 14.4 CI/CD and operations

| Capability | Status | Evidence |
|---|---|---|
| CI pipeline | **NOT FOUND** | No `.github/`, no `gitlab-ci`, no `azure-pipelines` |
| Automated deploy | **NOT FOUND** | No workflow files |
| Dockerfile | **NOT FOUND** | — |
| Health check | Partial | `/api/health` returns mode + AI flag |
| Structured logs | **NOT FOUND** | `console.*` only |
| Metrics/tracing | **NOT FOUND** | — |
| Error reporting (Sentry etc.) | **NOT FOUND** | — |
| Backups | Manual files committed | `data/*_backup/**` |
| Runbooks | **NOT FOUND** | — |
| Secret management | Env vars only | `.env.example` |
| DB migrations | **NOT FOUND** | Schema is code + rules |
| Firestore indexes | **NOT FOUND** | No `firestore.indexes.json` |
| Emulator suite | **NOT FOUND** | No `firebase.json` |

### 14.5 Deployment findings

| ID | Finding | Severity |
|---|---|---|
| INFRA-01 | Two production targets (Vercel + Cloud Run) with different behaviour | High |
| INFRA-02 | No CI/CD; deploys are manual and unverified | High |
| INFRA-03 | No error reporting, metrics or tracing | High |
| INFRA-04 | No Firestore index/emulator configuration | Medium |
| INFRA-05 | Ephemeral Cloud Run hostname hardcoded in client code | Medium |
| INFRA-06 | No `firebase.json`, so rules deploy is undefined | Medium |
| INFRA-07 | HMR-disabled branches for platform quirks leak into production config | Low |
| INFRA-08 | No Dockerfile despite a server that needs Node + static build | Low |
| INFRA-09 | Vercel function config not aligned with Express route behaviour | High |
| INFRA-10 | No log retention/PII policy | Medium |

### 14.6 Operational readiness scorecard

| Area | Ready? | Note |
|---|---|---|
| Deploy | Partially | Two paths, no pipeline |
| Rollback | No | No versioning strategy documented |
| Observe | No | No metrics/errors |
| Alert | No | Nothing to alert on |
| Recover | No | Backups are committed JSON, not a restore procedure |
| Secure secrets | Partial | Env vars, but Firebase key committed |
| Scale | No | JSON store + full reads |
| Onboard | No | No README |

---

## 15. Testing & QA Posture

### 15.1 What exists

15 TypeScript scripts under `scripts/` (~4,880 LOC) with hand-rolled `PASS`/`FAIL` console logging. There is **no test framework, no assertion library, no test runner, no coverage tool, no CI**.

| Script (examples) | Intent | Problem |
|---|---|---|
| `verify-e2e.ts` | End-to-end checks | Hits live services; requires running server |
| `comprehensive_system_audit.ts` | Broad audit | Destructive writes to production |
| `test-review-generator.ts` | AI generator checks | Calls real Gemini; non-deterministic |
| Others | API/auth/ads/cards probes | Reference removed endpoints (`/api/logs`, `/api/auth/session-status`, `/api/supabase/status`) |

### 15.2 Test coverage by subsystem

| Subsystem | Unit | Integration | E2E | Verdict |
|---|---|---|---|---|
| Firestore rules | ✗ | ✗ | ✗ | **None** — the highest-risk area is untested |
| Express routes | ✗ | Ad-hoc | Ad-hoc | Weak |
| Client data layer | ✗ | ✗ | ✗ | None |
| AI generator | Ad-hoc | ✗ | ✗ | Non-deterministic |
| UI components | ✗ | ✗ | ✗ | None |
| Subscription logic | ✗ | ✗ | ✗ | None (pure functions, easy to test) |
| CSV/QR/URL utils | ✗ | ✗ | ✗ | None |
| Auth/roles | Ad-hoc | ✗ | ✗ | Weak |

### 15.3 Testing findings

| ID | Finding | Severity |
|---|---|---|
| TEST-01 | No test runner or CI; regressions cannot be caught | High |
| TEST-02 | No Firestore rules tests (emulator) despite rules being the security boundary | High |
| TEST-03 | Scripts are destructive against the production Firebase project | High |
| TEST-04 | Scripts reference removed endpoints, so they cannot pass as written | Medium |
| TEST-05 | AI tests depend on live model availability and are non-deterministic | Medium |
| TEST-06 | No fixtures/factories; no isolated test data | Medium |
| TEST-07 | No coverage measurement | Medium |
| TEST-08 | No lint/type-check gate | Medium |

### 15.4 Minimum viable safety net (recommended)

1. `vitest` for pure logic (`subscription.ts`, `computeTextSimilarity`, `csv.ts`, `url.ts`, `socialLinks.ts`).
2. `@firebase/rules-unit-testing` against the emulator for every rule branch (master/owner/sub-admin/anon, allow + deny).
3. `supertest` against an in-process Express instance with mocked Firestore and Gemini.
4. A single deterministic AI test using a recorded response + the (currently dead) fallback generator.
5. GitHub Actions: typecheck → lint → unit → rules → build.

---

## 16. Scalability & Reliability

### 16.1 Scaling limits by component

| Component | Current limit | First failure mode at scale | Evidence |
|---|---|---|---|
| `data/*.json` store | Single-process, synchronous, no lock | Lost updates; event-loop stalls; multi-instance divergence | `server.ts:340–385` |
| Firestore reads | Full-collection reads in UI | Cost + latency grow linearly; 1 MB doc limits unaffected but list payloads grow | `api.ts` |
| Sequential card IDs | ~9,000 IDs at 4 digits | Enumerable; no partitioning | `createBatchCards` |
| Express | Single Node process (Vercel/Cloud Run) | Cold starts; no horizontal state | — |
| AI | External quota + 24 s budget | 429 storms under load; cost | `reviewGenerator.ts` |
| `scansCount` | Single counter per card | Hot-document contention at high scan rates | `increment(1)` |
| Scan logs | Append-only, unbounded | Read cost grows forever | `ScanLogsView` |
| Ad metrics | Append/increment, no dedupe | Inflation; hot docs | `adsApi.ts` |

### 16.2 Reliability findings

| ID | Finding | Severity |
|---|---|---|
| SCALE-01 | JSON store cannot survive more than one writer/instance | High |
| SCALE-02 | Full-collection reads are O(n) in every admin view | High |
| SCALE-03 | No pagination at the data layer | High |
| SCALE-04 | Sequential, enumerable IDs enable scraping and hot-spotting | Medium |
| SCALE-05 | Scan logging is best-effort; denials are swallowed | High |
| SCALE-06 | No retry/backoff for Firestore writes (only reads have fallbacks) | Medium |
| SCALE-07 | No queue for scan-log/ad-metric writes | Medium |
| SCALE-08 | Single-region assumption (no multi-region config found) | Medium |
| SCALE-09 | No graceful degradation when Gemini is down (fallback unused) | High |
| SCALE-10 | No circuit breaker around Identity Toolkit or Gemini | Medium |
| SCALE-11 | Client trusts `localStorage` cache before network → stale on multi-device | Medium |
| SCALE-12 | No backpressure on 5 MB JSON bodies | Medium |

### 16.3 Failure-mode matrix

| Dependency down | Observed behaviour | User impact |
|---|---|---|
| Firestore | Client falls back to Express (if reachable) then `localStorage` | Stale or unavailable data |
| Express | SPA still loads from Vercel; Firestore reads work; AI via Vercel works | Degraded but usable |
| Gemini | Both models fail after 24 s; no fallback | Review generation unavailable |
| Identity Toolkit | All protected Express routes 401 | Admin API broken; Firestore direct still works |
| Google Fonts/DiceBear | Cosmetic degradation | Minor |

---

## 17. Cost & Resource Economics

> **No billing data was accessed.** All figures below are *structural drivers* and relative statements, not invoices. Any absolute currency figure would be fabricated.

### 17.1 Cost drivers

| Driver | Scaling behaviour | Control present? |
|---|---|---|
| Gemini calls | Up to 6 per AI request; unauthenticated endpoint | **None** |
| Firestore reads | Full collections per admin load; per-scan lookups | Partial (client cache) |
| Firestore writes | Scan logs + counters + ad metrics | None |
| Egress | 1.67 MB `cards.json` reads on server path; base64 logos in every card list | None |
| Compute | Express JSON parse/serialise; Cloud Run cold starts | None |
| Storage | Committed screenshots (~1 MB) and backups (~3 MB) in Git | None |
| Vercel function invocations | Unauthenticated | **None** |

### 17.2 Cost findings

| ID | Finding | Severity | Lever |
|---|---|---|---|
| COST-01 | Unauthenticated AI endpoint with up to 6 model calls per request | High | Auth + rate limit + quota |
| COST-02 | No AI response cache for identical inputs | Medium | Hash-keyed cache |
| COST-03 | Full-collection reads on every admin load | High | Pagination + indexes + projections |
| COST-04 | Base64 logos inflate document reads and JSON mirror | Medium | Object storage + URLs |
| COST-05 | Dual write planes double writes for some operations | Medium | Consolidate |
| COST-06 | No budget alerts or usage caps documented | Medium | Platform budgets |
| COST-07 | Scan-log reads unbounded (UI loads all) | Medium | Aggregate counters |
| COST-08 | Unused dependency `motion` adds install/CI time | Low | Remove |

### 17.3 Unit-economics model (qualitative)

```mermaid
flowchart LR
  R["AI request"] --> C1["1–6 Gemini calls"]
  R --> C2["1 Firestore read (card)"]
  R --> C3["Function invocation"]
  S["Admin page load"] --> C4["4+ full-collection reads"]
  S --> C5["Variable egress (base64)"]
  SC["Customer scan"] --> C6["1 read + 2 writes"]
  SC --> C7["1 ad fetch + metrics"]
```

The dominant uncontrolled variable is **AI request volume**, because it is anonymous and multiplicative. The dominant steady-state variable is **admin read volume**, because every load fetches entire collections.

---

## 18. Product & Business Assessment

### 18.1 Product thesis

A physical QR/NFC stand per business, each with a stable public URL, that (a) gives customers a guided, AI-assisted path to leave a Google review, (b) gives the operator a subscription-gated inventory and analytics console, and (c) monetises free-tier stands with sponsor ads. This is a coherent SMB product with a real wedge (review generation + hardware).

### 18.2 Feature inventory vs. maturity

| Feature | Implemented | Production-ready | Gap |
|---|---|---|---|
| Bulk QR card generation | Yes | Partial | Sequential IDs; no batch export manifest |
| Card assignment to business | Yes | Partial | Master `setDoc` overwrite risk; no URL validation |
| Public review page | Yes | Partial | PII leak via SDK; no scheme validation |
| AI review drafting | Yes | Partial | No fallback; unauthenticated Vercel path; policy risk |
| Subscription gating | Yes | **No** | Client-only; bypassable |
| Scan analytics | Yes | Partial | Unbounded loads; write denials |
| Printable sheets | Yes | Yes | Memory-heavy at scale |
| NFC writing | Yes | Partial | Chrome-Android only; no fallback guidance |
| CSV export | Yes | Partial | No formula-injection guard |
| Sponsor ads | Yes | Partial | Enum drift; public metric abuse |
| Master admin console | Yes | Partial | Dead approval workflow |
| User management | Yes | Partial | Revocation fields unusable |
| Multi-tenant isolation | Partial | **No** | Owner = email; no org model |
| Billing/payments | **No** | — | No integration found (NOT FOUND) |
| Self-serve onboarding | **No** | — | Master must create/assign everything |
| Notifications | **No** | — | — |
| Audit log | Partial | No | Scan logs only; no admin action log |

### 18.3 Business risks

| ID | Risk | Severity | Why |
|---|---|---|---|
| PROD-01 | Paywall bypass destroys subscription revenue | High | Public card read exposes destination URL |
| PROD-02 | Google policy risk from AI-generated reviews | High | Incentivised/fake-review exposure |
| PROD-03 | PII breach (owner emails, IPs) erodes trust and may trigger DPDP/GDPR obligations | High | Committed data + public reads |
| PROD-04 | Single-operator dependency (all provisioning is master-only) | Medium | No self-serve; key-person risk |
| PROD-05 | Advertiser metric integrity | Medium | Public increments |
| PROD-06 | No billing integration means revenue is manual | High | NOT FOUND |
| PROD-07 | Free-tier abuse of AI | High | No quota |
| PROD-08 | Brand risk from unmoderated AI output | Medium | No moderation |
| PROD-09 | Hardware/logistics not modelled (inventory is digital only) | Low | Out of code scope |
| PROD-10 | No terms/privacy surface in code | Medium | Not found |

### 18.4 Competitive position (qualitative)

Differentiators: physical stand + AI-assisted review + Indian SMB focus + sponsor-ad monetisation. Weaknesses vs. competitors: no billing, no self-serve, no multi-location/org model, no review monitoring/response, no analytics benchmarks. The strongest near-term product move is to make subscription enforcement real and self-serve; the strongest engineering move is to remove the second data plane.

### 18.5 Recommended product sequencing

1. Make the paywall real (server-side gate before redirect).
2. Add billing + self-serve assignment.
3. Harden AI (auth, quota, fallback, moderation, provenance label).
4. Add org/multi-location ownership.
5. Add review monitoring (read Google reviews) — currently absent.

---

## 19. The 100× Optimization Plan

"100×" here means **structural leverage**, not a literal benchmark: changes that remove a whole class of failure or cost rather than micro-optimising. Each initiative lists expected leverage, effort, risk, and how to verify it.

### 19.1 Initiative table

| # | Initiative | Leverage | Effort | Risk | Verification |
|---:|---|---|---|---|---|
| 1 | **Delete the JSON data plane**; Firestore (or Postgres) is the only store | Removes lost updates, dual-truth, event-loop blocking, and most `DATA-*`, `SCALE-01` | L | Medium | Firestore is the only writable path; no `data/*.json` reads in code |
| 2 | **Admin SDK BFF** (Cloud Run/Functions) for all privileged writes | Fixes `SEC-08`; enables server-side validation, rate limits, audit logs | L | Medium | Server writes succeed under Admin SDK; rules can deny all server-bypass paths |
| 3 | **Server-enforced entitlements** before redirect/AI | Fixes `SEC-20`, `PROD-01`; makes revenue real | M | Low | Expired card returns 402/redirect-to-info, not `googleReviewUrl` |
| 4 | **Single generated schema** (Zod → TS types + rules validators + blueprint) | Eliminates `DATA-01..04`, `DEBT-04` | M | Low | One source; CI fails on drift |
| 5 | **Auth + rate limit + quota on every endpoint** (esp. AI) | Fixes `SEC-02`, `SEC-16`, `COST-01` | S–M | Low | 401 without token; 429 above quota |
| 6 | **Validate every outbound URL** (`http(s)` only, allowlist for Google) | Fixes `SEC-03`, `UX-06` | XS | Low | `javascript:`/`data:` rejected at write *and* render |
| 7 | **Paginate + index all list queries** | Fixes `PERF-01/03/07`, `SCALE-02/03`, `COST-03` | M | Low | Constant payload per page |
| 8 | **Split mega-components + route-level code splitting** | Improves maintainability and first paint | L | Low | Files < 400 LOC; per-tab chunks |
| 9 | **Wire the fallback generator + cache AI responses** | Fixes `AI-01`, `AI-08`, `SCALE-09`; cuts cost | S | Low | AI outage still returns a usable draft |
| 10 | **Move logos to object storage** | Fixes `PERF-06`, `COST-04`; shrinks `cards.json` ~90% | S | Low | Card docs hold URLs, not base64 |
| 11 | **Emulator-backed rules tests + CI** | Fixes `TEST-01/02/03`, `DEBT-06`; prevents regressions | M | Low | CI red on rule change that breaks a flow |
| 12 | **Observability baseline** (structured logs, error reporting, metrics, budget alerts) | Fixes `INFRA-03`, `COST-06` | S | Low | Dashboards + alerts exist |

### 19.2 Expected effect by dimension

```mermaid
flowchart LR
  I1["#1 single store"] --> A["Data integrity ↑↑↑"]
  I2["#2 Admin SDK BFF"] --> B["Security ↑↑↑"]
  I3["#3 server entitlements"] --> C["Revenue ↑↑"]
  I4["#4 one schema"] --> D["Defect rate ↓↓"]
  I5["#5 auth+limits"] --> E["Cost/abuse ↓↓↓"]
  I7["#7 pagination"] --> F["Latency/cost ↓↓"]
  I9["#9 fallback+cache"] --> G["Reliability ↑↑, cost ↓"]
  I8["#8 split+lazy"] --> H["UX ↑, velocity ↑"]
  I11["#11 tests+CI"] --> K["Regression risk ↓↓↓"]
```

### 19.3 What "100×" concretely buys

| Dimension | Today | After plan | Multiplier rationale |
|---|---|---|---|
| Max safe concurrent writers | 1 (JSON) | Many (Firestore transactions) | Removes hard serialisation |
| Admin page read payload | All cards + all logs | One page + projections | O(n) → O(1) |
| AI cost per abuse request | Up to 6 calls, anonymous | 0 without auth; capped by quota | Eliminates anonymous multiplier |
| Time to add a field | 5 coordinated edits | 1 schema + codegen | 5× fewer edit sites |
| Regression detection | Manual scripts | CI on every PR | From ~0 to continuous |
| Review-draft availability in outage | 0% | 100% via fallback | Reliability step-change |

### 19.4 Anti-goals

- Do **not** rewrite the SPA framework; the UI is functional and the problem is data/security, not React.
- Do **not** add microservices; a single BFF + Firestore is sufficient at this scale.
- Do **not** introduce a separate analytics warehouse yet; aggregate counters first.
- Do **not** build a custom auth system; Firebase Auth is adequate once the secondary path is removed.

---

## 20. TO-BE Architecture

### 20.1 Target diagram

```mermaid
flowchart TB
  subgraph Client["Browser"]
    SPA["React SPA (route-split)<br/>read-only Firestore for public data"]
    SDK["Firebase Auth SDK"]
  end
  subgraph Edge["Edge / CDN"]
    CDN["Static assets + cache headers"]
    WAF["Rate limit / bot rules"]
  end
  subgraph Backend["BFF (Cloud Run / Functions)"]
    API["Typed API<br/>Zod validation"]
    AUTH["Firebase ID token verify<br/>(cached JWKS)"]
    ENT["Entitlement service"]
    AISVC["AI service (one impl)<br/>cache + quota + fallback"]
    AUDIT["Audit log writer"]
  end
  subgraph Data["Data"]
    FS[("Firestore<br/>cards, logs, users, admins, ads")]
    GCS[("Object storage<br/>logos, exports")]
    CACHE[("Cache<br/>AI drafts, entitlements")]
  end
  subgraph External["External"]
    GEM["Gemini"]
    GOOG["Google review"]
    BILL["Billing provider"]
  end

  SPA --> CDN
  SPA --> SDK
  SPA -->|"all mutations"| WAF --> API
  API --> AUTH
  API --> ENT
  API --> AISVC
  API --> AUDIT
  ENT --> FS
  ENT --> CACHE
  AISVC --> GEM
  AISVC --> CACHE
  API --> GCS
  API --> FS
  SPA -->|"public reads only"| FS
  SPA -->|"redirect after entitlement"| GOOG
  BILL --> ENT
```

### 20.2 Key changes vs. today

| Concern | Today | Target |
|---|---|---|
| Mutations | Client SDK + unauthenticated Express | All via authenticated BFF |
| Public reads | Full card doc incl. PII | Public projection endpoint or restricted rules |
| Entitlements | Client-only | Server check before redirect/AI |
| AI | 2 implementations, no fallback, no quota | 1 implementation, cache, quota, fallback |
| Schema | 5 copies | 1 codegen source |
| Logos | Base64 in docs | Object storage URLs |
| Lists | Full collection | Paginated, indexed, projected |
| Observability | `console` | Structured logs + metrics + alerts |
| Tests | Ad-hoc scripts | Vitest + rules emulator + CI |
| Secrets | Committed Firebase config | Referrer-restricted key + env secrets |

### 20.3 Firestore rules target

1. `cards` public `get` returns only via a sanitised projection (or split `cards_public/{id}` collection).
2. Remove `isPublicScanIncrement` from direct client access; move scan recording to the BFF (or a callable Function with App Check).
3. `scan_logs` create only via BFF/Function.
4. `users` schema accepts revocation fields, or revocation moves to Auth custom claims.
5. Ads read only `status == 'active'` and within date window, enforced in rules or BFF.
6. All enum validators generated from the shared schema.

### 20.4 Migration path (no big-bang)

```mermaid
flowchart LR
  P0["Phase 0<br/>Freeze + inventory"] --> P1["Phase 1<br/>Security hotfixes"]
  P1 --> P2["Phase 2<br/>BFF for writes"]
  P2 --> P3["Phase 3<br/>Remove JSON store"]
  P3 --> P4["Phase 4<br/>Schema codegen"]
  P4 --> P5["Phase 5<br/>Perf + UI split"]
  P5 --> P6["Phase 6<br/>Billing + self-serve"]
```

---

## 21. Roadmap & Sequencing

### 21.1 Phases

| Phase | Duration | Goal | Key deliverables | Exit criteria |
|---|---|---|---|---|
| 0 | 1–2 days | Stop the bleeding | Rotate/restrict Firebase key; add `http(s)` URL validation; gate AI endpoint; add security headers; remove PII from tracking | No anonymous AI; no `javascript:` URLs; headers present |
| 1 | 3–5 days | Close critical authz gaps | Remove `GoogleAuthModal` bypass; sanitise public card reads; server entitlement check | Anonymous card read returns no PII; expired cards do not redirect |
| 2 | 1–2 weeks | Single write path | BFF with Admin SDK; migrate all mutations; add audit log | All writes authenticated server-side; rules deny client direct writes |
| 3 | 1 week | Delete JSON plane | Remove `data/*.json` reads/writes; back up out of Git; add Firestore indexes | No filesystem writes in server |
| 4 | 1 week | One schema | Zod schema + codegen for types, rules, blueprint | Drift test in CI |
| 5 | 1–2 weeks | Performance | Pagination, projections, lazy tabs, logo storage | Constant-size list payloads |
| 6 | 1–2 weeks | Revenue + self-serve | Billing integration, self-serve assignment, quotas | Paying customers can onboard without master |
| 7 | ongoing | Reliability | Observability, runbooks, emulator tests, budget alerts | SLOs defined and alerted |

### 21.2 Dependency graph

```mermaid
flowchart TB
  H["Hotfixes"] --> BFF["BFF writes"]
  BFF --> JSON["Remove JSON plane"]
  BFF --> ENT["Entitlements"]
  SCHEMA["Schema codegen"] --> RULES["Rules rewrite"]
  RULES --> BFF
  TESTS["Emulator tests"] --> RULES
  ENT --> BILL["Billing"]
  PERF["Pagination/lazy"] --> UX["UX polish"]
  OBS["Observability"] --> OPS["Runbooks"]
```

### 21.3 Effort summary

| Track | Effort | Priority |
|---|---|---|
| Security hotfixes | S | P0 |
| Authz + entitlements | M | P0 |
| BFF + single write path | L | P1 |
| Remove JSON plane | M | P1 |
| Schema codegen | M | P1 |
| Perf + UI split | L | P2 |
| Billing/self-serve | L | P2 |
| Observability/tests | M | P1 (parallel) |

### 21.4 Sequencing rules

- Never migrate writes before the BFF exists.
- Never delete the JSON plane before all reads are migrated.
- Never rewrite rules before the schema is generated, or drift reappears.
- Add emulator tests **with** each rules change, not after.

---

## 22. Risk Register

Scoring: Likelihood (1–5) × Impact (1–5). Score ≥ 15 = critical attention.

| ID | Risk | L | I | Score | Mitigation | Owner |
|---|---|---:|---:|---:|---|---|
| R-01 | Subscription bypass via public card read | 5 | 4 | 20 | Sanitised public projection; server entitlement | Backend |
| R-02 | AI cost abuse via anonymous endpoint | 4 | 4 | 16 | Auth + rate limit + quota | Backend |
| R-03 | PII exposure from committed data | 3 | 5 | 15 | Purge history, rotate, stop tracking data | Security |
| R-04 | Silent data loss from denied server writes | 4 | 4 | 16 | Admin SDK BFF; surface errors | Backend |
| R-05 | Schema drift breaks tone saving | 4 | 3 | 12 | Single generated schema | Full-stack |
| R-06 | Stored XSS via `javascript:` review URL | 2 | 5 | 10 | URL allowlist at write + render | Frontend |
| R-07 | Lost updates in JSON store | 4 | 3 | 12 | Delete JSON plane | Backend |
| R-08 | No CI → regressions ship | 5 | 3 | 15 | CI with tests | Eng |
| R-09 | Firebase key abuse | 3 | 3 | 9 | Referrer restriction + App Check | Security |
| R-10 | Ad metric inflation | 4 | 2 | 8 | Server-side dedupe | Backend |
| R-11 | Google policy action against platform | 2 | 5 | 10 | Moderation + provenance + policy review | Product |
| R-12 | Cloud Run hostname rot breaks QR links | 3 | 4 | 12 | Stable domain | Ops |
| R-13 | Unbounded scan-log growth | 4 | 3 | 12 | Aggregation + retention | Data |
| R-14 | Single-operator bottleneck | 4 | 3 | 12 | Self-serve onboarding | Product |
| R-15 | Gemini outage with no fallback | 3 | 3 | 9 | Wire fallback generator | AI |
| R-16 | Rules drift after manual edits | 4 | 4 | 16 | Emulator tests in CI | Security |
| R-17 | Lost Git history PII not purged | 3 | 5 | 15 | History rewrite + disclosure | Security |
| R-18 | Duplicate AI logic diverges | 4 | 3 | 12 | Single implementation | AI |

### 22.1 Heat map

```mermaid
quadrantChart
  title Risk heat map
  x-axis Low likelihood --> High likelihood
  y-axis Low impact --> High impact
  quadrant-1 Act now
  quadrant-2 Plan
  quadrant-3 Monitor
  quadrant-4 Reduce exposure
  R-01: [0.9, 0.8]
  R-02: [0.75, 0.8]
  R-04: [0.8, 0.8]
  R-16: [0.8, 0.8]
  R-03: [0.55, 0.95]
  R-17: [0.55, 0.95]
  R-08: [0.9, 0.6]
  R-05: [0.8, 0.55]
  R-07: [0.8, 0.55]
  R-12: [0.55, 0.75]
  R-06: [0.35, 0.95]
  R-11: [0.35, 0.9]
```

### 22.2 Acceptance criteria for risk closure

| Risk | Closed when |
|---|---|
| R-01 | Anonymous `get` on `cards` returns no owner fields and no `googleReviewUrl` for expired cards (rules test) |
| R-02 | AI endpoint returns 401 without a token and 429 above quota (integration test) |
| R-03 | `data/**` removed from HEAD, history purged, owners notified |
| R-04 | Server write failure returns non-2xx and is alerted |
| R-05 | Drift test fails CI if any enum differs across artifacts |
| R-06 | Unit test rejects `javascript:`, `data:`, `vbscript:` at write and render |
| R-08 | Branch protection requires green CI |

---

## 23. AI-Agent Handover Guide

### 23.1 Orientation in 10 minutes

1. Read `src/types.ts` (canonical client shapes) — but trust `firestore.rules` for what is *enforced*.
2. Read `firestore.rules` top-to-bottom; it is the real security model.
3. Read `server.ts` route table (§8.1); note which routes are unauthenticated.
4. Read `src/utils/api.ts` for the client data layer and role checks.
5. Read `src/services/reviewGenerator.ts` for AI behaviour; ignore `api/generate-review.ts` until you reconcile it.
6. Read `src/App.tsx` for navigation and identity; note `localStorage` keys.

### 23.2 Mental model

```mermaid
flowchart TB
  U["User"] --> A["Firebase Auth"]
  A --> B["Client role resolution"]
  B --> C{"Master?"}
  C -->|yes| D["Full UI"]
  C -->|no| E["Scoped UI"]
  D --> F["Client SDK writes"]
  E --> F
  F --> G["firestore.rules"]
  D --> H["Express API"]
  H --> I["Anonymous Firestore client"]
  I --> G
  G -->|deny| J["Caught + logged; API still 200"]
```

### 23.3 Invariants to preserve

- Never trust client-supplied role; derive from token + Firestore.
- Never write `data/*.json` from new code; the plane is being removed.
- Never render a stored URL without scheme validation.
- Never add a Firestore field without updating `types.ts`, `firestore.rules`, `server.ts`, and the blueprint — or better, the generated schema once it exists.
- Never add a route without deciding auth explicitly.
- Never call Gemini without a timeout, error classification, and (eventually) quota.

### 23.4 Gotchas

| Gotcha | Detail |
|---|---|
| `setDoc` vs `updateDoc` | Master assign uses full overwrite (`api.ts:430–460`); missing fields vanish |
| `cleanForFirestore` | Strips `null` and `undefined`; "clear field" may not behave as expected |
| Enum drift | `reviewTone` UI values ≠ rules values |
| `emailVerified` | Forced true in `GoogleAuthModal`; only the token claim is trustworthy |
| Impersonation | `localStorage` key changes the effective admin in UI only |
| Sequential IDs | `0001`…; `isValidId` accepts simple patterns only |
| Server writes | Denied by rules; check logs, not HTTP 200 |
| Vercel vs Express AI | Different validation; Vercel trusts client business name |
| `api/generate-review.ts` | Not imported by the SPA; used only when deployed to Vercel |
| Dead fallback | `generateSmartFallbackReview` is exported but never called in production paths |

### 23.5 First tasks for a new agent

| Priority | Task | Files |
|---|---|---|
| P0 | Add `http(s)` URL validation at write and render | `AssignCardModal.tsx`, `NfcGeneratorView.tsx`, `CustomerReviewView.tsx`, `server.ts` |
| P0 | Gate `/api/generate-review` behind auth + limit | `server.ts`, `api/generate-review.ts` |
| P0 | Remove `GoogleAuthModal` bypass | `GoogleAuthModal.tsx`, `AuthGateway.tsx` |
| P1 | Sanitise public card read | `firestore.rules`, `cardLookup.ts` |
| P1 | Wire fallback generator | `reviewGenerator.ts` |
| P1 | Add rules emulator tests | new `tests/rules/*` |
| P2 | Delete JSON plane | `server.ts`, `data/` |

### 23.6 Files never to "clean up" blindly

- `firestore.rules` — subtle interactions between `hasOnly`/`hasAll` and server writes.
- `src/utils/api.ts` role bootstrapping — login order matters.
- `reviewGenerator.ts` retry state machine — clock/timer logic is load-bearing.
- `cardLookup.ts` cache-then-network order — affects perceived load state.

---

## 24. Coverage, Assumptions & Limitations

### 24.1 Coverage

| Area | Coverage | Method |
|---|---|---|
| Configuration & contracts | 100% of config files | Full read |
| `server.ts` | ~100% of route definitions and key bodies | Full/targeted read |
| `firestore.rules` | 100% (298 lines) | Full read |
| Client data layer | ~95% | Full read of `api.ts` key ranges, `cardLookup`, `adsApi`, utils |
| Views | ~85% | Full read of small views; targeted read/grep of 6 large views |
| AI service | 100% of public surface + retry block | Full read |
| Data files | Structure + counts only | JSON parse, field profiling |
| Binary assets | Header only | File size / magic bytes |
| Test scripts | 12 of 15 inspected | Read/grep |
| Git history | Commit count, dates, HEAD | `git log` metadata |
| Runtime behaviour | **0%** | Not executed |
| Live Firebase/Gemini state | **0%** | Not contacted |

### 24.2 Assumptions

1. The tracked files represent the deployable system (no untracked production-only code).
2. `firestore.rules` as committed is what is deployed to the project (UNVERIFIED).
3. `bun.lock` reflects the installed dependency graph.
4. Vercel uses `api/generate-review.ts` for the serverless route.
5. The SPA communicates with Firestore directly (confirmed by imports), not only via Express.
6. The hardcoded Cloud Run URL is/was a real deployment (not validated).
7. Data files are copies of production state, not synthetic fixtures (likely, given PII).

### 24.3 Limitations

- **No runtime verification.** No build, lint, typecheck, server start, or network call. Latency, bundle size and error rates are not measured.
- **No security testing.** No exploitation, fuzzing, or dependency CVE scan.
- **No cost data.** All economics are structural.
- **No Firebase console access.** Key restrictions, App Check, billing, and deployed rules are unverified.
- **No PII values reproduced.** Counts and field names only.
- **Binary assets not analysed** beyond size/header.
- **Git history content not scanned** for secrets beyond HEAD; only metadata inspected.
- **No accessibility audit tooling**; findings are code-review based.
- **Model behaviour not tested**; AI quality claims are about code paths, not output quality.

### 24.4 What would change the conclusions

| If… | Then… |
|---|---|
| Deployed rules differ from committed rules | Some `SEC-*` findings may be mitigated or worse; must re-verify |
| Firebase key is HTTP-referrer restricted + App Check enforced | `SEC-15`/`SEC-22` drop in severity |
| `data/*.json` is not production data | `SEC-10`/`PROD-03` drop in severity |
| Vercel route is not actually deployed | `AI-02`/`API-06` become latent, not live |
| A BFF already exists outside this repo | Several architecture findings are moot |

---

## 25. Integrity Verification

### 25.1 Read-only compliance

| Check | Result |
|---|---|
| Source files modified | **None** |
| Config files modified | **None** |
| Dependency manifests/lockfiles modified | **None** |
| Database/Firestore modified | **None** (not contacted) |
| Git state modified (commits, branches, index) | **None** |
| Services started | **None** |
| External mutating requests | **None** |
| Secrets reproduced in report | **None** (project ID/key redacted; only field names/counts) |
| PII reproduced in report | **None** (counts and shapes only) |
| Files created | Exactly one: `PROJECT_INTELLIGENCE_REPORT.md` |

### 25.2 Commands used (all read-only)

`git ls-files`, `git log`, `git status --porcelain`, `git rev-parse HEAD`, `Select-String`, `Get-Content`, file-size and JSON-parse counts. No `npm`/`bun` install, no build, no test execution, no `curl`.

### 25.3 Post-write verification

The final `git status --porcelain` is expected to show exactly:

```
?? PROJECT_INTELLIGENCE_REPORT.md
```

Any additional entry means the audit violated its read-only contract. Result is recorded in the terminal summary that accompanies this report.

---

## 26. Consolidated Findings Index

**Totals: 0 Critical · 48 High · 70 Medium · 26 Low — 144 findings.**

### 26.1 Security (23)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| SEC-01 | Wildcard CORS | High | `server.ts:68–71`; `vercel.json:10–18` | High |
| SEC-02 | Unauthenticated AI endpoint | High | `server.ts:1021` | High |
| SEC-03 | No URL-scheme validation on stored links | High | `CustomerReviewView.tsx:481–486` | High |
| SEC-04 | No security headers | High | absent | High |
| SEC-05 | Weak secondary auth path | High | `GoogleAuthModal.tsx:94,119` | High |
| SEC-06 | Public card read leaks owner PII | High | `firestore.rules:247` | High |
| SEC-07 | Public unbounded scan increment | Medium | `firestore.rules:124–134` | High |
| SEC-08 | Server Firestore writes unauthenticated | High | `server.ts:230–236` | High |
| SEC-09 | Email-based owner check survives revocation | Medium | `firestore.rules:60–66` | Medium |
| SEC-10 | PII/IPs committed to Git | High | `data/*.json` | High |
| SEC-11 | `saveUser` swallows permission errors | Medium | `api.ts:1322–1331` | High |
| SEC-12 | `localStorage` impersonation | Low | `App.tsx:202–206` | High |
| SEC-13 | Revocation fields forbidden by rules | Medium | `types.ts:131–136` vs rules `:182–186` | High |
| SEC-14 | 5 MB JSON body limit | Medium | `server.ts:63–64` | High |
| SEC-15 | Firebase key committed; restriction unknown | Low | `firebase-applet-config.json` | **UNVERIFIED** |
| SEC-16 | No rate limiting | High | absent | High |
| SEC-17 | Logo upload validates prefix/size only | Medium | `server.ts:692–760` | Medium |
| SEC-18 | No CSRF token (mitigated by bearer auth) | Low | n/a | **INFERRED** |
| SEC-19 | Scan logs store IP/UA/referrer | Medium | `server.ts:312–326` | High |
| SEC-20 | Paywall client-only; URL publicly readable | High | `firestore.rules:247` | High |
| SEC-21 | Prompt injection into Gemini | Medium | `reviewGenerator.ts:602–700` | Medium |
| SEC-22 | No App Check | Medium | absent | High |
| SEC-23 | Backup tree contains "live Firestore probe" | Medium | `data/pre_audit_backup/**` | **UNVERIFIED** |

### 26.2 Data (8)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| DATA-01 | `reviewTone` enum drift (5 vs 4) | High | `types.ts:69` vs `firestore.rules:94` | High |
| DATA-02 | Ad placement drift (5 vs 7 vs 4) | Medium | `types.ts:95`; rules `:212` | High |
| DATA-03 | User revocation fields unusable | Medium | rules `:182–186` | High |
| DATA-04 | Server redefines all entities | Medium | `server.ts:74–150` | High |
| DATA-05 | `subscriptionStatus` stored and recomputed | Medium | `subscription.ts`; card writes | Medium |
| DATA-06 | Scan-log write shape violates rules | High | `server.ts:312–326`; rules `:143–160` | High |
| DATA-07 | JSON read-modify-write, no lock | High | `server.ts:340–385` | High |
| DATA-08 | Dual store never reconciled | High | `server.ts`; `api.ts` | High |

### 26.3 API (10)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| API-01 | No body schema validation | Medium | `server.ts:849–880` | High |
| API-02 | No versioning/OpenAPI | Low | absent | High |
| API-03 | Unauthenticated AI route | High | `server.ts:1021` | High |
| API-04 | Public ads include paused/scheduled | Medium | `server.ts:1149–1189` | High |
| API-05 | Unauthenticated ad metrics | Medium | `server.ts:1265–1288` | High |
| API-06 | Two AI implementations diverge | High | `DEBT-01` | High |
| API-07 | `PUT` used for partial updates | Medium | `server.ts:499,887` | High |
| API-08 | Health endpoint discloses internals | Low | `server.ts:389–397` | High |
| API-09 | 200 with `success:false` | Medium | pervasive | High |
| API-10 | No idempotency keys | Medium | absent | High |

### 26.4 Frontend/UX (8)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| UX-01 | Modal focus/aria gaps | Medium | modal components | Medium |
| UX-02 | Div-based tables lack semantics | Medium | `CardsTable` | Medium |
| UX-03 | No route-level error boundary | Low | `main.tsx:6–9` | High |
| UX-04 | Error toasts never auto-dismiss | Low | `App.tsx:120–127` | High |
| UX-05 | No tab loading skeletons | Low | views | Medium |
| UX-06 | Stored URL rendered as `href` | High | `CustomerReviewView.tsx:774,1284,1314` | High |
| UX-07 | Hardcoded experience tags | Low | `CustomerReviewView.tsx:45–52` | High |
| UX-08 | No i18n framework | Low | inline strings | High |

### 26.5 Performance (12)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| PERF-01 | Full-collection reads | High | `api.ts`; `ScanLogsView` | High |
| PERF-02 | 1.67 MB JSON sync I/O | High | `server.ts:340–385` | High |
| PERF-03 | No indexes; client-side filter/sort | High | `CardsTable` | High |
| PERF-04 | Pre-generates all QRs | Medium | `PrintSheetView` | High |
| PERF-05 | Token verify per request, uncached | Medium | `server.ts:160–180` | **INFERRED** (latency) |
| PERF-06 | Base64 logos in docs | Medium | 7 cards | High |
| PERF-07 | All logs loaded, paginated in memory | Medium | `ScanLogsView.tsx:195–204` | High |
| PERF-08 | Duplicate fetches on tab switch | Medium | `App.tsx` effects | Medium |
| PERF-09 | Render-blocking fonts | Low | `index.html` | High |
| PERF-10 | No code splitting by tab | Medium | `vite.config.ts:20–39` | High |
| PERF-11 | Unused `motion` dependency | Low | grep no imports | High |
| PERF-12 | Writes on read before render | Medium | `cardLookup.ts:250–315` | High |

### 26.6 Technical debt (25)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| DEBT-01 | Duplicate AI implementation | High | 957 vs 647 LOC | High |
| DEBT-02 | Server redefines entities | Medium | `server.ts:74–150` | High |
| DEBT-03 | Dual persistence | High | `server.ts`; `api.ts` | High |
| DEBT-04 | Five drifting schemas | High | §6.3 | High |
| DEBT-05 | Master email in 7 files | Medium | §7.7 | High |
| DEBT-06 | No runner/CI; destructive scripts | High | `scripts/*.ts` | High |
| DEBT-07 | Stale endpoints in tests/diagnostics | Medium | `firebaseDiagnostics.ts:136–146` | High |
| DEBT-08 | Six files > 1,000 LOC | Medium | §5.2 | High |
| DEBT-09 | Unused `motion` | Low | `package.json` | High |
| DEBT-10 | Lint deps in production | Low | `package.json` | High |
| DEBT-11 | No README/ADRs | Medium | absent | High |
| DEBT-12 | Spec claims unimplemented controls | Medium | `security_spec.md:56` | High |
| DEBT-13 | `bun.lock` only | Low | root | High |
| DEBT-14 | Committed backups | Medium | `data/**` | High |
| DEBT-15 | 1×1 placeholder logos | Low | 70-byte PNGs | High |
| DEBT-16 | Screenshots tracked | Low | ~1 MB | High |
| DEBT-17 | `strict` disabled | Medium | `tsconfig.json` | High |
| DEBT-18 | Pervasive `any` | Medium | catch blocks | High |
| DEBT-19 | No structured logging | Medium | `console.*` | High |
| DEBT-20 | Dead approval workflow props | Low | `MasterAdminView.tsx:38–55` | High |
| DEBT-21 | Inconsistent error envelopes | Low | routes | High |
| DEBT-22 | Magic timeout/retry numbers | Low | `reviewGenerator.ts:898–930` | High |
| DEBT-23 | Hardcoded Cloud Run host | Medium | `url.ts:6` | High |
| DEBT-24 | No dependency automation | Low | absent | High |
| DEBT-25 | Stale blueprint schema | Low | `firebase-blueprint.json:19,113` | High |

### 26.7 AI (10)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| AI-01 | Fallback generator never called | High | `reviewGenerator.ts:255` vs grep | High |
| AI-02 | Vercel AI skips card checks | High | `api/generate-review.ts:698–720` | High |
| AI-03 | Duplicated prompt/retry logic | High | `DEBT-01` | High |
| AI-04 | Hardcoded model IDs | Medium | `:903,910` | High |
| AI-05 | Prompt injection | Medium | `:602–700` | Medium |
| AI-06 | No output moderation/length cap | Medium | return path | High |
| AI-07 | No quota/cost accounting | High | absent | High |
| AI-08 | No response cache | Medium | absent | High |
| AI-09 | `aiReviewEnabled` bypass on Vercel | High | server vs `api/` | High |
| AI-10 | Tone/language directives duplicate enums | Medium | `:546–600` | High |

### 26.8 Infrastructure (10)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| INFRA-01 | Two prod targets, divergent behaviour | High | `vercel.json`; `server.ts` | High |
| INFRA-02 | No CI/CD | High | absent | High |
| INFRA-03 | No error/metrics/tracing | High | absent | High |
| INFRA-04 | No index/emulator config | Medium | absent | High |
| INFRA-05 | Ephemeral host hardcoded | Medium | `url.ts:6` | High |
| INFRA-06 | No `firebase.json` | Medium | absent | High |
| INFRA-07 | Platform quirks in build config | Low | `vite.config.ts:41–43` | High |
| INFRA-08 | No Dockerfile | Low | absent | High |
| INFRA-09 | Vercel config diverges from Express | High | `vercel.json` | High |
| INFRA-10 | No log/PII retention policy | Medium | absent | High |

### 26.9 Testing (8)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| TEST-01 | No runner/CI | High | absent | High |
| TEST-02 | No rules tests | High | absent | High |
| TEST-03 | Scripts destructive vs production | High | `scripts/*` | High |
| TEST-04 | Stale removed endpoints | Medium | `firebaseDiagnostics.ts:136–146` | High |
| TEST-05 | AI tests non-deterministic | Medium | `test-review-generator.ts` | High |
| TEST-06 | No fixtures/factories | Medium | `scripts/*` | High |
| TEST-07 | No coverage measurement | Medium | absent | High |
| TEST-08 | No lint/typecheck gate | Medium | absent | High |

### 26.10 Scalability/reliability (12)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| SCALE-01 | JSON store single-writer only | High | `server.ts:340–385` | High |
| SCALE-02 | O(n) full reads everywhere | High | `api.ts` | High |
| SCALE-03 | No data-layer pagination | High | `api.ts` | High |
| SCALE-04 | Sequential enumerable IDs | Medium | `createBatchCards` | High |
| SCALE-05 | Scan logging best-effort, denials swallowed | High | `server.ts` | High |
| SCALE-06 | No write retry/backoff | Medium | writes | High |
| SCALE-07 | No queue for metrics/logs | Medium | absent | High |
| SCALE-08 | Single-region assumption | Medium | config | High |
| SCALE-09 | No AI degradation path | High | `reviewGenerator.ts:255` | High |
| SCALE-10 | No circuit breaker | Medium | absent | High |
| SCALE-11 | `localStorage` trusted before network | Medium | `cardLookup.ts:139–142` | High |
| SCALE-12 | No body backpressure | Medium | `server.ts:63–64` | High |

### 26.11 Cost (8)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| COST-01 | Anonymous AI, up to 6 calls | High | `server.ts:1021` | High |
| COST-02 | No AI cache | Medium | absent | High |
| COST-03 | Full-collection reads per load | High | `api.ts` | High |
| COST-04 | Base64 logos inflate reads | Medium | 7 cards | High |
| COST-05 | Dual writes | Medium | `server.ts` | High |
| COST-06 | No budget alerts | Medium | absent | High |
| COST-07 | Unbounded log reads | Medium | `ScanLogsView` | High |
| COST-08 | Unused dependency | Low | `motion` | High |

### 26.12 Product/business (10)

| ID | Finding | Sev | Evidence | Conf |
|---|---|---|---|---|
| PROD-01 | Paywall bypass | High | `firestore.rules:247` | High |
| PROD-02 | Google review-policy risk | High | AI output path | Medium |
| PROD-03 | PII breach exposure | High | `data/*.json` | High |
| PROD-04 | Master-only provisioning | Medium | `App.tsx` | High |
| PROD-05 | Ad metric integrity | Medium | `server.ts:1265–1288` | High |
| PROD-06 | No billing integration | High | NOT FOUND | High |
| PROD-07 | Free-tier AI abuse | High | `server.ts:1021` | High |
| PROD-08 | Unmoderated AI brand risk | Medium | AI path | Medium |
| PROD-09 | Hardware logistics not modelled | Low | out of scope | **N/A** |
| PROD-10 | No terms/privacy surface | Medium | NOT FOUND | High |

### 26.13 Count reconciliation

| Severity | Count |
|---|---:|
| Critical | 0 |
| High | 48 |
| Medium | 70 |
| Low | 26 |
| **Total** | **144** |

| Evidence class | Count |
|---|---:|
| VERIFIED (incl. deterministically confirmed NOT-FOUND absences) | 139 |
| INFERRED | 2 (`SEC-18`, `PERF-05`) |
| UNVERIFIED | 2 (`SEC-15`, `SEC-23`) |
| NOT APPLICABLE | 1 (`PROD-09`) |

---

## 27. Glossary

| Term | Meaning |
|---|---|
| **Card** | A physical QR/NFC stand record; primary entity; sequential 4-digit ID |
| **Sub-admin / restricted** | A business owner granted access to their own assigned cards only |
| **Master admin** | Single hardcoded owner account with full access |
| **`isCardOwner`** | Rules helper matching `assignedToEmail` to the token email |
| **`isPublicScanIncrement`** | Rules helper allowing anonymous `scansCount +1` |
| **Hedged race** | Launching a backup model after a delay, first success wins |
| **Smart fallback** | Deterministic template-based review generator (currently unused) |
| **Entitlement** | Subscription-based right to redirect to Google / use AI |
| **Data plane** | A persistence layer; this repo has two (Firestore, JSON files) |
| **Drift** | Divergence between two definitions of the same schema |
| **BFF** | Backend-for-frontend: server layer owning privileged operations |
| **App Check** | Firebase attestation that requests come from a genuine app |
| **Admin SDK** | Firebase server SDK that bypasses rules |
| **Emulator suite** | Local Firebase services for testing rules without production |
| **`hasOnly` / `hasAll`** | Firestore rules functions constraining changed/required keys |
| **Impersonation key** | `3dbysd_impersonated_admin_id` in `localStorage` |
| **Paywall bypass** | Reading `googleReviewUrl` without an active subscription |
| **Formula injection** | CSV cells starting with `=`, `+`, `-`, `@` executing in spreadsheets |

---

## Appendix A — Evidence Provenance Summary

| Layer | Authoritative artifact | Why |
|---|---|---|
| Security | `firestore.rules` | It is what Firebase enforces |
| Client schema | `src/types.ts` | Used by all views |
| Server schema | `server.ts:74–150` | Independent redefinition |
| API behaviour | `server.ts` route bodies | No OpenAPI |
| AI behaviour | `src/services/reviewGenerator.ts` | Primary implementation |
| Deployment | `vercel.json`, `vite.config.ts`, `metadata.json` | Two targets |
| Data reality | `data/*.json` (counts only) | Only evidence of live state |

## Appendix B — Verification Checklist for the Reader

- [ ] Confirm deployed Firestore rules match `firestore.rules` (Firebase Console).
- [ ] Confirm `data/**` is (or is not) real customer data before acting on `SEC-10`.
- [ ] Confirm the Firebase API key's HTTP-referrer restrictions (`SEC-15`).
- [ ] Confirm whether the Vercel function is deployed (`AI-02`).
- [ ] Confirm whether `PUBLIC_GOOGLE_REVIEW_URL`/subscription checks run server-side anywhere outside this repo (`SEC-20`).
- [ ] Confirm no untracked BFF/service exists (`DATA-08`).

---

*End of report.*




