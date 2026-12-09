# Environment Variables

Every variable each deployment reads, where it's set and whether it's secret. The schemas are the
source of truth: `apps/web/src/env/server.ts`, `apps/web/src/env/client.ts` and
`apps/mobile/src/env.ts` (Zod, validated at start-up). Local values go in
`apps/web/.env.local` and `apps/mobile/.env` (copied from the `.env.example` files, git-ignored).

Rules:

- **Secret** values are set by the account owner in Vercel (marked Sensitive) or EAS secrets.
  Never in chat, commits, or `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` names: those are compiled into
  browser and app bundles.
- **Public** values are visible to anyone who opens the site or app, by design.
- In production, the web server refuses to start with a missing or test-mode required value
  (`checkProductionConfig` in `apps/web/src/server/config-check.ts`). Check a Vercel environment
  without printing values: `pnpm --filter web env:check <pulled env file>` (DEPLOYMENT.md §2.2).

## Web (Vercel, project root `apps/web`)

### Required in production (start-up fails without them)

| Variable              | Secret | Value                                                                                  |
| --------------------- | ------ | -------------------------------------------------------------------------------------- |
| `APP_ENV`             | no     | `production`. Turns on the production config check and stricter defaults               |
| `NEXT_PUBLIC_APP_URL` | no     | `https://<domain>`. Email links, CSRF origin check, CSP. Not http, not localhost       |
| `DATABASE_URL`        | yes    | Neon **pooled** connection string for the `app_runtime` role (not the owner)           |
| `BETTER_AUTH_SECRET`  | yes    | 32+ random characters (`openssl rand -base64 48`). Changing it signs everyone out      |
| `RESEND_API_KEY`      | yes    | Resend key with sending access only                                                    |
| `EMAIL_FROM`          | no     | `Drona Yoga <noreply@<domain>>`, on the verified Resend domain                         |
| `CRON_SECRET`         | yes    | 32+ random characters. Vercel sends it as `Authorization: Bearer …` to the cron routes |
| `LIVEKIT_URL`         | no     | `wss://<project>.livekit.cloud`                                                        |
| `LIVEKIT_API_KEY`     | yes    | LiveKit API key (also verifies LiveKit webhooks)                                       |
| `LIVEKIT_API_SECRET`  | yes    | LiveKit API secret. Signs join tokens; never leaves the server                         |

### Online payments (optional for now, D-57)

Leave all three unset to run without online checkout: students see "contact us" and admins
activate memberships with grants. Setting only some of them fails start-up.

| Variable                  | Secret | Value                                                                                    |
| ------------------------- | ------ | ---------------------------------------------------------------------------------------- |
| `RAZORPAY_KEY_ID`         | no     | `rzp_live_…` (public by design: Checkout needs it). `rzp_test_` is refused in production |
| `RAZORPAY_KEY_SECRET`     | yes    | Live key secret (orders, payment lookups, capture, refunds)                              |
| `RAZORPAY_WEBHOOK_SECRET` | yes    | The secret entered on the live webhook                                                   |

### Recommended (warnings if missing)

| Variable                                                              | Secret | Value                                                                                                                            |
| --------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `STORAGE_S3_ENDPOINT`, `STORAGE_S3_BUCKET`                            | no     | R2 endpoint `https://<account>.r2.cloudflarestorage.com`, private bucket for chat attachments. Without them, attachments are off |
| `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY`            | yes    | R2 token scoped to that bucket                                                                                                   |
| `STORAGE_S3_REGION`                                                   | no     | `auto` (default)                                                                                                                 |
| `RECORDING_S3_ENDPOINT`, `RECORDING_S3_BUCKET`, `RECORDING_S3_REGION` | no     | Private bucket for Premium class recordings (LiveKit egress writes here)                                                         |
| `RECORDING_S3_ACCESS_KEY_ID`, `RECORDING_S3_SECRET_ACCESS_KEY`        | yes    | R2 token scoped to the recordings bucket                                                                                         |
| `NEXT_PUBLIC_SENTRY_DSN`                                              | no     | Sentry web project DSN. Without it, errors only reach the Vercel logs                                                            |
| `EXPO_PUSH_ENABLED`                                                   | no     | `true` to send push notifications                                                                                                |
| `EXPO_ACCESS_TOKEN`                                                   | yes    | Expo access token, if enhanced push security is on                                                                               |
| `APPLE_TEAM_ID`, `MOBILE_IOS_BUNDLE_ID`                               | no     | iOS universal links (`/.well-known/apple-app-site-association`)                                                                  |
| `MOBILE_ANDROID_PACKAGE`, `MOBILE_ANDROID_CERT_SHA256`                | no     | Android App Links (`/.well-known/assetlinks.json`), fingerprint from Play Console                                                |

