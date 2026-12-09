# Release Checklist

Sign-off for the first production release (and a shorter list for later ones). Tick an item only
when it has actually been done or tested. Owner: **you** = account owner, **C** = Claude (with your
approval for anything that touches production).

## A. Decisions and content (you)

- [ ] Vercel plan chosen: **Pro** (crons every 5–15 minutes; commercial use).
- [ ] Open business decisions answered or defaults accepted: D-04, D-05, D-06, D-08, D-10, D-18, D-19.
- [ ] Real public-site content supplied: instructor bios and photos, programs, about copy
      (KNOWN-ISSUES B1). The fixture content must not go live.
- [ ] Logo, favicon, app icon and splash supplied (B2).
- [ ] Privacy policy, terms of service and refund policy pages written and linked (needed for
      Razorpay activation and both app stores).
- [ ] Support email chosen (`NEXT_PUBLIC_SUPPORT_EMAIL`, `EXPO_PUBLIC_SUPPORT_EMAIL`).

## B. Accounts and keys (you)

- [ ] Neon production database in `sin1` (separate from the preview database), connected to Production only, with a PITR window of 7+ days.
- [ ] Vercel project (root `apps/web`, Node 26.x, default function region `sin1`), domain added, DNS records set.
- [ ] Resend domain verified (SPF, DKIM), sending-only API key.
- [ ] LiveKit Cloud production project and key; webhook set to `/api/v1/webhooks/livekit`.
- [ ] Payments: **no online checkout at launch** (D-57). Admins grant memberships after a payment
      arrives outside the app; the grant reason records the UTR. (Razorpay later: KYC, live keys,
      live webhook with the 7 events, DEPLOYMENT.md §2.6.)
- [ ] Cloudflare R2: two private buckets, one scoped token each.
- [ ] Sentry: web and mobile projects, alert rules, uptime check on `/api/v1/health/ready`.
- [ ] Expo/EAS project; Apple Developer and Google Play accounts.
- [ ] All values entered in Vercel/EAS as Sensitive where secret (ENVIRONMENT.md). None pasted in chat.

## C. Pre-deploy (C)

- [ ] `pnpm quality` passes.
- [ ] `pnpm build:web` and `pnpm build:mobile` pass.
- [ ] `pnpm audit --prod`: no high or critical advisories in runtime dependencies.
- [ ] Bundle scan: no server secret names or server-only modules in `.next/static` or the mobile bundle.
- [ ] `pnpm --filter web env:check` against the pulled production env: no errors.
- [ ] `UI_PREVIEW` unset in production.

## D. Database (C, each step approved by you)

- [ ] Migrations applied to production with `MIGRATE_ALLOW_PRODUCTION=true` (owner, unpooled URL).
- [ ] `packages/db/sql/app-role.sql` run; `app_runtime` password set by you; `DATABASE_URL` uses
      `app_runtime` (pooled), not the owner.
- [ ] Restore point branch created (`pre-v1`).

## E. Deploy and smoke test (C, then you)

- [ ] `vercel deploy --prod`; deployment healthy.
- [ ] All smoke checks in DEPLOYMENT.md §3 pass (readiness, headers, XFF spoofing, cron auth,
      crons listed, sign-up email).
- [ ] First admin bootstrapped (`pnpm admin:bootstrap`), audit entry present.
- [ ] Plans and add-ons created in the admin area, with the right prices and durations.
- [ ] Instructor accounts registered and promoted in Admin → Users; batches created and scheduled.

## F. End-to-end tests on production (you, with C watching logs and Sentry)

- [ ] **Membership by grant** (D-57): a student without a plan sees "contact us" at checkout; an
      admin grants a plan with the UTR as reason; the student can join classes and group chat;
      the grant shows in the student's history and the audit log.
- [ ] **Add-on by grant** (Interactive or Premium) on top of an active plan.
- [ ] (When Razorpay is turned on later: Test Mode purchase, webhook and refund on the preview,
      then one small live purchase and refund.)
- [ ] **Expired membership**: a student without a plan is refused class join and group chat.
- [ ] **Live class**, each mode: Regular (students watch), Interactive (students unmute/camera),
      Premium (add-on required; recording with consent). Web + Android + iOS; attendance appears
      after the class (KNOWN-ISSUES B5).
- [ ] **Group chat** across web and mobile, with a photo and a PDF attachment (R2).
- [ ] **Email**: verification and password reset arrive, links open the site (and the app on phones).
- [ ] **Push**: class-started and announcement notifications on a real device.
- [ ] Sentry receives a test error from a preview deployment, without cookies, IP or tokens.

## G. Mobile release (you, with C preparing builds)

- [ ] Final bundle id / package; `EXPO_PUBLIC_API_URL=https://<domain>`; version and build numbers.
- [ ] Universal links / App Links: `APPLE_TEAM_ID`, `MOBILE_ANDROID_CERT_SHA256` set on Vercel;
      links open the app.
- [ ] EAS production builds for iOS and Android installed on real devices and smoke-tested.
- [ ] Store listings, screenshots, privacy labels (App Store) and data safety form (Play).
- [ ] D-10 resolved for review (in-app checkout on, or `EXPO_PUBLIC_IN_APP_CHECKOUT=off`).

## H. Operations (you)

- [ ] Backup plan in place: PITR confirmed, first weekly `pg_dump` taken and restored on a branch
      (BACKUP-RECOVERY.md §4.5). Restore drill date: ______ time taken: ______
- [ ] File backup (`rclone --immutable`) scheduled.
- [ ] Secrets copied to the owner's password manager.
- [ ] CSP report-only reviewed after one week; enforce if clean (D-51).

## Later releases (short list)

1. `pnpm quality`, both builds, audit.
2. Migration? Review SQL, test on a Neon branch, create `pre-<release>` branch, apply with
   `MIGRATE_ALLOW_PRODUCTION=true` before the code deploy.
3. `vercel deploy --prod`, smoke checks, watch Sentry for 30 minutes.
4. Problems: Instant Rollback in Vercel (DEPLOYMENT.md §4).
