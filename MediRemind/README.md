# MediRemind

MediRemind is a medication adherence demo for a patient and caregiver sharing one private dashboard. It includes daily schedules, dose history, cross-tab alerts, refill estimates, voice features and on-device OCR.

## Local setup

Use Node.js 24 and npm. From the repository root, run the following commands. Apply each SQL migration only once to a fresh local database.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_long_marvel_apes.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_yummy_vargas.sql
npm run dev
```

Open the local URL printed by the dev server. Run `node --test tests/schedule.test.mjs` to test the schedule API with an isolated database.

## Repository guide

| Path | Contents |
| --- | --- |
| app/page.jsx | Dashboard, caregiver alerts, medication forms and settings |
| app/globals.css | Responsive layout and styling |
| app/api/state/route.ts | Private API entry point |
| lib | Schedule validation, stock tracking and reminders |
| db and drizzle | Database schema and migrations |
| public | Avatars, fonts, icons and local OCR runtime |
| tests | Backend tests |

## Hosting and privacy

This export is based on version 4 of the Sites application. Production uses the Sites identity gateway and Cloudflare D1. The original hosting ID has been removed. The local development server uses a fictional identity. Never expose that server publicly or trust client-provided identity headers. Use fictional records only. GitHub stores the source. GitHub Pages alone cannot run the backend.

## Demonstration

1. Open Caregivers and select Open in new tab. Return to Overview in the original tab.
2. Use Test caregiver alert for a non-record test and dismiss it in the second tab. For a sample record, select the 2 PM entry and mark it missed. Watch for the new alert in the second tab. Acknowledge it or correct the record from Overview.
3. Open Add medication and try the sample label. Review the OCR draft before saving. Enter each daily time as a separate record with its own supply count.
4. Settings resets the fictional day or replaces the demo with a blank device-clock schedule.

The app signals changes between tabs, checks on focus and polls every 2.5 seconds while running. Background throttling, connectivity, and clock changes affect reminders. Automatic catch-up covers 30 days. The demo clock starts at 13:55 and freezes after an hour. This is a shared single record with version checks, not separate authenticated accounts. Edits change the label and time shown for historical entries. Use one time zone. Do not enter personal health information or rely on this for care.

OCR runs in a browser worker using Tesseract.js 6, tesseract.js-core 6 and @tesseract.js-data/eng 1.0.0 (MIT, Balearica and contributors). Images remain local. Saved fields go to D1. Browser speech recognition may process audio remotely. Schedule answers use keyword matching. No external messaging service is connected.

## Backend checks and access
Keep this demo owner-only. The original record has no identity. Its first authenticated read after migration attaches the site-scoped user ID, and all later reads and writes require that same ID. The development build uses a fictional identity when no user is present. Never expose a development server. Apply 0000 then 0001 to a fresh local DB. The hosting workflow handles the live migration.

Run `node --test tests/schedule.test.mjs` on Node 24 after installation. The tests create their own disposable Miniflare D1 instance and do not touch the preview or live database. Run `node_modules/.bin/tsc --noEmit` for types.

The API validates the full snapshot and enforces a 512 KiB request cap, version checks and 60 successful writes per calendar minute per schedule. The browser manages reminders, analytics, and alert generation. The API stores changes and checks ownership. The app has no verified medical audit trail, separate caregiver permissions, production messaging or clinical certification. Use fictional data.
