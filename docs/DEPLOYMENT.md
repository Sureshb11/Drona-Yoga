# Production Deployment

How the platform is deployed and how to deploy it again. Variables are described in
[ENVIRONMENT.md](ENVIRONMENT.md), backups in [BACKUP-RECOVERY.md](BACKUP-RECOVERY.md), and the
go-live sign-off in [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).

Secrets are entered by the account owner in each provider's dashboard or in Vercel/EAS. They are
never pasted into chat, committed, or put in `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` variables.

## 1. Topology

| Piece                   | Service                                      | Region / notes                                                                                           |
| ----------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Web app, REST API, cron | Vercel (Next.js 16), project root `apps/web` | Functions in `sin1` (Singapore), set in `apps/web/vercel.json`                                           |
| Database                | Neon Postgres                                | `sin1` (Singapore, AWS ap-southeast-1) through the Vercel Neon integration, next to the functions (D-56) |
| Live video              | LiveKit Cloud                                | Webhook → `/api/v1/webhooks/livekit`                                                                     |
| Payments                | Razorpay (live mode)                         | Webhook → `/api/v1/webhooks/razorpay`                                                                    |
| Email                   | Resend                                       | Verified sending domain                                                                                  |
| Private files           | Cloudflare R2 (S3 API)                       | Two private buckets: chat attachments, class recordings                                                  |
| Error monitoring        | Sentry                                       | Two projects: web (`@sentry/nextjs`) and mobile (`@sentry/react-native`)                                 |
| Mobile builds           | Expo EAS                                     | Profiles in `apps/mobile/eas.json`                                                                       |
| Domain and HTTPS        | Vercel domains                               | Automatic certificates; HSTS and HTTPS redirect are set by the app and Vercel                            |

**Vercel plan:** the cron schedules run every 5, 10 and 15 minutes, which needs **Vercel Pro**
(Hobby allows daily crons only and is for non-commercial use). On Hobby the crons would fail to
deploy.

## 2. One-time setup

Done in this order. Each step lists who does it: **you** (the account owner: secrets, payment
methods, legal acceptance) or **Claude** (CLI commands, after you approve each production step).

### 2.1 Neon (database)

1. **You:** in Vercel → Storage, create a Neon database in region **sin1**, Postgres 17, with
   Managed Auth off. Connect it to **one** environment only (preview and production each get
   their own database) and set the environment-variable **prefix** to `NEON` (so it adds
   `NEON_DATABASE_URL` and friends; the app's own `DATABASE_URL` is the `app_runtime` URL from
   step 3, not the owner URL the integration provides). Turn on point-in-time restore for at
   least 7 days (Launch plan or above; see BACKUP-RECOVERY.md).
2. **You (in your terminal):** apply the migrations with the owner role's **direct** (unpooled)
   connection string from the Neon console. It is read without being shown or kept in history:

   ```bash
   read -rs "DATABASE_URL_UNPOOLED?Owner unpooled URL: " && export DATABASE_URL_UNPOOLED && APP_ENV=production MIGRATE_ALLOW_PRODUCTION=true pnpm db:migrate; unset DATABASE_URL_UNPOOLED
   ```

   (For the preview database use `APP_ENV=preview` and drop `MIGRATE_ALLOW_PRODUCTION`.)

3. **You (in your terminal):** create the least-privilege runtime role and set the app's
   `DATABASE_URL` in one step. `pnpm db:app-role` applies `packages/db/sql/app-role.sql` as the
   owner (`app_runtime`: no DDL, no `DELETE`/`TRUNCATE` on financial, attendance, membership and
   audit tables), gives the role a random password, checks the grants, signs in through the
   pooler, and writes the pooled URL only into the pipe (it refuses to print it):

   ```bash
   read -rs "DATABASE_URL_UNPOOLED?Owner unpooled URL: " && export DATABASE_URL_UNPOOLED && pnpm -s db:app-role | vercel env add DATABASE_URL --environment preview --sensitive --yes; unset DATABASE_URL_UNPOOLED
   ```

   For production add `APP_ENV=production ROLE_ALLOW_PRODUCTION=true` and use
   `--environment production`. Running it again rotates the password.

4. The owner URL is used only for migrations and this step. It is never the app's
   `DATABASE_URL`.

### 2.2 Vercel (web app)

1. **You:** `vercel login` (CLI), and create or link the project. Settings: Root Directory
   `apps/web`, Framework Next.js, Node.js **26.x** (the same as CI, via `.nvmrc`), Install command
   left default (pnpm is picked up from `packageManager` in the root `package.json`; if Vercel
   uses another pnpm, set `ENABLE_EXPERIMENTAL_COREPACK=1`). Set **Functions → Default Region**
   to `sin1`: the project setting wins over `regions` in `vercel.json` (seen on the preview,
   which ran in `iad1` until it was changed).
