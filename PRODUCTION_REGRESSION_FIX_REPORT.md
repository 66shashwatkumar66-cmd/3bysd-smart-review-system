# Production Customer Review Page Regression Fix

## Summary

The production regression was caused by the customer page switching from its previous direct Firestore lookup to the `/api/public/*` API without adding that API to Vercel. The Express server had the public routes, but Vercel only deployed the review-generation function. A deployed customer page therefore had no handler for its card lookup and rendered “Business Configuration Not Found.”

The fix adds a Vercel public API function, shares the public-card sanitization logic, aligns Firebase client and Admin project/database selection, and isolates customer-page loading from the admin bundle. No production data was changed and no deployment was performed.

## Root Cause and Evidence

Compared with baseline `b2ecf10`:

- The working baseline looked up a card through the Firestore client SDK.
- The current customer route calls `GET /api/public/cards/:id` and also requests public ads and records scans through `/api/public/*`.
- Those endpoints existed in `server.ts`, but Express routes are not deployed automatically as Vercel functions. Before this fix, Vercel had no matching public API function; only `api/generate-review.ts` was deployed.
- The local production preview reproduced the failure: `/r/0001` requested `/api/public/cards/0001`, received 404, and displayed “Business Configuration Not Found.” The preview also returned 404 for `/api/public/ads`.

Related production hazards found and corrected:

- Firebase client config selected a named Firestore database while the Admin SDK used the default database.
- Configuration could fall back to the checked-in development Firebase applet settings.
- The customer/admin dynamic-import expression caused the customer entry to preload admin, Firebase Auth, and QR-generation chunks.

## Reproduction

1. Build the production client with explicit isolated Firebase values.
2. Serve the built `dist` output without a public API handler.
3. Open `/r/0001` and inspect the browser Network panel.
4. Observe `GET /api/public/cards/0001` and `GET /api/public/ads` fail with 404, followed by the customer error state.

The regression was also independently corroborated by the missing Vercel function route in the pre-fix deployment configuration. Vercel route precedence itself was not tested with a Vercel deployment or Vercel CLI.

## Fixes and Changed Files

- Added `api/public/[...path].ts` to expose the existing validated public card, scan, ads, and ad-metric routes on Vercel.
- Added `server/services/publicCard.ts` to share public-card sanitization between Express and the Vercel function.
- Updated `vercel.json` to configure the public function while retaining the SPA fallback.
- Changed `src/customer/publicApi.ts` and `src/utils/ads.ts` to use same-origin API paths.
- Split customer/admin dynamic imports in `src/main.tsx`, avoiding admin/Firebase Auth/QR chunks on direct customer routes.
- Added `src/components/CustomerReviewSkeleton.tsx` and rendered it before the customer bundle loads; `src/components/CustomerReviewView.tsx` keeps showing it until card data arrives.
- Reserved `/r/0008` for the static 3DBYSD demo card in `src/customer/demoCard.ts` and `src/customer/CustomerRoot.tsx`; the demo skips card, scan, and ads APIs, and generates its sample drafts locally in `src/components/CustomerReviewView.tsx`.
- Added shared environment resolution in `src/firebaseEnvironment.ts`; separated browser config in `src/firebaseConfig.ts` from server config in `server/integrations/firebaseConfig.ts`.
- Updated `src/firebaseCore.ts`, `server/integrations/adminFirestore.ts`, and `server.ts` to use explicit, matching Firebase project/database settings. Production server configuration no longer embeds or falls back to the development applet config.
- Updated `src/components/FirebaseCloudPanel.tsx` to remove hard-coded Firebase target fallbacks.
- Updated `server/schemas/public.ts` and `api/generate-review.ts` to accept the existing valid card ID format, including dotted IDs.
- Added the production Firebase build guard in `vite.config.ts`; documented required values in `.env.example` and supplied isolated values in `.github/workflows/ci.yml`.
- Added configuration tests in `tests/unit/firebaseConfig.test.ts` and `tests/unit/adminFirebaseConfig.test.ts`; extended `tests/api/publicRouter.test.ts`.

