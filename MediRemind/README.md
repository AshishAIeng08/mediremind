# MediRemind

MediRemind is a medication adherence demo for a patient and caregiver sharing one private dashboard. It includes daily schedules, dose history, cross-tab alerts, refill estimates, voice features and on-device OCR.

## Local setup

Use Node.js 22 or later and npm. The app is a standard Next.js app that stores data in Supabase Postgres.

1. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the Vercel Supabase integration adds both).
2. Apply `supabase/migrations/0001_create_records.sql` once to the database.
3. Run:

```sh
npm ci
npm run dev
```

Run `npm test` to test the schedule API against an in-memory table.

## Repository guide

| Path | Contents |
| --- | --- |
| app/page.jsx | Dashboard, caregiver alerts, medication forms and settings |
| app/globals.css | Responsive layout and styling |
| app/api/state/route.ts | Private API entry point |
| lib | Schedule validation, stock tracking and reminders |
| supabase | Database migrations |
| lib/supabase, proxy.ts | Supabase clients and session refresh |
| app/auth | Sign in and sign up pages |
| public | Avatars, fonts, icons and local OCR runtime |
| tests | Backend tests |

## Hosting and privacy

Deploy to Vercel with the project Root Directory set to `MediRemind` and the Next.js framework preset. Users sign in with Supabase Auth (email and password). Each account has one private record, enforced by row level security on `public.records`. Use fictional records only.

## Demonstration

1. Open Caregivers and select Open in new tab. Return to Overview in the original tab.
2. Use Test caregiver alert for a non-record test and dismiss it in the second tab. For a sample record, select the 2 PM entry and mark it missed. Watch for the new alert in the second tab. Acknowledge it or correct the record from Overview.
3. Open Add medication and try the sample label. Review the OCR draft before saving. Enter each daily time as a separate record with its own supply count.
4. Settings resets the fictional day or replaces the demo with a blank device-clock schedule.

The app signals changes between tabs, checks on focus and polls every 2.5 seconds while running. Background throttling, connectivity, and clock changes affect reminders. Automatic catch-up covers 30 days. The demo clock starts at 13:55 and freezes after an hour. This is a shared single record with version checks, not separate authenticated accounts. Edits change the label and time shown for historical entries. Use one time zone. Do not enter personal health information or rely on this for care.

OCR runs in a browser worker using Tesseract.js 6, tesseract.js-core 6 and @tesseract.js-data/eng 1.0.0 (MIT, Balearica and contributors). Images remain local. Saved fields go to Supabase. Browser speech recognition may process audio remotely. Schedule answers use keyword matching. No external messaging service is connected.

## Backend checks and access

Every request to `/api/state` requires a signed-in Supabase user, a same-origin `Origin`, the `x-medi` header and JSON content. Reads and writes run with the user's own session, so row level security limits them to that user's row. Writes are version-checked and limited to 60 per minute.
