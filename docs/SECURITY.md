# Security

## 1. Assets and threats

| Asset                       | Main threats                                                     | Controls                                                                                                                                                                                                                                                                                                                                            |
| --------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts and sessions       | Credential stuffing, session theft, account takeover             | Better Auth with scrypt/argon2 password hashing, email verification required before purchase or class access, rate-limited auth endpoints, httpOnly Secure cookies, session revocation on password reset, optional "sign out all devices"                                                                                                           |
| Paid access                 | Joining classes without paying, forged entitlements              | Entitlements always recomputed server-side from DB state. LiveKit tokens minted only after `authorizeJoin`. Short token TTL. Room names are unguessable ids.                                                                                                                                                                                        |
| Payments                    | Tampered amounts, forged success callbacks, replayed webhooks    | Prices read from DB only. Order amount fixed server-side. HMAC signature check (constant-time) on verify and webhooks. Webhook event-id dedupe. Idempotent activation. Reconciliation cron.                                                                                                                                                         |
| Classroom                   | Students self-elevating to publish, uninvited join, zoom-bombing | Publish grants set by the server per mode and role. Permission changes only through the RoomService API after an instructor authz check. Host can remove a participant and lock the room. Identities tied to user ids.                                                                                                                              |
| Batch data and chat         | Cross-batch reads (IDOR)                                         | Every query scoped by membership in core services. Tests assert 404/403 for non-members on every batch-scoped endpoint.                                                                                                                                                                                                                             |
| Files and recordings        | Public links, enumeration                                        | Private bucket. Presigned URLs (≤ 10 min). Keys are random. MIME type and size allow-list. Server-side content-type checks. Images re-encoded where practical.                                                                                                                                                                                      |
| Personal data, health notes | Leakage, over-collection                                         | Collect the minimum. Health notes encrypted at app level (AES-256-GCM, key in env/KMS). PII redacted in logs. Export and delete-my-data path for DPDP Act (India) compliance.                                                                                                                                                                       |
| Secrets                     | Exposure in client bundles or repo                               | Zod env split into server and public parts. CI check fails if a server secret name appears in a client bundle. `.env*` git-ignored. Secrets live in Vercel/EAS secret stores.                                                                                                                                                                       |
| Admin actions               | Abuse, no traceability                                           | RBAC on every admin endpoint. Append-only `audit_logs` with actor, IP and request id (enforced by database triggers). Admin safety rules: no self-demotion, never remove the last active admin. The first production admin is created by a bootstrap command (to build before the first deploy); the development seed refuses to run in production. |

## 2. Controls checklist (enforced per phase)

