# 3DBYSD Smart Reviews

3DBYSD Smart Reviews manages QR/NFC review stands for businesses. Administrators manage stand inventory and business settings; customers scan a stand, create an optional AI-assisted review draft, and continue to the business's Google review page.

## Features

- Protected admin workspace with card inventory, assignments, subscriptions, scan logs, QR printing, NFC tools, and role-based access.
- Mobile customer review flow with ratings, selectable highlights, language/tone options, editable drafts, and direct Google review links.
- Server-side AI review generation and public endpoints for card details, scan events, and advertisements.
- A static demo at `/r/0008`. It uses local sample drafts and makes no card, scan, ads, or AI API calls. **Reserve this card ID for the demo.**

For a page-by-page description of the interface, see [the App UI Guide](./docs/APP_UI_GUIDE.md). For the customer production regression investigation, see [the Regression Fix Report](./PRODUCTION_REGRESSION_FIX_REPORT.md).

## Requirements

- Node.js compatible with Vite 8
- npm
- Firebase project configuration for the environment you intend to run
- A server-side AI provider key to test live AI review generation

## Local development

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. The development command starts the Express server with Vite middleware.

Local development can use the checked-in development Firebase applet configuration. Add any required server-only values to a local `.env` file; `.env` files are ignored by Git. Do not set `NODE_ENV=production` for the development server.

## Environment configuration

Production builds intentionally fail unless the Firebase target is explicit. Set these variables for both the Vite production build and the deployed frontend:

| Variable | Purpose |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Firebase client API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID |
| `VITE_FIREBASE_APP_ID` | Firebase application ID |
| `VITE_FIRESTORE_DATABASE_ID` | Firestore database ID |

These values must all belong to the same intended project/database. For Vercel, add them in **Project Settings → Environment Variables** for the relevant Production, Preview, or Development environment, then redeploy.

Additional variables, depending on enabled features:

- `GEMINI_API_KEY`: server-side key for AI review generation. Never expose it through a `VITE_` variable.
- `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, and `FIREBASE_ADMIN_PRIVATE_KEY`: optional explicit Firebase Admin service-account configuration. Application Default Credentials can be used where supported.
- `FIRESTORE_DATABASE_ID`: server/Admin database ID; it must match `VITE_FIRESTORE_DATABASE_ID`.
- `APP_URL`, `ALLOWED_ORIGINS`, and `VITE_PUBLIC_BASE_URL`: optional deployment/link settings.

See [.env.example](./.env.example) for the full variable list. Never commit `.env` files or use development Firebase values for a production deployment.

## Build and run

`npm run build` creates the production frontend in `dist/` and bundles the Express server as `server.js`. Provide the five required `VITE_FIREBASE_*` build variables before running it:

```powershell
$env:VITE_FIREBASE_API_KEY = "<firebase-api-key>"
$env:VITE_FIREBASE_AUTH_DOMAIN = "<project>.firebaseapp.com"
$env:VITE_FIREBASE_PROJECT_ID = "<project-id>"
$env:VITE_FIREBASE_APP_ID = "<firebase-app-id>"
$env:VITE_FIRESTORE_DATABASE_ID = "<database-id>"
npm run build
```

To run the bundled Express server, configure the required production runtime variables and start it:

```powershell
$env:NODE_ENV = "production"
npm start
```

`npm run preview` serves the static Vite build only; it does not run the Express or Vercel API handlers. Use `npm start` or the deployment platform to test the full API-backed experience.

## Tests and checks

```powershell
npm run typecheck
npm test
```

Other available scripts include `npm run test:watch` and `npm run test:coverage`.

## Customer routes

- `/r/:id` — permanent QR/NFC customer route
- `/c/:id`, `/review/:id`, and `/nfc/:id` — supported route aliases
- Legacy query/hash card links remain supported
- `/r/0008` — reserved static demo; do not assign this ID to a production card

## Deployment

Vercel uses `vercel.json` to build the Vite frontend, publish `dist/`, and deploy the API functions under `api/`. Configure the Firebase build/runtime variables and any required AI/Admin credentials in the Vercel project before deploying. Do not weaken the production Firebase configuration guard to make a deployment build pass.