2. **You:** add the production variables (ENVIRONMENT.md, "Web (Vercel)"). Mark every secret as
   **Sensitive**.
3. **Claude:** check them without printing values:

   ```bash
   vercel env pull .env.production.check --environment=production
   pnpm --filter web env:check .env.production.check
   rm .env.production.check
   ```

   The same check runs when the server starts in production (`assertProductionConfig`): missing
   or test-mode values stop the app instead of half-working.

### 2.3 Domain and HTTPS

1. **You:** add the domain in Vercel → Domains and create the DNS records it shows (apex `A` or
   `ALIAS`, `www` `CNAME`). Vercel issues and renews the certificate.
2. Set `NEXT_PUBLIC_APP_URL=https://<domain>`. The config check rejects `http://` and localhost.
3. The app sends `Strict-Transport-Security`, and the enforced CSP adds
   `upgrade-insecure-requests` in production.

### 2.4 Email (Resend)

1. **You:** add and verify the sending domain in Resend (SPF, DKIM and the return-path records),
   then create an API key with "sending access" only.
2. Set `RESEND_API_KEY` and `EMAIL_FROM` (for example `Drona Yoga <noreply@<domain>>`).

### 2.5 LiveKit Cloud

1. **You:** create a production LiveKit Cloud project and an API key.
2. Set `LIVEKIT_URL` (`wss://…`), `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`.
3. **You:** in the project settings, add the webhook `https://<domain>/api/v1/webhooks/livekit`.
   The API key signs it; the route rejects anything unsigned.

### 2.6 Razorpay (live mode)

1. **You:** complete Razorpay KYC and activation, switch to **Live Mode** and generate keys.
2. Set `RAZORPAY_KEY_ID` (`rzp_live_…`; the config check refuses `rzp_test_` in production),
   `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`.
3. **You:** add the live webhook `https://<domain>/api/v1/webhooks/razorpay` with the same secret
   and the events `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`,
   `refund.processed`, `refund.failed` and `payment.refunded`.
4. Turn on automatic capture (the app also captures authorized payments for the stored amount).

### 2.7 Private file storage (Cloudflare R2)

1. **You:** create two **private** buckets (no public access, no custom public domain): one for
   chat attachments, one for class recordings.
2. **You:** create one R2 API token per bucket with "Object Read & Write" on that bucket only.
3. Set `STORAGE_S3_*` (attachments) and `RECORDING_S3_*` (recordings). The endpoint is
   `https://<account id>.r2.cloudflarestorage.com`, region `auto`. Files are only ever served
   through the API after an access check; buckets are never public.

### 2.8 Sentry

1. **You:** create a Sentry organization with a web project and a mobile project. In the
   organization's settings, keep "Data Scrubber" and "Use Default Scrubbers" on.
2. Set `NEXT_PUBLIC_SENTRY_DSN` (a DSN is public by design), and for source-map upload at build
   time `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN` (Sensitive).
3. The SDKs send no IP addresses, cookies, request bodies, query strings, screenshots or
   replays (D-50); `beforeSend` scrubs tokens and signatures from URLs.
4. Add alerts: any new issue tagged `area:razorpay-webhook` or `area:cron`, and an uptime check on
   `https://<domain>/api/v1/health/ready` every minute.

### 2.9 First admin

The production database starts empty. After the first deploy:

1. **You:** register at `https://<domain>/register` with the owner's email and confirm it.
2. **Claude** (with your approval), using the owner database URL:

   ```bash
   APP_ENV=production BOOTSTRAP_ALLOW_PRODUCTION=true DATABASE_URL_UNPOOLED='<owner, unpooled>' pnpm admin:bootstrap --email <owner email>
   ```

   It refuses if any active admin already exists, never creates accounts or passwords, and writes
   an audit entry. Later admins and instructors are granted in the app.

3. **You:** in the admin area, create the plans and add-ons (prices in rupees; stored in paise),
   then the batches. The development seed never runs in production.

### 2.10 Mobile (EAS)

1. **You:** `eas login`, create the EAS project, and set `EAS_PROJECT_ID`, `EXPO_OWNER`, the final
   bundle id and package, and the production `EXPO_PUBLIC_*` values in the EAS `production`
   environment (ENVIRONMENT.md, "Mobile (EAS)").