- [ ] Zod validation on every route (params, query, body). Response serialized through schemas.
- [ ] Authorization checked in core services (role + ownership), not only in middleware.
- [ ] Rate limiting: auth (e.g. 5/min/IP for sign-in), password reset, checkout, join token, message posting, upload-url issuance.
- [ ] Security headers: strict CSP (LiveKit and Razorpay origins allow-listed), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`, `Permissions-Policy` (camera and mic only on classroom routes).
- [ ] Razorpay: verify `X-Razorpay-Signature` over the **raw** request body. Reject when the signature is missing or wrong. Process each event at most once.
- [ ] LiveKit: verify webhook JWT with `WebhookReceiver`. API key and secret are server-only.
- [ ] Cron endpoints require a `CRON_SECRET` bearer.
- [ ] No secrets in `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*`. Razorpay **key id** is public, **key secret** is not.
- [ ] Dependency audit (`pnpm audit`) and lockfile in CI. Renovate or Dependabot.
- [ ] Database: least-privilege app role, no `UPDATE`/`DELETE` on `audit_logs`, financial rows immutable.
- [ ] Never run destructive DB commands against shared databases without explicit approval (see DATABASE.md §5).
- [ ] Error responses never include stack traces or SQL.

## 3. Security testing

- Unit tests for the entitlement and classroom permission engines (full mode × role × entitlement matrix).
- Integration tests: unauthorized access to each batch-scoped endpoint, webhook signature forgery, replayed webhook, tampered checkout amount, expired subscription join attempt.
- A security review checkpoint at the end of every phase (ROADMAP.md).

## 4. Phase 2 review (2026-12-08): database and authentication

Scope: `packages/db`, `packages/core`, `/api/v1/auth/*`, `/api/v1/me`, `/api/v1/admin/*`, the web
auth pages and the role-area gates.

| Control                           | Status | Evidence                                                                                                                                                                                                                                 |
| --------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Input validation                  | ✅     | Every body, query and path parameter goes through Zod in `apiRoute()`; 64 KB body limit; route tests cover invalid input and malformed JSON.                                                                                             |
| Server-side roles and permissions | ✅     | Role, status and permissions are reloaded from the database on every request (`resolveActor`). Admin services check permissions themselves, not only the route. Sign-up ignores a client-sent `role`.                                    |
| Password storage                  | ✅     | scrypt via Better Auth; 10–128 characters. No plaintext or hash ever leaves the server (test checks the stored value).                                                                                                                   |
| Session cookies                   | ✅     | httpOnly, SameSite=Lax, `Secure` and `__Secure-` prefix over HTTPS. 30-day sessions, deleted on sign-out, password reset and suspension.                                                                                                 |
| CSRF                              | ✅     | Trusted-`Origin` check on cookie-authenticated mutations (route test: foreign and missing `Origin` rejected).                                                                                                                            |
| Mobile tokens                     | ✅     | Signed bearer tokens, only for `x-client-platform: mobile`; unsigned or forged tokens rejected (tests). Secure storage on the device is Phase 2 step 3.                                                                                  |
| Account enumeration               | ✅     | Sign-up, resend and forgot-password give the same answer for known and unknown emails; wrong email and wrong password give the same error.                                                                                               |
| One-time tokens                   | ✅     | Reset links: 1 hour, single use, revoke all sessions. Verification links: signed, 24 hours; the page submits only on a button press, so mail scanners can't use them.                                                                    |
| Rate limiting                     | ✅     | Postgres fixed window per IP and per email on every auth endpoint (`429` with `Retry-After`; tested).                                                                                                                                    |
| Open redirects                    | ✅     | `next` accepts same-site paths only, and is ignored when it points into another role's area (tests).                                                                                                                                     |
| Audit trail                       | ✅     | Role and status changes and profile edits write audit entries in the same transaction; database triggers block UPDATE and DELETE on `audit_logs` (tests).                                                                                |
| Financial and history tables      | ✅     | Triggers block DELETE and TRUNCATE on payments, payment events, subscriptions, items, attendance and memberships (tests).                                                                                                                |
| Error handling                    | ✅     | One error mapper; unexpected errors are logged with the request id and returned as a generic `INTERNAL_ERROR`.                                                                                                                           |
| Secrets                           | ✅     | `BETTER_AUTH_SECRET`, `DATABASE_URL` and `RESEND_API_KEY` are server-only (`server-only` env module). Checked: neither the local secret value, the seed password nor these variable names appear in `.next/static` or the mobile bundle. |
| Migrations                        | ✅     | Additive only; a test rejects destructive SQL; `db:migrate` and `db:seed` refuse production by default.                                                                                                                                  |

Findings and follow-ups:

1. **Client IP for rate limits** comes from the first `X-Forwarded-For` entry. Vercel sets that
   header itself, so it can't be spoofed there; behind any other proxy, configure it to overwrite
   the header. The per-email limits apply regardless.
2. **Targeted lockout:** the per-email sign-in limit (5 per minute) lets someone delay a known
   user's sign-in by up to a minute at a time. Accepted for now in exchange for slowing password
   guessing; revisit with progressive delays if abused.
3. **Role-area layouts are a navigation gate, not the data boundary.** Next.js doesn't re-run a
   shared layout on client navigation within an area. The pages show only sample data today. From
   Phase 3, every page that reads real data must get it from a core service called with the
   current actor, which checks permissions and scope itself.
4. **Least-privilege database role** (no UPDATE or DELETE on `audit_logs` and financial tables at
   the grant level, in addition to the triggers). **Done in Phase 8:** `packages/db/sql/app-role.sql`
   (D-54), tested; it is applied with the Neon project at deploy time.
5. **Breached-password check** (Have I Been Pwned range API) isn't enabled yet. Consider before
   launch.
6. **Dependency audit** (`pnpm audit --prod`): 3 moderate advisories, all in build tooling:
   `esbuild` (dev-server request issue) via `drizzle-kit` under `better-auth`, and `minimatch` via
   Expo's fingerprint tool. Neither runs in the deployed app. Re-check when those packages update.
7. **Production admin bootstrap.** **Done in Phase 8:** `pnpm admin:bootstrap --email …` promotes
   a registered, confirmed account only while no active admin exists, and writes an audit entry
   (tests cover concurrent runs, unknown, unconfirmed and suspended accounts).

## 5. Phase 3 review (2026-12-08): batches and group communication

Scope: `packages/core/src/services/{batches,groups}.ts`, `packages/core/src/storage`, the
`/api/v1/batches/*`, `/api/v1/groups`, `/api/v1/attachments/*` and cron routes, the web batch and
chat screens, and the mobile sign-in, groups, chat and batch screens.

| Control                         | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Batch-scoped authorization      | ✅     | Every batch and group call goes through one access loader in core (admin, assigned instructor or active student). Non-members get `404` on every endpoint, attachments included (core tests; HTTP test; checked by hand with a non-member account).                                                                                                                                                                                                                                        |
| Subscription policy server-side | ✅     | Students without an active base subscription get `403 SUBSCRIPTION_REQUIRED` on every group endpoint and attachment download; the client's view of the subscription is never used (core tests with two lapsed students; checked by hand on iOS and with curl).                                                                                                                                                                                                                             |
| Role and permission checks      | ✅     | Routes declare a permission where one applies; services check permission **and** batch scope again (instructors can't manage other instructors' batches, can change only description and posting mode, can mute only students). UI hides controls, the server re-checks.                                                                                                                                                                                                                   |
| Moderation audit                | ✅     | Moderator deletions, mutes, unmutes, announcements and every batch change write an audit entry in the same transaction. Messages are soft-deleted; the API hides body and files of deleted messages.                                                                                                                                                                                                                                                                                       |
| Concurrency                     | ✅     | Capacity, enrollment and the one-primary-instructor rule run under a row lock on the batch plus database unique indexes. Session generation is idempotent (`unique (schedule_id, starts_at)`).                                                                                                                                                                                                                                                                                             |
| Uploads                         | ✅     | Size checked from `Content-Length` before reading (4 MB per file, 5 per message). Type detected from the bytes against an allow-list (JPEG, PNG, WebP and PDF by signature; `.docx`, `.xlsx`, `.pptx` by ZIP signature plus extension; `.txt` only if valid UTF-8 without NUL bytes); the declared content type is ignored; HTML disguised as PNG rejected (tests). File names cleaned. Storage keys are server-generated; the local provider refuses path traversal and never overwrites. |
| Downloads                       | ✅     | Only through the API after the access check. `nosniff`, `Content-Security-Policy: sandbox`, `Cache-Control: private`, documents as `attachment`, RFC 6266-escaped file names (HTTP test). Unsent uploads are visible only to their uploader.                                                                                                                                                                                                                                               |
| Rate limiting                   | ✅     | 30 messages per minute and 20 uploads per 10 minutes per user (Postgres limiter, tested).                                                                                                                                                                                                                                                                                                                                                                                                  |
| Cron endpoint                   | ✅     | Requires `Authorization: Bearer $CRON_SECRET` (≥ 32 characters), compared in constant time; `404` when unset or wrong (HTTP test).                                                                                                                                                                                                                                                                                                                                                         |
| Mobile token storage            | ✅     | Signed bearer token in `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), cleared on sign-out and when the start-up session check gets `401`. Images and documents are fetched with the bearer header; no token in URLs.                                                                                                                                                                                                                                                              |
| Mobile bundle                   | ✅     | The app calls only `/api/v1` through `@repo/api-client`; importing `@repo/core` or `@repo/db` fails lint (`apps/mobile/eslint.config.js`). Bundle scan found no secret names or values and no core or database code (DEVELOPMENT.md, "Verified in Phase 3").                                                                                                                                                                                                                               |

Findings and follow-ups:

1. **Production file storage isn't configured.** Uploads answer `503 SERVICE_UNAVAILABLE` outside
   development until R2 (D-03, D-37) is set up in Phase 5. Nothing is written to the server's disk
   in production.
2. **No malware scanning** of documents. Risk is limited by the type allow-list, macro-free Office
   extensions only (`.docm`, `.xlsm` and legacy `.doc`/`.xls` are refused, though a macro file
   renamed to `.docx` would pass the ZIP check; Office then refuses to run its macros),
   download-as-attachment and the sandbox CSP.
   Consider a scanning step when R2 lands.
3. **Photo metadata** (such as GPS position in EXIF) isn't stripped on the server. The mobile
   picker re-encodes images, which usually drops it, but the web upload keeps the original bytes.
   Strip metadata server-side before launch.
4. **Long polling cost (D-36).** Each open chat keeps one request open for up to 25 s and queries
   Postgres about once a second. Fine for development and small batches; move to Ably (D-07) or
   `LISTEN/NOTIFY` before large-scale use. The updates endpoint has no separate rate limit (each
   request is authenticated and bounded in time).
5. **Audit entries keep a 200-character preview** of a message a moderator removed, as evidence.
   Define a retention period for audit logs before launch (privacy policy).
6. **Phase 2 finding 3 is resolved for batches and groups**: those pages now read live data through
   the API with the caller's session. Other role-area pages still show sample data.

## 6. Phase 4 review (2026-12-08): live classroom (LiveKit)

Scope: `packages/core/src/classroom/*`, `entitlementsFor`, migrations 0004–0005, the
`/api/v1/classes/*`, `/api/v1/webhooks/livekit` and `close-classes` cron routes, the server env
module and the web classroom (`apps/web/src/components/classroom`).

| Control                            | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LiveKit secret stays on the server | ✅     | `LIVEKIT_API_SECRET` and `RECORDING_S3_*` live only in `apps/web/src/env/server.ts` (`server-only`); no `NEXT_PUBLIC_` equivalent. The browser receives only a signed join token and the `wss://` URL. Bundle scan of `.next/static`: no secret names, no `livekit-server-sdk` classes (DEVELOPMENT.md, "Verified in Phase 4"). A core test checks the token doesn't contain the secret. |
| Join authorization before token    | ✅     | `classroom.join` checks, in order: signed in; active base subscription from the database (`entitlementsFor`, never the client); batch membership (`404` for outsiders, `403 NOT_ENROLLED` for former students); class mode and its add-on; class status, join window, lock and removal. Core tests cover every refusal; HTTP tests cover cookie and bearer clients.                      |
| Least-privilege tokens             | ✅     | 10-minute TTL, one room, identity = user id. `canPublishSources` lists only what the permission matrix allows (Regular students: none). Never `roomAdmin`, `roomRecord`, `roomCreate`, `roomList` or `canUpdateOwnMetadata`, so a client can't moderate, record, rename itself or forge its role/hand attributes. Verified by decoding real SDK tokens in tests.                         |
| Host actions server-side           | ✅     | Mute, block/allow devices, screen-share grants, remove/readmit, lower hands, lock, spotlight, recording and end go through `/api/v1` with `classes.manage_assigned` **and** batch-scoped host checks, then RoomService. Students get `403`. Actions are rate limited and audit logged. Host decisions persist per class so a rejoin can't undo them.                                     |
| Webhook authenticity and replay    | ✅     | Raw body verified with `WebhookReceiver` (JWT signed by our API secret plus SHA-256 of the body) before parsing; `401` otherwise (core and HTTP tests: missing, wrong-secret and tampered bodies). Each event id is processed once, inside the same transaction as its effects; events for unknown rooms are ignored.                                                                    |
| Recording consent and storage      | ✅     | Premium only, host only, needs configured storage. Starting fails with `422` while any student in the room hasn't consented; students without consent join hidden with no publish grants, and a withdrawal disconnects them so they rejoin hidden. Recordings go to a private bucket under a server-generated key; nothing is exposed for playback yet.                                  |
| Attendance integrity               | ✅     | Derived from verified webhooks and RoomService only; segments and records can't be deleted (triggers); corrections need a reason, are audit logged and survive recalculation.                                                                                                                                                                                                            |
| Input validation                   | ✅     | Every body is a strict Zod schema (unknown keys rejected, discriminated unions for actions); ids are UUID-checked; webhook bodies are size-limited to 1 MB.                                                                                                                                                                                                                              |
| CSRF                               | ✅     | Classroom mutations use the shared `apiRoute` origin check (HTTP test: cross-site `start` refused). The webhook route takes no cookies.                                                                                                                                                                                                                                                  |

Findings and follow-ups:

1. **Real audio and video not yet exercised.** Everything above is tested against the real SDK's
   token signing and webhook verification with an in-memory LiveKit gateway; no media has flowed
   through a LiveKit server yet. Needs LiveKit Cloud credentials (or a local LiveKit server) and a
   multi-browser, multi-device session before this phase can be called done.
2. **Egress storage credentials are sent to LiveKit** with each recording request (that's how
   Egress uploads). Use an R2 key scoped to the recordings bucket with write-only permission.
3. **In-class chat is not stored or moderated server-side.** It travels over LiveKit data
   (sender identity is set by LiveKit, so it can't be spoofed), and a host can remove a disruptive
   student. Persisting or filtering it would need a server relay.
4. **Webhook reachability.** In development LiveKit Cloud needs a public tunnel to reach
   `/api/v1/webhooks/livekit`. Without webhooks, attendance only covers people still connected
   when the host ends the class.
5. **Admin-editable classroom settings** (join window, threshold, participant caps, recording on or
   off) are constants until the settings phase. Changing them is a code change and a deploy.
6. **The close-overdue cron** must be scheduled (every 5–15 minutes) at deployment, or rooms left
   open run until LiveKit's empty timeout.

## 7. Phase 5 review (2026-12-08): payments and subscriptions (Razorpay)

Scope: `packages/core/src/billing/*`, migrations 0006–0007, the `/api/v1/plans`, `/me/membership`,
`/me/payments*`, `/checkout/*`, `/admin/{plans,addons,payments,subscriptions,reports}*`,
`/webhooks/razorpay` and `billing` cron routes, the server env module, the web checkout
(`apps/web/src/components/billing`) and the read-only mobile membership screens.

| Control                             | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Razorpay secrets stay on the server | ✅     | `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` exist only in `apps/web/src/env/server.ts` (`server-only`); no `NEXT_PUBLIC_`/`EXPO_PUBLIC_` equivalent. The browser receives only the key id (public by design) inside the order response. Live keys (`rzp_live_`) are refused unless `APP_ENV=production`. Bundle scans of `.next/static` and the Expo export find no secret names or values (DEVELOPMENT.md, "Verified in Phase 5"). |
| Server-side prices                  | ✅     | Checkout bodies are strict Zod objects with ids only; a client `amountPaise` is a `400` (HTTP test). Quotes, orders and add-on proration are computed from the database; the Razorpay order is created for that amount; settlement checks the captured amount, currency and order id against the stored payment (core test: an amount mismatch never activates).                                                                            |
| Activation only after verification  | ✅     | `verify` checks the HMAC-SHA256 of `order_id\|payment_id` in constant time, then fetches the payment from Razorpay and activates only a `captured` payment for the same order and amount (`authorized` is captured by the server for the stored amount). A forged signature is refused and audit logged (`payment.signature_rejected`); a pending payment stays pending (core and HTTP tests). D-44.                                        |
| Webhook authenticity and replay     | ✅     | `X-Razorpay-Signature` is checked over the exact raw body (1 MB limit) before parsing; `401` otherwise (core and HTTP tests: missing, wrong-secret, tampered). Each `x-razorpay-event-id` (or a body hash when absent) is inserted in the same transaction as its effects, so duplicates and retries are no-ops (tests). Out-of-order events converge because settlement is idempotent and status changes only move forward.                |
| Financial record integrity          | ✅     | `payments` and `payment_events` can't be deleted (triggers from 0001). `payments_guard()` (0007) makes amount, currency, order, student, receipt and line items immutable and enforces the status rules (D-45) for every client, including psql (core test: a direct UPDATE of the amount and a DELETE are refused). Receipt numbers come from a sequence.                                                                                  |
| Concurrency                         | ✅     | Settlement locks the payment row, then the student row, so verify, webhook and cron racing on one payment activate once, and two renewals can't stack onto the same end date. Order creation is idempotent per student and `Idempotency-Key`.                                                                                                                                                                                               |
| Authorization and privacy           | ✅     | Student routes need `subscriptions.purchase` / `payments.read_own` **and** a student account in the service; another student's payment is `404` (core test). Admin routes need `plans.manage`, `payments.read_all`, `subscriptions.manage` or `reports.read` (HTTP tests: a student and an instructor get `403`). Extensions and grants need a reason and are audit logged; price changes are audit logged with before and after values.    |
| Data minimisation                   | ✅     | Webhook payloads are stored with card, VPA, bank, email and phone fields removed (`redactWebhook`). Logs carry receipt numbers, Razorpay ids and Razorpay's error description only.                                                                                                                                                                                                                                                         |
| Input validation, CSRF, rate limits | ✅     | Every body, query and param is Zod-validated (UUIDs, Razorpay id patterns, 64-hex signatures). Mutations use the `apiRoute` origin check (HTTP test: cross-site order refused). Checkout 10/min and verify 30/min per user.                                                                                                                                                                                                                 |
| Browser permissions                 | ✅     | `Permissions-Policy` now denies payment, camera, microphone, display capture and geolocation by default; `payment` is allowed for Razorpay only on `/student/plans*`. **Phase 4 fix:** the old site-wide `camera=(), microphone=()` also applied to the live classroom pages, which would have blocked their camera and microphone; those two routes now allow them for `self`.                                                             |

Findings and follow-ups:

1. **Not yet run against Razorpay Test Mode.** Every path above is tested against an in-memory
   Razorpay gateway that signs like Razorpay (and HTTP tests that stub `api.razorpay.com`). A real
   Test Mode run (UPI and card success, failure, closing Checkout, a webhook through a tunnel, a
   dashboard refund) is required before production keys are used. Steps: DEVELOPMENT.md.
2. **No Content-Security-Policy yet.** `checkout.js` is loaded from `checkout.razorpay.com` without
   Subresource Integrity (Razorpay changes the file without versioning it). The nonce-based CSP
   allow-listing Razorpay and LiveKit origins is still a follow-up (checklist above).
3. **Refunds are made in the Razorpay dashboard** and recorded from the webhook. An admin who
   refunds while webhooks are not configured leaves access active until the reconciliation cron
   runs (it re-reads pending, failed and cancelled orders only, not captured ones). Configure the
   webhook in every environment, including `refund.processed`.
4. **Partial refunds and "refund due" payments** are flagged (`review_reason`) for an admin; the
   platform does not decide what access to remove. The admin payments page filters them.
5. **The billing cron** must be scheduled every 10–15 minutes at deployment (expiry, grace and
   reconciliation of missed webhooks).
6. **Mobile purchases (D-10)** are not built. The app shows membership and receipts read-only and
   contains no purchase path, so no payment key or Checkout SDK is in the mobile bundle.

## 8. Phase 6 review (2026-12-08): native Android and iOS apps

Scope: `apps/mobile` (every screen, `lib/*`, `app.config.ts`, `eas.json`), the notification and
push backend (`packages/core/src/notifications/*`, `/me/notifications*`, `/me/push-tokens*`, the
`notifications` cron) and the `/.well-known/*` association routes.

| Control                            | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No secrets in the app binary       | ✅     | `src/env.ts` holds only the API origin, brand values, support email and the checkout flag. The Razorpay key id (public by design) arrives in each order response; LiveKit tokens arrive per join and live only in memory. A string scan of both Hermes bundles from `pnpm build:mobile` finds no `rzp_` keys, secret names, database URLs or private keys (DEVELOPMENT.md, "Verified in Phase 6").                            |
| No direct database or core access  | ✅     | The app imports only `@repo/api-client`, `@repo/contracts`, `@repo/design-tokens` and `@repo/validation` (grep: no `@repo/core` or `@repo/db`). Every read and write goes through `/api/v1` with `x-client-platform: mobile`.                                                                                                                                                                                                 |
| Secure token storage               | ✅     | The signed bearer token (D-35) and the push token copy are in `expo-secure-store` with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (no backup, no sync); nothing uses AsyncStorage. Any 401 while a token is stored clears it and returns to sign-in (test); the session is re-checked when the app returns to the foreground. Nothing logs tokens.                                                                                      |
| Server-side roles and entitlements | ✅     | Tabs and buttons only shape the UI. Membership, class access, classroom permissions and payment status come from the server; the lobby shows the server's denial reason. The OS is asked only for devices the server's token allows (test), and LiveKit enforces the grants. Host actions are API calls the server authorises.                                                                                                |
| Payments verified on the server    | ✅     | Prices come from `POST /checkout/quote` and the server's `eligibleAddons`; orders are created on the server with a fresh `Idempotency-Key` per attempt; the Checkout result goes to `POST /checkout/verify` (D-44) and the payment screen shows only the server's status, polling while pending. A closed Checkout cancels the pending order; a late capture still reaches the server by webhook (tests for each path).       |
| Push notifications                 | ✅     | Tokens are validated (Expo token pattern), bound to the session and retired when it ends; the app unregisters before signing out (test: unregister runs before sign-out). Push data is `{ path, notificationId }`; the app navigates only to paths on its allow-list. The device's model is sent, not its user-set name. Pushing is off unless `EXPO_PUSH_ENABLED=true`.                                                      |
| Deep links                         | ✅     | Universal links and App Links (`autoVerify`) only for the https host of the API; the association files are served only when the Apple team, bundle id, package and certificate fingerprint are configured. `+native-intent` maps links through an allow-list: ids must be UUIDs, email tokens match a strict pattern, other parameters are dropped, unknown paths open Home (16 tests). Email tokens go only to the auth API. |
| Device permissions                 | ✅     | Camera and microphone are requested only when joining with them on, with purpose strings; photo access only for chat attachments. **Found and fixed in this phase:** `expo-image-picker` with `cameraPermission: false` added `tools:node="remove"` for `CAMERA` and `RECORD_AUDIO` to the Android manifest, which would have broken the classroom; the generated manifest now requests both.                                 |
| Transport                          | ✅     | Release builds use the platform defaults (iOS ATS; Android blocks cleartext). Cleartext HTTP is allowed only in the Android debug manifest, for the local API.                                                                                                                                                                                                                                                                |

Findings and follow-ups:

1. **Not run on physical devices.** Push delivery, universal and app links (need a deployed https
   origin and the association values), LiveKit audio and video, Razorpay Checkout in Test Mode and
   camera flip all need real devices and credentials. Required before release.
2. **The iOS native build has not run here** (CocoaPods is not installed). The JavaScript is
   bundled and tested for iOS; the native project compiles only with `expo run:ios` or EAS.
3. **App store review (D-10).** In-app purchase through Razorpay may be refused by Apple or Google.
   `EXPO_PUBLIC_IN_APP_CHECKOUT=off` builds without purchase screens. Decide before submission.
4. **No certificate pinning.** The apps trust the platform's CA store over TLS. Pinning can be
   added in Phase 8 if the threat model needs it (it complicates certificate rotation).
5. **Screens are not hidden from screenshots** or the app switcher (no `FLAG_SECURE`). Razorpay's
   own Checkout screens handle card entry; revisit in Phase 8 for the receipt screens if required.
6. **Guard switched off once, locally.** To repair 5 seeded receipts in the local development
   database (payment lines missing contract fields), `payments_guard` was disabled inside one
   transaction and re-enabled before commit, with the owner's approval and a backup. Amounts,
   receipt numbers and statuses were not changed. This is never done on a shared or production
   database; there, a correction is a new, reviewed migration.

## 9. Phase 8 review (2026-12-09): production readiness

Scope: production configuration and start-up checks, monitoring, CSP, storage, the database role,
role-area gating, the admin Users page and bootstrap command, and a pass over every role in the
browser (local production build and dev server with the preview off).

| Control                  | Status     | Evidence                                                                                                                                                                                                                                    |
| ------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication           | ✅         | Sign-up answers neutrally; email must be confirmed; sessions are httpOnly, Secure, SameSite=Lax cookies; per-IP and per-email rate limits on every auth endpoint; CSRF origin check (a sign-in from another origin got `403` in testing).   |
| Role-based authorization | ✅         | Checked by hand: anonymous `401` on every API; students `403` on admin and instructor actions; instructors `403` on admin users; each role sees only its own area (others show not-found).                                                  |
| IDOR                     | ✅         | An instructor gets `404` for another instructor's batch and its messages, attendance and history; a student gets `404` for another student's payment (by hand and in core tests).                                                           |
| Subscription enforcement | ✅         | An expired student (seed) and a new student without a plan get `403 SUBSCRIPTION_REQUIRED` for group chat and `SUBSCRIPTION_REQUIRED` as the server's class-access decision; the client's view is never used.                               |
| Payments and webhooks    | ✅ (tests) | Signature verification, idempotent events, amount-mismatch refusal (new test: a captured amount different from the order activates nothing and flags review), cross-student cancel refused. **Not run against Razorpay** (KNOWN-ISSUES B4). |
| LiveKit tokens           | ✅ (tests) | Tokens issued only after the server's access decision, short-lived, secret only on the server. Without LiveKit config, join answers `503` before issuing anything. **Not run against LiveKit** (B5).                                        |
| Secrets                  | ✅         | Production refuses missing secrets, short secrets and test-mode Razorpay keys at start-up; values are never printed (`env:check`). Sentry never sends cookies, auth headers, bodies or query strings.                                       |
| Private files            | ✅         | R2 buckets private; keys server-generated; downloads only through the API after the access check (`nosniff`, sandbox CSP).                                                                                                                  |
| Database permissions     | ✅         | `app_runtime`: no DDL, no deletes on protected tables, no audit-log updates (5 tests with `SET ROLE`).                                                                                                                                      |
| Headers and CSP          | ✅         | HSTS (production), `nosniff`, `frame-ancestors 'none'` (verified: framing blocked), enforced minimal CSP, report-only allow-list with no violations during normal use.                                                                      |
| Rate limiting            | ✅         | Auth, checkout, verify, messages, uploads, push registration and classroom actions. Relies on Vercel overwriting `X-Forwarded-For`: a post-deploy check is in DEPLOYMENT.md §3.                                                             |

Findings and follow-ups:

1. **Found and fixed: password left in the page after sign-in.** Next.js keeps visited pages
   mounted but hidden (`cacheComponents`), so after signing in the login form, with the typed
   password, stayed in the DOM. The form is now cleared on success (checked in the browser).
2. **Found and fixed: live role pages hidden in production.** The area layouts gated whole areas,
   so production would have shown 404 for batches, chat, plans and payments too; turning the
   preview on instead would have shown every user the fixture dashboards ("Welcome back, Ananya"
   for a new student). Now only fixture pages are gated, with a test that keeps gates and
   navigation in step (D-55).
3. **Found and fixed: no way to grant roles in production.** The admin Users page was fixture-only;
   it now uses the live, audit-logged API. Self-demotion and removing the last admin are refused
   (checked by hand: `422`).
4. **Public pages show fictional people** (KNOWN-ISSUES B1). Not a vulnerability, but publishing
   invented instructor profiles is misleading; must be replaced before launch.
5. **CSP allow-list not enforced yet** (D-51). Enforce after a week of clean reports.
6. **Dependency audit** (`pnpm audit --prod`): moderate advisories in build tooling only; see the
   test report for the list.
