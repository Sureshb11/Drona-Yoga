# Known Issues and Limitations

Status as of 2026-12-09 (Phase 8 of the roadmap: production readiness). "Untested" means it has
not been run end to end; it does **not** mean it's known to work. Nothing here is reported as
production-ready until it has been tested.

## Launch blockers

| #   | Issue                                                                                                                                                                                                                                                                                       | Impact                                                                                                                                                            | What's needed                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | **Public site shows placeholder content.** Home, About, Programs and Instructors (including `/instructors/<slug>` pages and the home page's "Your next class" card) render the development fixtures in `apps/web/src/server/data/fixtures`: fictional instructors, programs and timetables. | Visitors would see people and classes that don't exist.                                                                                                           | Real instructor bios and photos, programs and copy from you. Then these pages move to real data or static content.                              |
| B2  | **Brand assets are placeholders.** The header shows a "LOGO" placeholder; app icon and splash use defaults.                                                                                                                                                                                 | Unbranded launch.                                                                                                                                                 | Logo (`NEXT_PUBLIC_BRAND_LOGO`, `EXPO_PUBLIC_BRAND_LOGO`), app icon and splash artwork.                                                         |
| B3  | **Not in production yet.** A protected preview runs on Vercel with its own Neon database (TEST-REPORT §6). The production database, domain and production keys don't exist yet.                                                                                                             | Nothing is public.                                                                                                                                                | DEPLOYMENT.md §2 for production, with your domain and accounts.                                                                                 |
| B4  | **No online payments at launch (D-57).** Razorpay is switched off; students pay outside the app (for example GPay/UPI) and an admin activates the membership with a complimentary grant, writing the payment reference (UTR) in the reason. Checkout tells students to contact you.         | Revenue reports and receipts in the app show these memberships as complimentary (₹0); the real payments are tracked outside the app. Each one is checked by hand. | Nothing to launch. Later: Razorpay (Test Mode on the preview, then live keys) or the in-app UPI flow with admin verification described in D-57. |
| B5  | **Live video untested end to end.** No LiveKit server or credentials locally; joining answers `503` without them. Token issuing, permissions and webhooks are covered by core tests with a fake LiveKit gateway.                                                                            | Media quality, TURN/firewall behaviour and webhook attendance are unverified.                                                                                     | After deploy: a real class with one instructor and 2–3 students on web, Android and iOS, in each mode (Regular, Interactive, Premium).          |
| B6  | **Vercel plan.** Crons every 5–15 minutes need Vercel Pro; Hobby is daily-only and non-commercial.                                                                                                                                                                                          | Billing expiry, reminders and class closing wouldn't run.                                                                                                         | Your choice of plan (Pro recommended).                                                                                                          |
| B7  | **No legal pages.** There is no privacy policy, terms of service or refund/cancellation policy page.                                                                                                                                                                                        | Razorpay activation and both app stores require them, and the site collects payments and personal data.                                                           | The texts (yours or your lawyer's); adding the pages and footer links is quick.                                                                 |
| B8  | **Stock illustration licence.** The mobile welcome, lobby and You screens use three stock illustrations you supplied (D-60), recoloured to the brand. Their files look like Freepik downloads.                                                                                              | A free licence usually requires a visible credit; using them without the right licence is a copyright risk.                                                       | Confirm the licence (premium, or add the credit line, for example on an About screen).                                                          |

## Not tested in this phase (needs devices, accounts or tools that weren't available)

- **iOS build**: CocoaPods isn't installed, so no iOS native build was made. The JS bundle exports
  for iOS and Android (`pnpm build:mobile`).
- **Android/iOS store builds** (EAS): no EAS project or signing yet.
- **Push notifications** to real devices: need an EAS project and physical devices.
- **Maestro end-to-end flows**: Maestro isn't installed and isn't run in CI.
- **Concurrent classrooms / load**: no LiveKit locally. Only a local API burst was run (100
  parallel requests, all `200`, 332 ms total), which says nothing about video capacity.
- **Video quality** (simulcast, bandwidth adaptation): untested.
- **Email delivery** from the production domain (Resend): untested until the domain is verified.
- **R2 storage against Cloudflare**: the S3 signer is tested against AWS's published signature
  vector and a fake fetch; no real bucket was used.
- **Database performance on Neon**: timings were measured on in-process PGlite (all API p50 under
  6 ms). Re-measure after deploy, where each query crosses the network to Neon.
- **Sentry delivery**: SDKs are wired and scrubbing is unit-tested; no events were sent to a real
  Sentry project.

## Features hidden in production (still on development data)

These pages render fixtures and answer `404` in production (or redirect, for the dashboards), and
are left out of the navigation. They return with roadmap Phase 7 (admin dashboard, reports).

| Area       | Hidden pages                                                                              | Production alternative                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Student    | Dashboard (`/student` → redirects to Classes), Attendance, Learning materials, My profile | Classes, batches, group chat, membership, payments are live. The mobile app has live dashboard, attendance and profile screens. |
| Instructor | Dashboard (`/instructor` → Schedule), Students, Attendance, Learning materials            | Schedule, batches (with roster and attendance in the batch manager), group chat                                                 |
| Admin      | Dashboard (`/admin` → Batches), Reports, Instructors, Students, Settings                  | Users (live: roles and suspension), Batches, Plans, Add-ons, Subscriptions, Payments                                            |

Consequences:

- **Settings** (grace period, add-on minimum) can't be edited in production; the defaults apply
  (0 grace days, ₹99 add-on minimum).
- **Reports and analytics** aren't available; the Subscriptions page has the subscription report.
- **Learning materials** don't exist in production (no upload or download yet).

## Known limitations (accepted for now)

| Item                                | Notes                                                                                                                                                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser JavaScript size             | Every page ships the Sentry browser SDK (about 126 KB gzipped of 717 KB total). LiveKit (192 KB gzipped) loads only on classroom pages. Lazy-loading Sentry could save most of the 126 KB.                                                                          |
| Neon cold start                     | On Neon's free tier the database sleeps when idle; the first request afterwards takes about 5 s and the readiness probe (3 s timeout) can report `database` once. Turn off scale-to-zero for production (paid plan) or give the uptime monitor a retry.             |
| CSP is mostly report-only           | Enforced: `object-src`, `base-uri`, `frame-ancestors`, `form-action`, `upgrade-insecure-requests`. The script/connect/frame allow-list is report-only, reported to Sentry (D-51). Nonces conflict with Partial Prerendering. Enforce after a clean week of reports. |
| Not-found pages keep the page title | A role page hidden from the viewer shows the not-found content, but the tab title still names the page (for example "Batches"). Reveals nothing beyond the route name.                                                                                              |
| Dev-only validation message         | `next dev` logged one Instant Navigation validation message (`Date.now()` while prerendering) for `/admin/users`. Production builds and requests are unaffected (the gate reads `headers()` first).                                                                 |
| No breached-password check          | Have I Been Pwned range check isn't enabled (SECURITY.md finding 5).                                                                                                                                                                                                |
| Sign-in lockout                     | 5 attempts per minute per email lets someone delay a known user's sign-in by a minute (SECURITY.md finding 2).                                                                                                                                                      |
| Dependency advisories               | `pnpm audit --prod`: moderate advisories in build tooling only (esbuild via drizzle-kit, minimatch via Expo fingerprint, glob via Sentry's bundler plugin); none run in the deployed app.                                                                           |
| Chat realtime                       | Long polling (D-36). Fine for batch-sized groups; Ably or similar if traffic grows (D-07).                                                                                                                                                                          |
| Admins host classes from the app    | The web host page is for instructors only, so an admin who teaches starts the class from the mobile app (Manage → batch → upcoming class, or the class screen). The API allows admins to host.                                                                      |
| Single role per account             | D-09. An instructor who also wants to take classes needs a second account.                                                                                                                                                                                          |
| Business decisions still open       | D-04, D-05, D-06, D-08, D-10, D-18, D-19 in DECISIONS.md use the proposed defaults until you decide.                                                                                                                                                                |