`firestore.rules` was not changed.

## Browser and Build Verification

The built frontend was served locally with a sanitized test card fixture. This did not connect to Firebase or use production data.

| Scenario | Result |
| --- | --- |
| `/r/0008` demo flow | Static demo card rendered; language/tone selection and alternate drafts worked; zero `/api/*` requests were made |
| Cold `/r/0001` with browser cache cleared | Review-shaped skeleton appeared in 74 ms, before the delayed fixture card response; real card UI replaced it on success |
| Direct navigation and refresh at `/r/0001` | Rendered the fixture customer page both times |
| `/c/0001`, `/review/0001`, `/nfc/0001` | Rendered the same customer review experience |
| Legacy `/?card=0001`, `/#/r/0001`, `/#0001` | Rendered using the seeded local fixture cache |
| Invalid `/r/bad%20id` | Rendered “Invalid Stand Link” |
| Unknown `/r/9999` | Rendered “Business Configuration Not Found” |
| Card lookup / ads / scan requests | Fixture responses: 200 / 200 / 202 |
| Review generation | Fixture response 200; generated review appeared in the editable draft |
| Direct customer-route browser console | No console errors during the final direct-navigation and refresh check |

Legacy query/hash checks used a seeded cache. Because the isolated build uses a dummy Firebase project without an emulator, the legacy admin-shell path also attempted Firestore requests and logged offline errors. Live Firestore fallback for those legacy paths is not verified.

Validation completed:

- `npm run typecheck` — passed.
- `npm test` — 23 files and 145 tests passed after the demo-route addition.
- `npm run build` — passed with explicit dummy Firebase values.
- Loading-state follow-up: `npm test -- tests/components/CustomerReviewView.test.tsx` — 5 tests passed; typecheck and production build passed.
- Production build without the required Firebase variables — rejected as expected.
- Checked the generated frontend assets and `server.js`: the checked-in development project ID, database ID, API key, and OAuth client ID were absent.
- Vercel public function compiled with esbuild; `vercel.json` parsed successfully.

## Production Configuration Requirements

Set these values for the Vercel production build and serverless runtime:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIRESTORE_DATABASE_ID`

They must all identify the intended production Firebase project and database. Do not rely on the checked-in applet configuration. If Admin SDK operations are enabled, configure its service-account credentials or the platform’s Application Default Credentials, set `FIREBASE_ADMIN_PROJECT_ID` to the same project, and set `FIRESTORE_DATABASE_ID` to the same database. Review generation separately requires the server-side AI provider key; it must not be exposed as a `VITE_` variable.

## QR/NFC and URL Compatibility

Printed QR and NFC destinations remain unchanged: generated card URLs still use `/r/:id`. The existing `/c/:id`, `/review/:id`, `/nfc/:id`, hash-based URLs, and query-based URLs remain supported. Only API requests were changed to same-origin paths; no QR/NFC URL format or stored card URL was rewritten.

`/r/0008` is now intentionally reserved as a static demo route and will not resolve a Firestore card or record scans. Verify that `0008` is not an active production card before deploying; if it is in use, reassign that card or choose a different demo ID. The previous demo ID, `00010`, is no longer reserved.

## Remaining Blockers

- This computer has no authorized production Firebase credentials. Production project/database identity, Firestore permissions, live card lookup, and production review generation could not be verified.
- Production card inventory was not available, so whether card ID `0008` is already assigned could not be confirmed.
- Firebase Emulator Suite was unavailable, so legacy Firestore-backed fallback was not tested against an emulator.
- Vercel function routing and rewrites were not exercised through a deployment or Vercel CLI. The function bundle and configuration were validated locally.
- No production deployment or production-data mutation was attempted.

## Rollback

If a release containing this fix causes a new issue, redeploy the last known-good Vercel deployment. If reverting from source control, revert the isolated regression-fix commit rather than restoring the entire working tree; unrelated existing work should be preserved. Confirm the rollback restores the pre-fix public API behavior before directing customer traffic to it.
