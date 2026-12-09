# Delivery Roadmap

The work is split into controlled phases. Each phase ends with the same **phase gate**:

1. `pnpm quality` passes (typecheck, lint, Vitest + Jest tests, format check), both builds pass, and the Maestro flows pass on a simulator or emulator once Maestro is installed
2. Security review against SECURITY.md §2 for the code added in the phase
3. Documentation updated (API catalogue, schema, decisions, changelog)
4. A report to you listing what was completed, what is pending and any known issues, followed by **your approval before the next phase starts**

Database migrations are generated, reviewed and applied only to dev or preview Neon branches during
development. Nothing destructive is run without your explicit approval.

---

## Phase 0: Architecture and project foundation ✅ (completed 2026-12-08)

Planning:

- Inspected the environment. Wrote the architecture, decision log, schema outline, API catalogue, security model and this roadmap.

Foundation:

- pnpm workspace monorepo with version catalogs. Shared `tsconfig.base.json`, ESLint (flat config, import-boundary rules), Prettier, EditorConfig, `.gitignore`.
- `apps/web`: Next.js 16 App Router, Tailwind CSS 4, shadcn/ui (Button and Card), brand-driven theme, placeholder home page, security headers.
- `apps/mobile`: Expo SDK 58 with expo-router (`src/app`), brand-driven theme, placeholder home screen. Exports iOS and Android bundles on its own build configuration.
- `packages/validation`: shared Zod primitives and the `createEnv` server/client env validator.
- `packages/contracts`: API version, shared enums, error codes and HTTP mapping, envelopes, health contract.
- `packages/api-client`: typed fetch client with contract validation (cookie mode on web, bearer mode on mobile).
- `packages/design-tokens`: brand config with placeholders, WCAG contrast helpers and audit, semantic theme, CSS-variable renderer.
- API plumbing: `GET /api/v1/health`, JSON error envelope for unknown `/api/v1/*` routes, request-id propagation.
- Env validation for both apps (`apps/web/src/env/*`, `apps/mobile/src/env.ts`), with `.env.example` files.
- Vitest suite for the shared packages. Root scripts for dev, build, typecheck, lint, test, format and check.

Deferred from the original foundation scope (moved to Phase 2, where they are first needed): `packages/db` (Drizzle, Neon, PGlite harness), `packages/core`, the `withApi()` wrapper with rate limiting, OpenAPI generation, structured logger, nonce-based CSP, GitHub Actions CI (needs a git remote).

## Phase 1: Frontend UI/UX with development data ✅ (completed 2026-12-08)

Built in the web app, which is now the design reference for the mobile screens.

- Public site (home, about, programs, instructors, membership, contact).
- Student, instructor and admin areas behind `UI_PREVIEW` (on outside production, 404 in production): dashboards, schedule, batches, messages, materials, attendance, plans and add-ons, payments, profile, users, reports, settings.
- Classroom screens for the three modes (student live view, instructor host view) with access states.
- Realistic development data behind a single data seam (`server/data/queries.ts` and fixtures). Actions that need a backend are shown as planned or not connected, never as fake buttons.
- Verified: 52 routes, not-found and access-denied cases, production gating, security headers, `pnpm check`, `pnpm build:web`.

## Phase 2: Drona Yoga mobile foundation, database and authentication (in progress: steps 1–2 done)

The product ships as an Android and iOS app ("Drona Yoga"). From here on, each mobile screen is built
together with its real backend feature. Screens are not ported onto development data first.

**Step 1: mobile foundation ✅**

- Drona brand through configuration (`.env.example` files). The orange palette is checked against WCAG AA. Where a brand colour fails on text, a contrast-safe variant is derived; fills keep the exact brand value. See DECISIONS.md D-26.
- React Native component kit (`src/components/ui`): text, button, card, text field, status badge, loading, empty and error states, screen. Shared error-message mapping (`src/lib/errors.ts`).
- Feature-based modules under `src/features/<feature>`. Welcome screen with a live API connection check. Development-only component gallery (`/dev/components`).
- Jest + jest-expo + React Native Testing Library, with the first component and feature tests. Maestro smoke flow in `apps/mobile/.maestro`.
- Root `quality`, `test:e2e` scripts. GitHub Actions CI (`.github/workflows/ci.yml`).

**Step 2: database and authentication backend ✅ (2026-12-08, awaiting approval)**

- `packages/db`: Drizzle schema for the 22 requested tables plus the Better Auth tables, RBAC
  reference tables and rate limits (DATABASE.md). Generated and reviewed migrations, database
  triggers for `updated_at` and append-only tables, a test that rejects destructive SQL. Neon
  driver for deployed environments, PGlite for tests and credential-free local development.