2. Set `APPLE_TEAM_ID`, `MOBILE_IOS_BUNDLE_ID`, `MOBILE_ANDROID_PACKAGE` and
   `MOBILE_ANDROID_CERT_SHA256` on Vercel, so the web app serves the universal-link and App Links
   files.
3. `eas build --profile production --platform all`, then submit. Store listing, privacy labels and
   review are in RELEASE-CHECKLIST.md.

### 2.11 Protected preview (test before production)

Used to test payments (Razorpay **Test Mode**) and live video before the production domain exists
(D-53). The preview has its own Neon branch or project and its own keys; it never uses
production data or live Razorpay keys (the app refuses `rzp_live_` outside `APP_ENV=production`).

- Deploy with `pnpm deploy:preview`. It builds from a temporary copy without the crons in
  `apps/web/vercel.json`, because Vercel Hobby refuses sub-daily crons on every deployment and
  previews don't run crons anyway. It refuses to upload `.env*`, `.data`, keys or certificates.
- Stable address: `vercel alias set <deployment-url> drona-yoga-preview.vercel.app` after each
  deploy. `NEXT_PUBLIC_APP_URL` (preview) is that address, so email links and the CSRF check work.
- Preview settings: `APP_ENV=preview`, `UI_PREVIEW=false`, plus the same keys as production with
  test values. `BETTER_AUTH_SECRET` and `CRON_SECRET` are generated straight into Vercel.
- No Vercel login on the preview (D-58): the mobile app must reach the API, and webhooks can
  call it directly. The app's own sign-in protects all data, and preview pages send
  `X-Robots-Tag: noindex, nofollow`.
- Android test app for the preview: build it with `EXPO_PUBLIC_API_URL` set to the preview
  address and `EXPO_PUBLIC_IN_APP_CHECKOUT=off` (D-57), then `expo prebuild --platform android
--clean` and `./gradlew assembleRelease` in `apps/mobile/android` (signed with the debug key:
  for testing only, never for the Play Store). After a change in a shared package
  (`packages/*`) run `./gradlew :app:createBundleReleaseJsAndAssets --rerun assembleRelease`:
  Gradle only watches `apps/mobile` and otherwise reuses the old JavaScript bundle.

## 3. Every deploy

1. `pnpm quality`, `pnpm build:web` and `pnpm build:mobile` pass locally or in CI.
2. If the change includes a migration: review the SQL, apply it to a Neon **branch** of
   production first (`neonctl branches create --name pre-<release>`), run the app against it, then
   apply to `main` with `MIGRATE_ALLOW_PRODUCTION=true` **before** deploying code that needs it.
   Migrations are additive; destructive SQL fails the database tests.
3. `vercel deploy --prod` (or merge to the production branch if Git integration is on).
4. Smoke checks (below). If anything fails, roll back (section 4).

### Post-deploy smoke checks

| Check                   | How                                                                                                                                    | Expect                                                         |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Readiness               | `curl -s https://<domain>/api/v1/health/ready`                                                                                         | `200`, `checks.config` and `database` `ok`                     |
| Headers                 | `curl -sI https://<domain>/`                                                                                                           | HSTS, CSP, `X-Content-Type-Options`, no `x-powered-by`         |
| Client IP not spoofable | 6 failed sign-ins within a minute from one machine, each with a different (non-existent) email and a different `X-Forwarded-For` value | 6th answers `429` (5 per minute per IP; Vercel overwrites XFF) |
| Sign-up email           | Register a test address                                                                                                                | Email arrives from the verified domain                         |
| Role areas              | Sign in as admin, instructor, student                                                                                                  | Each lands in its area; other areas 404                        |
| Cron auth               | `curl -s -o /dev/null -w '%{http_code}' https://<domain>/api/v1/internal/cron/billing`                                                 | `404` without the secret                                       |
| Crons scheduled         | Vercel → Settings → Cron Jobs                                                                                                          | Four jobs listed, recent runs `200`                            |
| Sentry                  | Trigger a test error from a preview deployment, not production                                                                         | Issue appears, without cookies or IP                           |

## 4. Rollback

- **Code:** Vercel → Deployments → previous production deployment → "Instant Rollback" (or
  `vercel rollback <url>`). This doesn't touch the database.
- **Migrations:** migrations only add (tables, columns, indexes, triggers), so the previous code
  keeps working after a rollback. Don't write down-migrations against production; if a migration
  itself is wrong, restore to a branch (BACKUP-RECOVERY.md) and fix forward.
- **Payments:** never edit `payments` rows by hand. The `payments_guard` trigger makes amounts,
  orders and line items immutable, and `app_runtime` can't delete financial rows.