### Build time only

| Variable                       | Secret | Value                                                                      |
| ------------------------------ | ------ | -------------------------------------------------------------------------- |
| `SENTRY_ORG`, `SENTRY_PROJECT` | no     | For source-map upload during `next build`                                  |
| `SENTRY_AUTH_TOKEN`            | yes    | Sentry token with `project:releases` scope. Without it, builds skip upload |
| `ENABLE_EXPERIMENTAL_COREPACK` | no     | `1` only if Vercel doesn't pick up `pnpm@12` from `packageManager`         |

### Brand (public, optional)

`NEXT_PUBLIC_BRAND_NAME`, `NEXT_PUBLIC_BRAND_LOGO` (path or https URL), `NEXT_PUBLIC_BRAND_TAGLINE`,
`NEXT_PUBLIC_SUPPORT_EMAIL`, the `NEXT_PUBLIC_BRAND_*_COLOR` values and `NEXT_PUBLIC_BRAND_FONT` /
`NEXT_PUBLIC_BRAND_HEADING_FONT`. Colours are checked against WCAG AA; a failing text colour gets a
derived contrast-safe variant. Without a logo the header shows a placeholder.

### Optional / defaults

| Variable                 | Default               | Notes                                                                                      |
| ------------------------ | --------------------- | ------------------------------------------------------------------------------------------ |
| `LOG_LEVEL`              | `info`                |                                                                                            |
| `APP_VERSION`            | Vercel commit SHA     | Shown by `/api/v1/health`                                                                  |
| `AUTH_TRUSTED_ORIGINS`   | none                  | Extra origins allowed to send cookie requests (comma-separated)                            |
| `UI_PREVIEW`             | on outside production | Must stay **unset or `false`** in production: it shows the pages still on development data |
| `NEXT_PUBLIC_VERCEL_ENV` | set by Vercel         | Sentry environment name in the browser                                                     |

Never set in production: `LOCAL_UPLOADS_DIR` (local disk storage, development only), a `pglite:`
`DATABASE_URL` (refused), `SEED_PASSWORD` (the seed refuses production anyway).

## Database scripts (run from a trusted machine, never set on Vercel)

| Variable                     | Used by                                   | Value                                             |
| ---------------------------- | ----------------------------------------- | ------------------------------------------------- |
| `DATABASE_URL_UNPOOLED`      | `pnpm db:migrate`, `pnpm admin:bootstrap` | Neon **owner** role, direct (unpooled) connection |
| `MIGRATE_ALLOW_PRODUCTION`   | `pnpm db:migrate`                         | `true` for a deliberate production migration      |
| `BOOTSTRAP_ALLOW_PRODUCTION` | `pnpm admin:bootstrap`                    | `true` for the one-time first-admin step          |

Put them in a temporary, git-ignored file or the shell for that one command, and delete them after.

## Mobile (EAS `production` environment)

Everything named `EXPO_PUBLIC_*` is compiled into the app and readable by anyone with the app.
The app holds **no** API keys or secrets: it talks only to `/api/v1` with the user's signed session
token (stored in the keychain/keystore).

| Variable                                                   | Secret | Value                                                            |
| ---------------------------------------------------------- | ------ | ---------------------------------------------------------------- |
| `EXPO_PUBLIC_API_URL`                                      | no     | `https://<domain>`                                               |
| `EXPO_PUBLIC_APP_ENV`                                      | no     | `production`                                                     |
| `EXPO_PUBLIC_SENTRY_DSN`                                   | no     | Sentry mobile project DSN                                        |
| `EXPO_PUBLIC_IN_APP_CHECKOUT`                              | no     | `on`, or `off` to remove purchase for store review (D-10)        |
| `EXPO_PUBLIC_BRAND_*`, `EXPO_PUBLIC_SUPPORT_EMAIL`         | no     | Same brand values as the web                                     |
| `EAS_PROJECT_ID`, `EXPO_OWNER`, `EXPO_SLUG`, `EXPO_SCHEME` | no     | EAS project; needed for push tokens and deep links               |
| `EXPO_IOS_BUNDLE_ID`, `EXPO_ANDROID_PACKAGE`               | no     | Final store identifiers (must match the web's `MOBILE_*` values) |
| `EXPO_IOS_BUILD_NUMBER`, `EXPO_ANDROID_VERSION_CODE`       | no     | Bumped per store build                                           |
| `SENTRY_ORG`, `SENTRY_MOBILE_PROJECT`                      | no     | Source-map upload                                                |
| `SENTRY_AUTH_TOKEN`                                        | yes    | EAS secret. Without it, the Sentry plugin skips upload           |