- `packages/core`: `AppError`, auth context and RBAC (`requirePermission`, `requireRole`,
  role grants stored in `role_permissions`), Better Auth wiring, `AuthService`, Postgres rate
  limiter, transactional audit log, `me`, admin user and audit-log services, email provider
  (Resend over `fetch`, console in development) and templates (verification, reset).
- `/api/v1`: auth (sign-up, sign-in, sign-out, session, verify email, resend, forgot and reset
  password), `me`, admin users and audit logs (API.md). `apiRoute()` wrapper: request id, CSRF
  origin check, Zod validation, permission checks, one error mapper.
- Web: real login, registration, verification and reset pages; student, instructor and admin
  areas require a signed-in user with that role (others get a 404, signed-out users go to login).
- Development seed: 1 admin, 2 instructors, 6 students with batches, classes, attendance,
  subscriptions, payments, messages, materials and notifications (`pnpm db:setup`).
- Tests: 41 core tests (authentication and authorization against a real migrated database), 9
  database tests, 13 HTTP-level route tests.
- Moved out of this step: OpenAPI generation and a structured logger (Phase 3, with the first
  feature APIs), a production admin bootstrap command (before the first deploy), the welcome email
  (with onboarding). Applying migrations to Neon needs a Neon development branch URL.

**Step 3: mobile authentication and profile** (partly delivered with Phase 3)

- Done in Phase 3: sign-in against the real API, the token in `expo-secure-store`, an account screen
  with sign-out, and a guarded app area.
- Still to do: sign-up, verify, reset and profile editing in the app (today the app sends new users
  to the website).
- Role-aware navigation shell (student, instructor; admin stays on the web).
  **Exit:** the full auth lifecycle works on iOS and Android against the real API. RBAC tests pass for all three roles. Maestro auth flow passes.

## Phase 3: Batches, enrollment, scheduling and group communication (built 2026-12-08; Phase 4 started at your request)

Scope was widened at your request to include batch group communication (originally Phase 6).

Batch management:

- Admin: create batches, assign a primary and up to 5 assistant instructors, set capacity, status
  (draft, active, archived), level, time zone, default mode and group posting mode.
- Admins and the batch's instructors: enroll and remove students (capacity enforced, history kept),
  add and end recurring schedule rules, view attendance (per student and per session) and the
  batch history (audit trail).
- Sessions generated 28 days ahead on schedule creation and by an idempotent, secret-protected cron
  endpoint. Ending a rule or archiving a batch cancels later sessions.
- Web: admin batch directory and manager (overview, students, schedule, attendance, history);
  instructor and student batch pages on live data.

Group communication:

- One group per batch, stored in Postgres (no in-memory messages). Text, replies, photos and
  documents (type checked from the bytes, private downloads), announcements (pinned, in-app
  notifications), unread counts, timestamps in the viewer's time zone, member list, deleted-message
  placeholders.
- Realtime by long polling (D-36), shared by web and mobile.
- Moderation: delete messages, mute and unmute, instructors-only posting, admin controls; audit
  logged.
- Access: members only (404 for everyone else); students need an active base subscription (D-38).
- Mobile (iOS and Android, Expo): sign-in, groups list with unread badges, chat with photo and
  document attachments, group info with announcements and moderation, read-only batch list and
  details.

Not in this phase (moved): student join requests (D-08), instructor student search for enrolling
from the app, rescheduling or cancelling single sessions, emoji reactions and editing, email and
push for announcements (Phase 6), production file storage (R2, Phase 5), Ably (D-07).

**Exit:** an admin creates a batch, assigns an instructor, enrolls students, and schedules appear
correctly in each user's timezone on mobile; group chat works across accounts in real time, and
non-members and lapsed students are refused by the server. Results: DEVELOPMENT.md, "Verified in
Phase 3".

## Phase 4: Live classroom engine (built 2026-12-08, awaiting approval)

Order swapped with payments at your request: the classroom came first. Payments are Phase 5.

- One engine (`packages/core/src/classroom`, D-39): a pure permission matrix (mode × role ×
  entitlements × host decisions × recording consent) with exhaustive tests, turned into LiveKit
  token grants. Entitlement engine `entitlementsFor` (D-33 tables).
- `POST /classes/{id}/join`: checks, in order, the signed-in user, an active subscription, batch
  enrolment, the class mode and its add-on, then the class status, join window, lock and removals.
  Returns a 10-minute token for one room with only the grants allowed. No room admin for clients.
- Start (from 15 minutes before) and end; a fresh unguessable room per start; reopen within the
  scheduled time; close-overdue cron.
- Host controls through the API (audited): mute a student's camera, microphone or screen share,
  block or allow their devices for the class, remove and readmit, lower one or all hands, lock the
  room; Premium adds mute everyone, spotlight and student screen share. Interactive also spotlights.
