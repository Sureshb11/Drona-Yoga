# Development Guide

## Requirements

- Node.js 22 or newer (`.nvmrc`)
- pnpm (version pinned in the root `package.json` `packageManager` field; `engine-strict` is on)
- For running the mobile app on a device or simulator: a development build (Expo Go can't load LiveKit or Razorpay), Xcode with CocoaPods (iOS) and/or Android Studio (Android). The JS bundle export (`pnpm build:mobile`) needs none of these.

No Docker and no database credentials are needed: local development and tests use PGlite (Postgres
in-process). Deployed environments use Neon (DATABASE.md §6).

For mobile end-to-end tests: [Maestro](https://docs.maestro.dev) installed locally (`curl -fsSL "https://get.maestro.mobile.dev" | bash`, needs Java 17+) and an iOS simulator or Android emulator.

## Scripts (run from the repository root)

| Command                              | What it does                                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm install`                       | Install all workspaces (hoisted `node_modules`, see DECISIONS.md D-20)                                                                                             |
| `pnpm dev` / `dev:web`               | Next.js dev server on http://localhost:3000                                                                                                                        |
| `pnpm dev:mobile`                    | Expo dev server (Metro, default port 8081; add `-- --port 8090` if 8081 is busy)                                                                                   |
| `pnpm build:web`                     | Production build of the web app (`next build`)                                                                                                                     |
| `pnpm build:mobile`                  | Exports iOS and Android JS bundles to `apps/mobile/dist` (`expo export`)                                                                                           |
| `pnpm build`                         | Both builds                                                                                                                                                        |
| `pnpm typecheck`                     | `tsc --noEmit` in every workspace (web runs `next typegen`, mobile regenerates typed routes first)                                                                 |
| `pnpm lint`                          | ESLint in every workspace (each app uses its own config)                                                                                                           |
| `pnpm test`                          | Vitest (packages and web), then Jest (mobile). `test:packages` / `test:mobile` run one side                                                                        |
| `pnpm test:e2e`                      | Maestro flows in `apps/mobile/.maestro` (needs Maestro, a running app and `MAESTRO_APP_ID`)                                                                        |
| `pnpm format`                        | Prettier write. `pnpm format:check` only checks.                                                                                                                   |
| `pnpm quality`                       | typecheck, lint, test and format check: run before every commit (`pnpm check` is an alias)                                                                         |
| `pnpm doctor:mobile`                 | `expo-doctor` health checks for the Expo project                                                                                                                   |
| `pnpm db:setup`                      | Apply migrations, then seed development data (`db:migrate` + `db:seed`)                                                                                            |
| `pnpm db:migrate`                    | Apply pending migrations (refuses production unless `MIGRATE_ALLOW_PRODUCTION=true`)                                                                               |
| `pnpm db:seed`                       | Development accounts and sample data; skips if already seeded; refuses production                                                                                  |
| `pnpm db:generate`                   | Generate a SQL migration after a schema change (review it before committing; DATABASE.md §5)                                                                       |
| `pnpm db:app-role`                   | Neon only: create the `app_runtime` role, set a random password and pipe its pooled URL into `vercel env add DATABASE_URL` (DEPLOYMENT.md §2.1)                    |
| `pnpm admin:bootstrap`               | `--email <address>`: make a registered, confirmed account the first admin; refused once any admin exists (production also needs `BOOTSTRAP_ALLOW_PRODUCTION=true`) |
| `pnpm --filter web env:check <file>` | Check an env file (for example one pulled from Vercel) against the production rules without printing values                                                        |

Workspace-specific: `pnpm --filter web <script>`, `pnpm --filter mobile <script>`.

## Environment variables

Each app validates its variables at startup and fails with a clear message naming the bad
variable (never its value).

| App    | Files                                                                                   | Public prefix  |
| ------ | --------------------------------------------------------------------------------------- | -------------- |
| web    | `apps/web/.env.local` → `src/env/client.ts` (public), `src/env/server.ts` (server-only) | `NEXT_PUBLIC_` |
| mobile | `apps/mobile/.env.local` → `src/env.ts`                                                 | `EXPO_PUBLIC_` |

- Copy the `.env.example` next to each app. `.env*` files other than `.env.example` are git-ignored.
- Public variables are bundled into the browser or app binary. **Never put secrets in a public variable.**
- Use only test or development credentials locally. Production values live in Vercel and EAS secret stores.
- Adding a variable: add it to the schema **and** to `runtimeEnv` (bundlers inline public values only when referenced literally), then to `.env.example`.

### Brand

The Drona Yoga values are in each app's `.env.example`. Web reads `NEXT_PUBLIC_BRAND_NAME`, `_LOGO`,
`_PRIMARY_COLOR`, `_SECONDARY_COLOR`, `_ACCENT_COLOR`, `_BACKGROUND_COLOR`, `_TEXT_COLOR`,
`_MUTED_TEXT_COLOR`, `_SUCCESS_COLOR`, `_DANGER_COLOR`, `_FONT`, `_HEADING_FONT` and `_TAGLINE`; mobile
reads the `EXPO_PUBLIC_BRAND_*` equivalents. Text colours are adjusted to reach WCAG AA where needed;
use `text-primary-strong` (web) or `colors.primaryStrong` (mobile) for brand-coloured text and icons,
and `primary` only for fills (DECISIONS.md D-26). Quote hex values in `.env` files (`"#FC8019"`): dotenv reads an unquoted `#` as a comment, and a guard test (`apps/web/src/env/env-example.test.ts`) checks both examples. Unset values fall back to the placeholders in
`packages/design-tokens/src/brand.ts`. Put real logo files in `apps/web/public/brand/` and replace
`apps/mobile/assets/*` (app icons and splash). Before release, run `auditContrast(buildTheme(brand))`
from `@repo/design-tokens` to confirm the brand colours meet WCAG AA.

### Mobile → local API

`EXPO_PUBLIC_API_URL` must point at the web app: `http://localhost:3000` (iOS simulator),
`http://10.0.2.2:3000` (Android emulator) or `http://<LAN-IP>:3000` (physical device).

## Database and sign-in (local)

First run, with the dev server **stopped** (PGlite allows one process per data folder):

```bash
pnpm db:setup
pnpm dev:web
```

This creates a PGlite database in `apps/web/.data/dev-db` (git-ignored), applies the migrations and
seeds it. To start over, stop the dev server and delete `apps/web/.data`; never do that to a shared
database. To use a Neon development branch instead, set `DATABASE_URL` (pooled) and
`DATABASE_URL_UNPOOLED` (direct) in `apps/web/.env.local`, then run `pnpm db:setup`.

`BETTER_AUTH_SECRET` (at least 32 random characters, `openssl rand -base64 32`) is required in
`apps/web/.env.local`. Without `RESEND_API_KEY` and `EMAIL_FROM`, development prints verification and
reset emails, including their links, to the dev server console.

Seeded accounts (all `@drona-yoga.test`, email already confirmed):

| Role        | Emails                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------- |
| Admin       | `admin@drona-yoga.test`                                                                           |
| Instructors | `meera.iyer@…`, `arjun.menon@…`                                                                   |
| Students    | `ananya.rao@…`, `rahul.verma@…`, `kavya.nair@…`, `vikram.shah@…`, `sneha.patil@…`, `imran.khan@…` |

They share one development-only password: the `SEED_PASSWORD` constant in
`packages/core/src/seed/development.ts`. The seed refuses to run in production, so it never exists
there.

Each role has one area: `/student`, `/instructor` or `/admin`. Opening another role's area gives a
404; opening one while signed out redirects to `/login`. Batches and group chat use live data
(Phase 3); the other pages still show development data (the "Sample content" banner) until each
feature's backend ships.

Seeded batches: **Morning Hatha Flow** (Meera; Ananya, Rahul, Kavya, Vikram) and **Evening
Vinyasa** (Arjun; Kavya, Vikram, Sneha, Imran). Vikram and Imran have no active subscription, so
their groups are locked (`SUBSCRIPTION_REQUIRED`). Sneha isn't in Morning Hatha Flow, so she gets
`404` there. Together they cover the access rules.

Chat attachments are written to `LOCAL_UPLOADS_DIR` (default `apps/web/.data/uploads`). The
session-generation job runs only when `CRON_SECRET` is set; locally, creating a schedule generates
its first 28 days at once, and you can call the job by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/v1/internal/cron/generate-sessions
```

## Live classes (local)

Classes need a LiveKit server. Without the three `LIVEKIT_` variables the classroom answers
`503` and the lobby says live classes aren't available.

1. **LiveKit Cloud (recommended):** create a project, then put `LIVEKIT_URL` (`wss://…`),
   `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in `apps/web/.env.local` yourself (never in chat),
   and restart `pnpm dev:web`.
2. **Webhooks (attendance, room end, recording status):** LiveKit must reach
   `<public URL>/api/v1/webhooks/livekit`. Locally, run a tunnel (for example
   `cloudflared tunnel --url http://localhost:3000`) and set that URL as the project webhook in
   LiveKit Cloud. Without webhooks, classes still work, but attendance only counts people still
   connected when the host ends the class.
3. **Recording (Premium):** set the `RECORDING_S3_*` variables to a private R2 bucket and a key
   scoped to it. Without them the Record button stays hidden.
4. Apply the Phase 4 migrations (`pnpm db:migrate` with the dev server stopped).

Trying it: sign in as an instructor (Meera, Morning Hatha Flow) in one browser and a student in
another (Rahul has Interactive, Kavya Premium, Ananya base only, Vikram none). Classes open 15
minutes before their start; the instructor starts from **Schedule**, students join from **Classes**.
To get a class today, add a schedule rule on the batch page or change a session's start time in
the local database. Seeded batches use Regular (Morning) and Interactive (Evening) modes; set a
schedule's mode to Premium to try recording and screen-share grants.

Scheduled jobs: `close-classes` ends classes left running 30 minutes past their end:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/v1/internal/cron/close-classes
```

The mobile app doesn't have the live room yet (it needs an Expo development build; see ROADMAP
Phase 4).

## Payments (local, Razorpay Test Mode)

Without the three `RAZORPAY_` variables, plans and membership pages work but checkout answers
`503`. **Use Test Mode only**: the app refuses `rzp_live_` keys unless `APP_ENV=production`.

1. In the Razorpay dashboard, switch to **Test Mode** and generate API keys. Put
   `RAZORPAY_KEY_ID` (`rzp_test_…`) and `RAZORPAY_KEY_SECRET` in `apps/web/.env.local` yourself
   (never in chat). If your `.env.local` still has a commented `NEXT_PUBLIC_RAZORPAY_KEY_ID` line
   from the old template, delete it: the key id is server-side now.
2. **Webhook:** Razorpay must reach `<public URL>/api/v1/webhooks/razorpay`. Run a tunnel (for
   example `cloudflared tunnel --url http://localhost:3000`), add a Test Mode webhook with that URL,
   choose a secret and put it in `RAZORPAY_WEBHOOK_SECRET`. Enable `payment.authorized`,
   `payment.captured`, `payment.failed`, `order.paid`, `refund.processed` and `payment.refunded`.
3. **Capture:** turn on automatic capture in the dashboard (Payment Capture settings). The app also
   captures `authorized` payments itself for the stored amount, so either setting works.
4. Apply the Phase 5 migrations: stop `pnpm dev:web`, run `pnpm db:migrate`, and restart. A
   **new** local database gets the Annual plan and the Recorded Class Access and Additional
   Coaching add-ons from the seed. The seed skips a database that already has data, so on an
   existing one add them in **Admin → Plans** and **Admin → Add-ons** (Annual: 12 months, ₹13,999,
   live classes and recordings; Recorded Class Access ₹299/month; Additional Coaching
   ₹1,499/month).
5. Restart `pnpm dev:web` after changing `.env.local`.

Trying it: sign in as a student, open **Membership**, choose a plan and pay with Razorpay's test
methods (the dashboard lists test cards and test UPI ids such as `success@razorpay` and
`failure@razorpay`). Also try: closing Checkout (the payment becomes cancelled), a failing UPI id,
a renewal while a plan is active (it starts at the current end), an add-on alone (pro-rated),
and a full and a partial refund from the dashboard (full revokes access; partial appears under
**Admin → Payments → Needs review**). Admins manage plans, add-ons, payments and subscriptions
from the admin area.

Scheduled job: `billing` expires plans, re-checks orders whose webhook never arrived and closes
abandoned checkouts:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/v1/internal/cron/billing
```

## Mobile app

- Routes live in `apps/mobile/src/app` (Expo Router, typed routes). Features live in `src/features/<feature>` (screens' logic, hooks, feature components); the shared component kit is `src/components/ui`.
- Typed routes are generated into `.expo/types` by `pnpm --filter mobile typegen` (`expo customize tsconfig.json`, no Metro needed). `typecheck` runs it first.
- Tests: `*.test.ts(x)` next to the code, Jest + jest-expo + React Native Testing Library 14 (`render` is async: `await render(...)`; query with `screen.getByRole`/`getByLabelText`). Mock `@/lib/api` rather than `fetch`.
- `/dev/components` is a development-only component gallery (redirects outside `__DEV__`).
- **Development build, not Expo Go.** LiveKit (WebRTC) and Razorpay Checkout are native modules
  (DECISIONS.md D-46), so the app runs in a development build that includes them. Expo Go still
  opens the JavaScript but the classroom and checkout fail there.
  - Android (emulator or device): `pnpm dev:web`, then from `apps/mobile`
    `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ANDROID_HOME="$HOME/Library/Android/sdk" pnpm exec expo run:android --port 8090`
    (generates `android/`, builds, installs and starts Metro). Use `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000` for the emulator.
  - iOS (simulator or device): needs Xcode and CocoaPods (`brew install cocoapods`), then
    `pnpm exec expo run:ios --port 8090` (add `--device` for a connected iPhone; signing needs an
    Apple Developer team in Xcode).
  - Or build in the cloud with EAS (`npm i -g eas-cli`, `eas login`, `eas init`, then
    `eas build --profile development --platform android|ios`; `development-simulator` for the iOS
    simulator). Put `EAS_PROJECT_ID` in `.env.local`. `expo prebuild` rewrites the `android`/`ios`
    scripts in `package.json`; don't commit that change. The generated `android/` and `ios/` folders
    are git-ignored.
- **Push notifications** need a physical device, an EAS project (`EAS_PROJECT_ID`) and, on the
  server, `EXPO_PUSH_ENABLED=true` (plus `EXPO_ACCESS_TOKEN` only if enhanced push security is on).
  Simulators and emulators register nothing and show "unavailable"; the in-app inbox works anywhere.
  For iOS, EAS manages the APNs key on the first build; for Android, upload the FCM v1 service account
  key to EAS (`eas credentials`).
- **Deep links:** universal links and app links need the app's https origin in
  `EXPO_PUBLIC_API_URL`, and on the web server `APPLE_TEAM_ID`, `MOBILE_IOS_BUNDLE_ID`,
  `MOBILE_ANDROID_PACKAGE` and `MOBILE_ANDROID_CERT_SHA256` (the release signing certificate), so
  `/.well-known/*` serves the association files. Locally, test the mapping with the custom scheme:
  `xcrun simctl openurl booted "yogaclassroom://classes/<id>"` or
  `adb shell am start -a android.intent.action.VIEW -d "yogaclassroom://membership"`.
- **Payments in the app** use Razorpay Test Mode like the web (the server's keys; the app receives
  only the public key id). Test cards and UPI ids are in Razorpay's docs. `EXPO_PUBLIC_IN_APP_CHECKOUT=off`
  builds without the purchase screens (D-10).
- **Live classes in the app** need LiveKit credentials on the server (see "Live classes (local)").
  A simulator has no camera; the Android emulator can use the Mac's webcam (AVD settings).
- The session token is kept in `expo-secure-store`. Photos come from `expo-image-picker`, documents
  from `expo-document-picker`; documents open in Quick Look (iOS) or the system viewer after
  downloading to the app cache with the bearer header (`expo-file-system`).
- Group chat updates by long polling (DECISIONS.md D-36) and pauses while the app is in the
  background.
- Maestro: start the app on a simulator or emulator, run `pnpm dev:web` for the API, then `MAESTRO_APP_ID=<bundle id> MAESTRO_SEED_PASSWORD=<seed password> pnpm test:e2e` (Maestro reads only `MAESTRO_`-prefixed shell variables). The flows read the password from the environment so it's never committed. CI does not run Maestro yet (it needs a device).

## Conventions

- Shared logic lives in `packages/*`. Apps contain UI and wiring only. The mobile app never re-implements backend rules; it calls `/api/v1` through `@repo/api-client`.
- Every API response uses the contracts envelopes: `{ data }`, or `{ error: { code, message, requestId } }`.
- Components use semantic theme classes (`bg-primary`, `text-muted-foreground`), never hex colours.
- shadcn/ui components are added with `pnpm dlx shadcn@latest add <name>` from `apps/web`, then formatted with `pnpm format`.

## Verified in Phase 0

| Check                              | Result                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm typecheck`                   | All 6 workspaces pass                                                            |
| `pnpm lint`                        | All 6 workspaces pass                                                            |
| `pnpm test`                        | 5 files, 32 tests pass                                                           |
| `pnpm format:check`                | Pass                                                                             |
| `pnpm build:web`                   | Pass. `/` static, `/api/v1/health` dynamic                                       |
| `pnpm build:mobile`                | Pass. iOS and Android Hermes bundles exported                                    |
| `expo-doctor`                      | 20/20 checks pass                                                                |
| Web dev server                     | `/api/v1/health` 200 with envelope, request id echoed, security headers          |
| Browser check                      | Home page renders with env brand, "Check API health" succeeds, no console errors |
| Invalid env (`…PRIMARY_COLOR=red`) | Build fails, naming the variable                                                 |
| Expo dev server                    | Serves iOS and Android dev bundles containing the home screen                    |

Not yet verified: running the app on a physical device or simulator, CI (no git remote yet).

## Verified in Phase 2, step 1 (2026-12-08)

| Check                                 | Result                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm quality`                        | Pass: typecheck and lint in 6 workspaces, Vitest 7 files / 48 tests, Jest 5 suites / 18 tests, Prettier |
| `pnpm build:web`, `pnpm build:mobile` | Pass with the Drona env, and without any `.env.local` (as in CI)                                        |
| `pnpm doctor:mobile`                  | Expo Doctor 20/20                                                                                       |
| Browser check (web, Drona env)        | Orange theme applied; `--primary #fc8019`, `--primary-foreground #242424`, `--primary-strong #aa5814`   |
| Mobile bundle                         | Contains the Drona name and colours                                                                     |
| Maestro smoke flow                    | **Not run**: the Maestro CLI is not installed on this machine                                           |
| GitHub Actions CI                     | **Not run**: the repository has no commits or remote yet                                                |
| App on a simulator or device          | **Not run**: needs Xcode / Android Studio (or a development build)                                      |

## Verified in Phase 2, step 2 (2026-12-08)

| Check                                | Result                                                                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm quality`                       | Pass: typecheck and lint in 8 workspaces, Vitest 14 files / 125 tests (41 core, 9 database, 13 HTTP route tests), Jest 5 suites / 18 tests, Prettier |
| `pnpm build:web`                     | Pass with the local env and with `APP_ENV=production`; role pages are partial prerenders, the session check streams per request                      |
| `pnpm build:mobile`                  | Pass                                                                                                                                                 |
| `pnpm db:setup` on PGlite            | Migrations applied, 9 accounts seeded; a second run reports the data is already present                                                              |
| Browser: sign-in per role            | Student, admin: correct area; other areas 404; signed-out visits redirect to `/login?next=…`; `next` into another role's area is ignored             |
| Browser: register → verify → sign in | Neutral "check your email"; sign-in before confirming gives `EMAIL_NOT_VERIFIED`; console link confirms; sign-in works                               |
| Browser: forgot → reset              | Console link; new password works, old one fails, the link can't be reused                                                                            |
| Browser: sign-out                    | Session ends; role areas redirect to login                                                                                                           |
| Migrations on Neon                   | **Not run**: needs a Neon development branch URL                                                                                                     |
| Real email delivery (Resend)         | **Not run**: needs a Resend key and verified domain                                                                                                  |

## Verified in Phase 3 (2026-12-08)

| Check                                  | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm quality`                         | Pass: typecheck and lint in every workspace, Vitest 20 files / 187 tests (including 20 group-service, 6 storage and 11 batch/group HTTP tests), Jest 9 suites / 28 tests, Prettier                                                                                                                                                                                                                                                                                                                  |
| `pnpm build:web`, `pnpm build:mobile`  | Pass (iOS and Android bundles exported)                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Bundle scan                            | No secret variable names, auth secret or seed password in `.next/static` or the mobile export; no `core`, Drizzle or PGlite code in the mobile bundle                                                                                                                                                                                                                                                                                                                                               |
| `pnpm audit --prod`                    | 3 moderate advisories, build tooling only: `esbuild` (via `drizzle-kit`) and two in `minimatch` (Expo tooling). Not in the deployed app                                                                                                                                                                                                                                                                                                                                                             |
| Migrations `0002`, `0003`              | Applied to the local PGlite database and in every test run (fresh database, applied twice)                                                                                                                                                                                                                                                                                                                                                                                                          |
| Browser (web), several accounts        | Admin created a batch, assigned lead and assistant instructors, activated it, enrolled two students, added a Mon/Wed/Fri rule (12 sessions), history shows each action. Instructor chat: live message from another account, image and PDF upload, HTML disguised as PNG refused                                                                                                                                                                                                                     |
| iOS simulator (Expo Go), iPhone 17 Pro | Student: sign-in, unread badge after an instructor's post, history with photo and PDF, a message posted from another account and a photo arriving live, sending from the phone, moderator removal appearing live, PDF opens in Quick Look, group info without moderation controls, sign-out. Lapsed student: both groups locked, chat shows "A subscription is needed". Instructor: announcement form, Mute only on students, mute and unmute (server refuses the muted student's post), batch list |
| Server-side access (curl)              | Lapsed student: `403 SUBSCRIPTION_REQUIRED` on messages and attachments. Non-member: `404` on both                                                                                                                                                                                                                                                                                                                                                                                                  |
| Android emulator                       | **Not run** in this session                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Maestro flows                          | **Not run**: Maestro isn't installed here, and CI doesn't run it                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Production storage, Vercel Cron, Neon  | **Not run**: need R2, a Vercel project and a Neon branch                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Notes from the simulator run: emoji rendered as empty boxes in this iOS 26.3 simulator runtime even
though the stored text is correct and the font is present (a simulator rendering issue; check on a
device). Typing quickly into the next field sometimes lands in the previous one in the simulator;
this is input timing, not app behaviour.

## Verified in Phase 4 (2026-12-08)

| Check                                              | Result                                                                                                                                                                                                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm quality`                                     | Pass: typecheck and lint in every workspace, Vitest 23 files / 248 tests (25 permission-matrix and attendance tests, 27 classroom-service tests against the real SDK's token signing and webhook verification, 9 classroom HTTP tests), Jest 9 suites / 28 tests, Prettier |
| `pnpm build:web`                                   | Pass                                                                                                                                                                                                                                                                       |
| Bundle scan                                        | No `LIVEKIT_API_SECRET`, `LIVEKIT_API_KEY`, `RECORDING_S3_*`, auth or cron secret names, and no `livekit-server-sdk` classes (`WebhookReceiver`, `RoomServiceClient`, `EgressClient`) in `.next/static`                                                                    |
| `pnpm audit --prod`                                | Same 3 moderate build-tool advisories as Phase 3; nothing from the LiveKit packages                                                                                                                                                                                        |
| `pnpm build:mobile`                                | Pass (iOS and Android bundles)                                                                                                                                                                                                                                             |
| Flaky tests fixed                                  | Two rate-limit tests (sign-in, group posting) failed when their attempts crossed a minute boundary; they now pin the clock mid-minute                                                                                                                                      |
| Migrations `0004`, `0005`                          | Applied in every test run (fresh PGlite database, applied twice)                                                                                                                                                                                                           |
| Real audio and video, several browsers and devices | **Not run.** No LiveKit Cloud credentials are configured, and installing a local LiveKit server needs your approval. This is the main open item of the phase                                                                                                               |
| Webhooks from LiveKit, Egress recording            | **Not run** against a real LiveKit (covered by signed-payload tests only)                                                                                                                                                                                                  |
| Mobile classroom                                   | **Not built** (needs a development build, your decision)                                                                                                                                                                                                                   |
| Maestro flows                                      | **Not run**: Maestro isn't installed here, and CI doesn't run it                                                                                                                                                                                                           |

## Verified in Phase 5 (2026-12-08)

| Check                                                                   | Result                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm quality`                                                          | Pass: typecheck and lint in every workspace, Vitest 26 files / 301 tests (15 pricing tests, 31 billing-service tests against an in-memory Razorpay gateway that signs like Razorpay, 7 billing HTTP tests with `api.razorpay.com` stubbed), Jest 11 suites / 31 tests (3 new for the mobile membership and receipt screens), Prettier |
| `pnpm build:web`                                                        | Pass                                                                                                                                                                                                                                                                                                                                  |
| `pnpm build:mobile`                                                     | Pass (iOS and Android bundles)                                                                                                                                                                                                                                                                                                        |
| Bundle scan                                                             | No `RAZORPAY_*`, `LIVEKIT_API_SECRET`, auth or cron secret names, no `rzp_` keys, no server billing code (`createRazorpayGateway`, `verifyWebhookSignature`, `api.razorpay.com/v1`) in `.next/static` or the Expo export; the configured server secret values don't appear either                                                     |
| `pnpm audit --prod`                                                     | Same 3 moderate build-tool advisories as Phase 4 (Expo tooling); no new dependencies in this phase                                                                                                                                                                                                                                    |
| Migrations `0006`, `0007`                                               | Applied in every test run (fresh PGlite database, applied twice); the migration safety test passes. **Not yet applied to your local development database**                                                                                                                                                                            |
| Razorpay Test Mode purchase, webhook through a tunnel, dashboard refund | **Not run.** No Test Mode keys are configured. This is the main open item of the phase                                                                                                                                                                                                                                                |
| Maestro flows                                                           | **Not run**: Maestro isn't installed here, and CI doesn't run it                                                                                                                                                                                                                                                                      |

## Verified in Phase 6 (2026-12-08)

| Check                                                                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm quality`                                                           | Pass: typecheck and lint in every workspace, Vitest 28 files / 319 tests, Jest 16 suites / 77 tests (deep-link allow-list, push registration, sign-out order, checkout flow, payment polling, classroom lobby and exits, stage layout), Prettier                                                                                                                                                                                                                                                                 |
| `pnpm build:web`                                                         | Pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `pnpm build:mobile`                                                      | Pass (iOS and Android Hermes bundles)                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Bundle scan                                                              | No `rzp_` keys, server secret names or values, database URLs or private keys in the Expo export                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `pnpm audit --prod`                                                      | Same 3 moderate build-tool advisories as Phases 4 and 5 (`esbuild`, `minimatch` under Expo tooling); none from this phase's packages                                                                                                                                                                                                                                                                                                                                                                             |
| Android development build                                                | `expo prebuild` and Gradle `assembleDebug` pass; the APK runs on an Android emulator (API 36) against the local API through `adb reverse`                                                                                                                                                                                                                                                                                                                                                                        |
| On the emulator                                                          | Sign-in, Home, Classes, class lobby (polls until the class opens), group chat (read, send, attachments, keyboard), Plans and add-on quotes (server priced; checkout refused cleanly with no Razorpay keys), Attendance, Notifications, Profile and Edit profile (keyboard), deep link `yogaclassroom://membership/plans`, sign-out and sign-in again                                                                                                                                                             |
| Fixed during the emulator pass                                           | The keyboard covered the group chat composer and the lower form fields: Android draws edge-to-edge, so the window no longer resizes. `Screen` and the group chat now pad for the keyboard on both platforms. Removed-message text was clipped (synthetic italic)                                                                                                                                                                                                                                                 |
| Membership tab on the emulator                                           | Pass after a one-off repair of the local database: its 5 receipts, written by an older seed, lacked payment line fields the contract requires (`refId`, `name`, `detail`). The missing fields were filled from the catalogue and each payment's own subscription items (amounts unchanged), in one transaction with the `payments_guard` trigger off only inside it, at your request. A backup was taken first; the trigger is enabled again (`tgenabled = 'O'`). Membership, payments and a receipt then loaded |
| Local development database                                               | Pending migrations `0004`–`0009` applied with `pnpm db:migrate` after review (additive only: no drops, deletes or renames). No seed was run                                                                                                                                                                                                                                                                                                                                                                      |
| iOS native build                                                         | **Not run**: CocoaPods and EAS CLI aren't installed here                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Physical Android and iOS devices                                         | **Not run.** Required before release (store builds through EAS)                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Push delivery, LiveKit media in a live room, Razorpay Test Mode checkout | **Not run**: they need an EAS project ID, LiveKit credentials and Razorpay Test Mode keys. The classroom chat sheet's keyboard handling on Android is unchecked for the same reason                                                                                                                                                                                                                                                                                                                              |
| Maestro flows                                                            | **Not run**: Maestro isn't installed here, and CI doesn't run it                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Verified in Phase 8 (2026-12-09)

See [TEST-REPORT.md](TEST-REPORT.md): `pnpm quality` (Vitest 371, Jest 77), both builds, bundle
scan, audit, browser QA of every role with `UI_PREVIEW=false`, and local performance numbers.
Payments, live video, push, iOS and store builds, and Maestro were **not run** (KNOWN-ISSUES.md).

To try production behaviour locally, start the dev server with `UI_PREVIEW=false`: pages still on
development data then show not-found, as in production.

## Troubleshooting

- **`pnpm install` reports an unmet `eslint` peer.** Expected: some ESLint plugins have not widened their peer range to ESLint 10 yet. Lint runs cleanly (DECISIONS.md D-23).
- **A dependency is rejected by `minimumReleaseAge`.** pnpm refuses releases that are too new. Use an older version range rather than adding exclusions (D-24).
- **Metro port 8081 is busy.** Another React Native project may be running. Start with `pnpm dev:mobile -- --port 8090`.
- **Brand colours are ignored and placeholders appear.** The hex value is unquoted in `.env.local`; write `"#FC8019"`.
- **`pnpm --filter mobile doctor` prints pnpm's own doctor.** pnpm 12 has a built-in `doctor` command; use `pnpm doctor:mobile` (it calls `run doctor`).
- **`next dev` rewrites `apps/web/AGENTS.md`.** That file is managed by Next.js. Commit it as-is.
- **`PGlite` fails to open the database, or `db:setup` hangs.** The dev server is holding the data folder. Stop it, run the command, then start it again.
- **After editing `packages/core` or `packages/db`, the dev server behaves as before the change.** The wired services are kept for the life of the dev server process (so hot reloads don't open more database connections). Restart `pnpm dev:web`.
- **Mobile edits don't show up in the development build.** Metro started with `CI=1` doesn't watch files. Start it without `CI`.
- **The mobile Membership tab says "Something went wrong".** Receipts written by an older seed lack fields the payments contract requires, and the mobile client validates every response. `pnpm db:setup` won't fix it (the seed skips a seeded database). Seed a new, empty database instead. Repairing the rows in place means switching off the `payments_guard` trigger (D-45), so only do that on a local database, with a backup.
- **The app says `Set BETTER_AUTH_SECRET`.** Add it to `apps/web/.env.local` (see above).