- Raise hand as a server-set participant attribute. In-class chat over LiveKit data.
- Webhooks (`/api/v1/webhooks/livekit`): signature and body hash verified, processed once per
  event id; participant segments → attendance (D-40); `room_finished` completes the class; egress
  status tracked. Instructor corrections, audit logged.
- Premium recording through Egress to a private S3-compatible bucket, with per-class student
  consent (D-41). Off until the bucket is configured.
- Web classroom on `livekit-client` and `@livekit/components-react`: lobby (status, consent,
  camera check), gallery and speaker layouts, camera, microphone and screen-share controls with
  device selection, raise hand, chat, people panel with host controls, recording indicator,
  per-tile network quality, automatic reconnection with a reconnecting banner and a fresh-token
  rejoin, session timer, error states. Student Classes and instructor Schedule pages on live data,
  with attendance and corrections.

Not in this phase (moved): the mobile classroom (needs native WebRTC modules and an Expo
development build, so Expo Go stops working for this app: your call), recording playback
(`recordings.access`), admin-editable classroom settings (join window, attendance threshold,
participant caps), the Batch page's session list linking into the classroom.

**Exit:** for each mode, an instructor and two students (one entitled, one not) behave as
BUSINESS-RULES.md §4 says, over real audio and video; attendance is recorded from webhooks.
Status: the rules are verified by automated tests against the real SDK's tokens and webhook
signatures; **real audio and video across browsers and devices has not been run yet** (needs
LiveKit credentials or a local LiveKit server). See DEVELOPMENT.md, "Verified in Phase 4".

## Phase 5: Plans, subscriptions, add-ons and payments (built 2026-12-08, awaiting approval)

- Razorpay Orders for fixed terms (D-43; Razorpay Subscriptions evaluated and deferred), called
  over REST without an SDK. Base plans Monthly, Quarterly, Half-Yearly and Annual; add-ons
  Interactive Classroom, Premium Classroom, Recorded Class Access and Additional Coaching.
- Admin (web): create plans and add-ons, change prices, durations, entitlements and on-sale status
  (audit logged with before and after values; paid periods keep their price); payment history
  with search, filters, a "needs review" view and per-payment webhook events; subscriptions list
  with manual extension and complimentary grants (reason required, audit logged); live
  subscription report and live billing figures on the admin overview.
- Student (web): plans with server quotes, membership selection, add-ons with the plan or alone
  (pro-rated, D-06), Razorpay Checkout, early renewals that stack, payment status that waits for
  verification, payment history, printable receipts, live membership card on the dashboard.
- Payments: server-created orders for server prices; checkout signature verified, then the payment
  fetched from Razorpay; activation only for a captured payment with the right order and amount
  (D-44); webhooks verified over the raw body and processed once per event; failed, cancelled and
  late-captured payments; full and partial refunds; a status-transition trigger and immutable
  financial fields (D-45); idempotent order creation; billing cron for expiry, grace,
  reconciliation and abandoned checkouts.
- Mobile: membership status, expiry, add-ons, renewals, payment history and receipts (read-only).
- Security fix from Phase 4: the site-wide `Permissions-Policy` blocked camera and microphone on
  the classroom pages; those routes now allow them.

Not in this phase (moved): renewal reminder emails and push (Phase 6, with notification delivery);
an admin-editable grace period and add-on minimum (Phase 7 settings; defaults 0 days and ₹99);
refunds initiated from the app (made in the Razorpay dashboard); a separate price-versions table
(each paid period stores its price, and price history is in the audit log); purchasing in the
mobile app (D-10).

**Exit:** a test-mode purchase activates entitlements through both the verify call and the
webhook. Forged or replayed webhooks are rejected. A tampered amount is impossible.
Status: verified by automated tests against an in-memory Razorpay gateway that signs like
Razorpay, and HTTP tests that stub `api.razorpay.com`; **a purchase in real Razorpay Test Mode has
not been run yet** (needs Test Mode keys in `.env.local`). See DEVELOPMENT.md, "Verified in Phase 5".

## Phase 6: Native Android and iOS apps (built 2026-12-08, awaiting approval)

Replaced at your request: this phase builds the native apps with Expo and React Native on the
shared backend and contracts. The notification work it needed (inbox, push) came with it; the rest
of the old Phase 6 moved to Phase 7.

- Backend for mobile: notification inbox and Expo push (D-27): an outbox written with each event
  (class started, announcement, payment received, failed or refunded, membership ending), push
  after the response and by a cron, session-bound push tokens; universal and app link files.
- App shell: tabs (Home, Classes, Groups, Membership for students, Profile), session in the
  keychain/keystore, return to sign-in on any 401, session re-checked on resume, push registration
  after sign-in and unregistration before sign-out, notification taps open the right screen.
- Authentication: sign-in, sign-up, email verification (link opens the app), resend, forgot and
  reset password (link opens the app).
- Screens: dashboard (live and upcoming classes, membership, attendance rate, unread count),
  upcoming classes, class lobby, attendance history with summary, profile view and edit,
  notification inbox; batch list and details and group chat from Phase 3.
- Payments: plans priced by the server's quote and add-ons the server says are available, paid
  with Razorpay's native Checkout (`react-native-razorpay`), verified on the server, payment
  screen that polls until Razorpay confirms (D-49). A build flag removes purchase for store
  review if needed (D-10).
- Live classroom on `@livekit/react-native` (D-48): lobby with the server's access decision,
  upgrade path and recording consent; camera and microphone permission requests; speaker and
  gallery layouts for phones and tablets in both orientations; microphone, camera, camera flip,
  raise hand, chat shared with the web, people list with host moderation, leave or end;
  reconnecting banner, one fresh-token rejoin, camera paused in the background, screen kept awake.
- Deep links through an allow-list (D-47): web `/student/*` URLs, email links and notification
  paths map to app screens.
- Build configuration: `app.config.ts` (config plugins, permissions, associated domains, intent
  filters, UPI app queries), `eas.json` profiles (D-46).

Not in this phase (moved): screen sharing from phones (D-48), instructor tools beyond moderation
in class (batch management stays on the web), notification preferences and email delivery,
learning materials, chat reactions and editing (Phase 7).

**Exit:** the apps run on real Android and iOS devices: sign-in, classes, payments, the live
classroom, push and deep links work against a deployed preview. Status: built and tested with Jest
and on the Android emulator / iOS simulator as recorded in DEVELOPMENT.md, "Verified in Phase 6";
**real devices, push delivery, Razorpay Test Mode and LiveKit media have not been run yet** (they
need devices, an EAS project and test credentials).

## Phase 7: Admin dashboard, reports, analytics and remaining communication (next; Phase 8 was done first)

- Overview metrics, reports with CSV export, system settings, audit-log viewer (web).
- Mobile admin (D-61, built 2026-12-09): the Manage tab with people and teacher invites,
  batches, memberships, plans and add-ons, payments, reports and the audit log. Settings and CSV
  export remain.
- Move the pages still on development data to live data (KNOWN-ISSUES.md, "Features hidden in
  production"): dashboards, attendance, materials, profile, instructor and student lists.
- From the old Phase 6: notification preferences, announcement and reminder email, learning
  materials (presigned upload, signed download), chat reactions and editing, Ably (D-07) if
  traffic needs it.
  **Exit:** report figures match seeded fixtures in tests. Settings changes take effect and are audit logged.

## Phase 8: Hardening, production readiness and store release (built 2026-12-09, awaiting approval)

**Order changed at your request:** you asked for production readiness and deployment as "Phase 7"
before the admin dashboard and reports. This is that work; roadmap Phase 7 stays next and is
unbuilt.

Built and tested locally:

- Production configuration: start-up config check (`checkProductionConfig`, refuses test-mode
  Razorpay keys, http URLs, short secrets), `pnpm --filter web env:check` for a pulled Vercel env,
  readiness probe `GET /api/v1/health/ready`, `vercel.json` (region `sin1`, four crons).
- Monitoring: Sentry on web, API and mobile with private data collection and URL scrubbing (D-50);
  server failures tagged by area.
- Security: two-layer CSP (D-51), least-privilege `app_runtime` database role (D-54), the
  password no longer left in the hidden login page after sign-in, the client-IP note for rate
  limits.
- Private file storage on R2 (D-52).
- Production gating fixed: the role areas answered 404 as a whole in production, hiding the live
  pages; now only pages still on development data are hidden (D-55).
- Admin Users page on live data (search, filters, role and suspension changes with a reason);
  last sign-in recorded. Production admin bootstrap command (`pnpm admin:bootstrap`).
- Docs: DEPLOYMENT, ENVIRONMENT, BACKUP-RECOVERY, TEST-REPORT, KNOWN-ISSUES, RELEASE-CHECKLIST.

Not done yet (needs your accounts, keys, content or devices; see KNOWN-ISSUES.md and
RELEASE-CHECKLIST.md): the production deployment itself, Razorpay Test Mode and live payments,
LiveKit media, push delivery, iOS and store builds, Maestro, public-site content and legal pages.

**Exit:** production checklist signed off (RELEASE-CHECKLIST.md). The staging soak test was
replaced by preview-deployment tests (D-53).

---

## Out of scope for v1 (candidates later)

Auto-renew subscriptions (Razorpay Subscriptions), direct messages, coupons and referral codes, multi-currency, GST invoices (D-18), on-demand course library, instructor payouts, native in-app purchase (D-10), multi-language UI.
