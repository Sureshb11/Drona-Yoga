# REST API v1

Base path: `/api/v1`. The web app and the Expo app use this same API. Request and response shapes
are Zod schemas in `packages/contracts` (`src/endpoints/*.ts`, `src/requests/*.ts`), and both clients
call it through `@repo/api-client`, which validates every response against those schemas.

Route handlers live in `apps/web/src/app/api/v1/**/route.ts`. Each one is wrapped in `apiRoute()`
(`apps/web/src/server/api.ts`) and only parses input, resolves the caller, calls a service from
`@repo/core` and serializes the result. Business rules live in `packages/core`.

## 1. Conventions

- **Auth.** Web: an httpOnly, SameSite=Lax session cookie (`drona.session_token`; over HTTPS it is
  `Secure` and named `__Secure-drona.session_token`). Mobile: `Authorization: Bearer <token>`, where the token comes from sign-in with
  `x-client-platform: mobile` and is signed by the server (unsigned or forged tokens are rejected).
  Both resolve to the same server session. On every request the server reloads the user, role,
  status and permissions from the database, so a role change or suspension applies immediately.
- **CSRF.** A mutating request (POST, PUT, PATCH, DELETE) without a bearer token must carry an
  `Origin` header from a trusted origin (`NEXT_PUBLIC_APP_URL` plus `AUTH_TRUSTED_ORIGINS`), or it
  gets `403 FORBIDDEN`. A request with neither cookies nor `Origin` (a native client before sign-in)
  is allowed. Bearer requests aren't exposed to CSRF.
- **Content type.** JSON, at most 64 KB per body. Malformed JSON is a `400 VALIDATION_FAILED`. The
  one exception is the attachment upload: `multipart/form-data` with a `Content-Length` header, at
  most 4 MB plus 64 KB of form overhead. Larger or chunked requests get `400 VALIDATION_FAILED`
  before the body is read.
- **Validation.** Every body, query string and path parameter is parsed with Zod before the
  handler runs. Requests strip unknown fields, except where a schema is `.strict()` (`PATCH /me`,
  `PATCH /admin/users/{id}`), which rejects them.
- **Request id.** Every response carries `x-request-id`. A client may send its own (8–128
  letters, digits, `_` or `-`); otherwise the server generates one. Error envelopes repeat it.
- **Success envelope.** `{ "data": … }`. Lists: `{ "data": [ … ], "page": { "nextCursor": "…" | null } }`.
  Pagination is keyset-based with an opaque cursor, newest first, and `limit` is at most 100.
- **Error envelope.** `{ "error": { "code", "message", "requestId", "details"? } }`. `code` is a
  stable enum (`packages/contracts/src/errors.ts`) that clients branch on; `message` is safe to
  show. `details` maps field names to messages for `VALIDATION_FAILED`. Unexpected errors are logged
  on the server with the request id and returned as `500 INTERNAL_ERROR`, never with a stack trace
  or SQL.
- **Status codes.** 400 `VALIDATION_FAILED`, 401 `UNAUTHENTICATED`, 403 `FORBIDDEN` or
  `EMAIL_NOT_VERIFIED` or `SUBSCRIPTION_REQUIRED` (later also `ADDON_REQUIRED`, `NOT_ENROLLED`), 404
  `NOT_FOUND` (also where a 403 would reveal that something exists), 409 `CONFLICT`, 422
  `BUSINESS_RULE_VIOLATION`, 429 `RATE_LIMITED` (with `Retry-After` in seconds), 500, 503.
- **Unknown routes** under `/api/v1` return `404 NOT_FOUND` in the error envelope.
- **Versioning.** Breaking changes go to `/api/v2`. Within v1, changes are additive only.
- **Idempotency** (planned with checkout): an `Idempotency-Key` header on endpoints that charge
  money.

Legend: 🌐 public, 🔒 any signed-in user, 🅰 admin (`super_admin`), 🅸 instructor (scoped to
assigned batches), 🆂 student. A permission in brackets is what the route checks.

## 2. Implemented endpoints

### Health

**🌐 `GET /health`** → `200 { data: { status: "ok", version, time } }`. Liveness probe.

**🌐 `GET /health/ready`** → `200 { data: { status: "ready", version, checks: { config: "ok", database: "ok" } } }`.
Readiness probe for uptime monitoring: builds the server (which runs the production config check)
and pings the database with a 3-second timeout. On failure: `503 SERVICE_UNAVAILABLE` with
`details: { check: "config" | "database" }` and a generic message; the cause goes only to the logs and Sentry, under the request id.

### Authentication

The endpoints call Better Auth on the server (`AuthService` in `packages/core/src/auth/service.ts`).
Better Auth's own HTTP handler isn't mounted, so only these endpoints exist.

| Endpoint                         | Auth | Body                                           | Success                                                                         | Rate limit                        |
| -------------------------------- | ---- | ---------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------- |
| `POST /auth/sign-up`             | 🌐   | `{ name, email, password, acceptTerms: true }` | `202 { data: { message } }`                                                     | 5 per 10 min per IP               |
| `POST /auth/sign-in`             | 🌐   | `{ email, password }`                          | `200 { data: { user, permissions, expiresAt, token? } }` + session cookie (web) | 5 per min per IP and per email    |
| `POST /auth/sign-out`            | 🔒   | none                                           | `200 { data: { message } }`, clears the cookie                                  | none                              |
| `GET /auth/session`              | 🔒   | none                                           | `200 { data: { user, permissions, expiresAt } }`                                | none                              |
| `POST /auth/verify-email`        | 🌐   | `{ token }`                                    | `200 { data: { message } }`                                                     | 10 per 10 min per IP              |
| `POST /auth/resend-verification` | 🌐   | `{ email }`                                    | `202 { data: { message } }`                                                     | 3 per 15 min per IP and per email |
| `POST /auth/forgot-password`     | 🌐   | `{ email }`                                    | `202 { data: { message } }`                                                     | 3 per 15 min per IP and per email |
| `POST /auth/reset-password`      | 🌐   | `{ token, password }`                          | `200 { data: { message } }`                                                     | 10 per 10 min per IP              |

- `user` is `{ id, name, email, emailVerified, role, status }`. `permissions` lists the caller's
  permission keys, for shaping the UI only; the server checks again on every request.
- **Passwords** are 10–128 characters. Names are 1–100 characters. Email is trimmed and
  lower-cased.
- **Sign-up** always creates a `student` (a `role` field in the body is stripped) and sends a
  confirmation link (valid 24 hours). The answer is the same whether or not the email is already
  registered, so it can't be used to find accounts.
- **Sign-in** needs a confirmed email (`403 EMAIL_NOT_VERIFIED` otherwise) and an active account
  (`403 FORBIDDEN` for a suspended account). A wrong email and a wrong password give the same
  `401 UNAUTHENTICATED` message. With `x-client-platform: mobile` the response has a `token` and
  sets no cookie; otherwise it sets the httpOnly cookie and has no `token`. Sessions last 30 days.
- **Resend verification** and **forgot password** answer neutrally, and only send an email when
  an account exists (and, for resend, isn't confirmed yet).
- **Reset password** links last 1 hour and work once. A reset signs the user out on every device.
  An invalid, used or expired token gives `400 VALIDATION_FAILED` ("This link is invalid or has
  expired").
- **Verify email** tokens are signed and expire after 24 hours. The web page only submits the token
  when the user presses the button, so link scanners in mail clients can't use it up.

### Me

| Endpoint             | Auth                       | Body                                                                  | Success                                                                                    |
| -------------------- | -------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET /me`            | 🔒 `[profile.read_own]`    | none                                                                  | `200 { data: { user, permissions, profile, student \| null, instructor \| null } }`        |
| `PATCH /me`          | 🔒 `[profile.update_own]`  | any of `{ name, phone, city, timeZone, bio, experienceLevel, goals }` | `200`, same shape as `GET /me`                                                             |
| `GET /me/attendance` | 🔒 `[attendance.read_own]` | query `batchId?`, `limit` (1–100, default 25), `cursor`               | `200 { data: entry[], page, summary: { total, present, partial, absent, excused, rate } }` |

- `profile` is `{ phone, city, timeZone, bio }`; `student` is `{ experienceLevel, goals }`;
  `instructor` is `{ slug, title, specialties, isPublic }`.
- `PATCH /me` is strict: unknown fields (such as `email` or `role`) are a `400`, and at least one
  field is required. `experienceLevel` and `goals` are only accepted from students
  (`400 VALIDATION_FAILED` otherwise). `phone` is E.164, `timeZone` an IANA zone, `goals` at most 8. The
  change and an audit entry (`profile.updated`, field names only) are written in one transaction.
- `GET /me/attendance` lists the caller's recorded attendance, newest class first: each entry is
  `{ id, class, batch, status, connectedSeconds, scheduledSeconds, corrected }`. `rate` is
  (present + half of partial) ÷ (total − excused), or `null` with nothing to count.

### Notifications and push (Phase 6)

| Endpoint                         | Auth | Body or query                                                     | Success                                                    |
| -------------------------------- | ---- | ----------------------------------------------------------------- | ---------------------------------------------------------- |
| `GET /me/notifications`          | 🔒   | `?unread=true\|false&limit=1–100&cursor`                          | `200 { data: InboxNotification[], page, unreadCount }`     |
| `POST /me/notifications/read`    | 🔒   | `{ ids: uuid[] }` (1–100) or `{ all: true }`                      | `200 { data: { updated, unreadCount } }`                   |
| `POST /me/push-tokens`           | 🔒   | `{ token, platform: "ios"\|"android", deviceName?, appVersion? }` | `200 { data: { id, platform, deviceName, registeredAt } }` |
| `DELETE /me/push-tokens/{token}` | 🔒   | none                                                              | `200 { data: { removed } }`                                |

- An inbox entry is `{ id, category, title, body, path, createdAt, readAt }`. `category` is
  `class`, `batch`, `billing`, `account` or `system`. `path` is an app route built on the server
  from validated ids (`/classes/{id}`, `/membership/{paymentId}`, `/groups/{batchId}`,
  `/batches/{batchId}`, `/membership`) or `null`; never an external URL.
- `token` must be an Expo push token (`ExponentPushToken[…]` or `ExpoPushToken[…]`). Registering
  binds the token to the caller's **session**: pushes stop when that session ends (sign-out,
  expiry, suspension), and registering it from another account moves it. Each account keeps its
  newest devices active and retires older ones. The app calls `DELETE` before signing out.
- Notifications are written with the event that causes them (class started, announcement,
  payment captured, failed or refunded, membership ending) and pushed after the response. Push data
  is `{ path, notificationId }` only. Pushing is off unless `EXPO_PUSH_ENABLED=true`; the inbox
  works either way.

### Admin

| Endpoint                            | Auth                           | Input                                                                                                    | Success               |
| ----------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------- | --------------------- |
| `GET /admin/users`                  | 🅰 `[users.read]`               | query `q?`, `role?`, `status?`, `limit` (1–100, default 25), `cursor?`                                   | `200` list of users   |
| `GET /admin/users/{userId}`         | 🅰 `[users.read]`               | `userId` (uuid)                                                                                          | `200 { data: user }`  |
| `PATCH /admin/users/{userId}`       | 🅰 `[users.manage]`             | `{ role?, status?: "active" \| "suspended", reason }` (role or status required, reason 3–500 characters) | `200 { data: user }`  |
| `POST /admin/users/invite`          | 🅰 super admin `[users.manage]` | `{ name, email, role: "instructor" }` (strict)                                                           | `201 { data: user }`  |
| `POST /admin/users/{userId}/invite` | 🅰 super admin `[users.manage]` | `userId` (uuid), no body                                                                                 | `200 { data: user }`  |
| `GET /admin/audit-logs`             | 🅰 `[audit_logs.read]`          | query `entityType?`, `entityId?`, `actorId?`, `limit` (1–100, default 50), `cursor?`                     | `200` list of entries |

- A user is `{ id, name, email, emailVerified, role, status, createdAt, lastActiveAt,
invitePending }`. `invitePending` is true while an invited account has no password yet. `q`
  searches name and email (case-insensitive; `%` and `_` are matched literally).
- An audit entry is `{ id, actorId, action, entityType, entityId, before, after, requestId,
createdAt }`.
- `PATCH /admin/users/{userId}` runs in one transaction with the audit entry
  (`user.access_changed`, with the reason). It refuses (`422 BUSINESS_RULE_VIOLATION`) to remove
  your own admin access, or to demote or suspend the last active admin. Suspending a user ends
  all their sessions at once. Making someone an instructor creates their instructor profile.
- `POST /admin/users/invite` creates an active instructor (email counted as confirmed) with its
  profile, plus a single-use link to choose the first password (the reset-password page with
  `&invite=1`, valid 7 days), and audits `user.invited`, all in one transaction. The email is
  sent only after the commit. Only `instructor` can be invited (admins come from the seed or CLI).
  An existing email is `409 CONFLICT`. Until the link is used the account can't sign in; the
  link is redeemed with `POST /auth/reset-password`. If the email can't be sent the account still
  exists and the answer is `503 SERVICE_UNAVAILABLE`: resend the invite.
- `POST /admin/users/{userId}/invite` replaces the link (the old one stops working), audits
  `user.invite_resent` and emails the new one. It is `422 BUSINESS_RULE_VIOLATION` once the user
  has a password, or while the account is suspended.
- Invites and resends share a limit of 20 an hour per admin (`429 RATE_LIMITED`). Any other role
  gets `403`, even one granted `users.manage`.
- A malformed `userId` is `400`; an unknown one is `404`. A tampered cursor is `400`.
- Instructors and students get `403 FORBIDDEN` on every admin endpoint.

### Batches (Phase 3)

Service: `packages/core/src/services/batches.ts`. Every batch-scoped endpoint first loads the
caller's place in the batch. A caller who isn't an admin, an assigned instructor or an active
student of the batch gets `404 NOT_FOUND`, so batch ids can't be probed. Every change runs in one
transaction with its audit entry (`batch.*` actions), and the batch row is locked while it changes.

| Endpoint                                     | Auth                                                          | Input                                                                                                                               | Success                                          |
| -------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `GET /batches`                               | 🔒 (🅸 `[batches.read_assigned]`, 🆂 `[batches.read_enrolled]`) | query `status?`, `q?`, `limit` (1–100, default 50), `cursor?`                                                                       | `200` list of batch summaries                    |
| `POST /batches`                              | 🅰 `[batches.manage]`                                          | `{ name, description?, level?, timeZone?, capacity, defaultMode?, startsOn?, postingMode?, status?: "draft" \| "active", slug? }`   | `201 { data: batch }`                            |
| `GET /batches/{id}`                          | 🔒 member                                                     | none                                                                                                                                | `200 { data: batch }`                            |
| `PATCH /batches/{id}`                        | 🅰, 🅸 `[messages.moderate]`                                    | any of the create fields plus `status` (`draft`, `active`, `archived`). Instructors may change only `description` and `postingMode` | `200 { data: batch }`                            |
| `PUT /batches/{id}/instructors`              | 🅰 `[batches.manage]`                                          | `{ primaryInstructorId, assistantInstructorIds?: uuid[] (≤ 5) }`                                                                    | `200 { data: batch }`                            |
| `GET /batches/{id}/members`                  | 🔒 member                                                     | query `status`: `active` (default) or `all` (staff only, includes removed and past members)                                         | `200 { data: member[] }`                         |
| `POST /batches/{id}/students`                | 🅰, 🅸 `[batch_members.manage_assigned]`                        | `{ studentId }`                                                                                                                     | `201 { data: member }`                           |
| `DELETE /batches/{id}/students/{studentId}`  | 🅰, 🅸 `[batch_members.manage_assigned]`                        | none                                                                                                                                | `200 { data: { message } }`                      |
| `GET /batches/{id}/schedules`                | 🔒 member                                                     | none                                                                                                                                | `200 { data: schedule[] }`                       |
| `POST /batches/{id}/schedules`               | 🅰, 🅸 `[classes.manage_assigned]`                              | `{ weekdays: (0–6)[], startTime: "HH:MM", durationMinutes (15–240), mode?, validFrom, validUntil? }`                                | `201 { data: schedule }`                         |
| `PATCH /batches/{id}/schedules/{scheduleId}` | 🅰, 🅸 `[classes.manage_assigned]`                              | `{ validUntil }`: ends the rule                                                                                                     | `200 { data: schedule }`                         |
| `GET /batches/{id}/sessions`                 | 🔒 member                                                     | query `from?`, `to?` (default: now to 28 days ahead, at most 92 days)                                                               | `200 { data: session[] }`                        |
| `GET /batches/{id}/attendance`               | 🅰, 🅸 `[attendance.manage_assigned]`                           | query `days` (1–365, default 30)                                                                                                    | `200 { data: { from, to, sessions, students } }` |
| `GET /batches/{id}/history`                  | 🅰, 🅸 (staff of the batch)                                     | query `limit`, `cursor?`                                                                                                            | `200` list of audit entries for the batch        |

- A **batch** is `{ id, name, slug, description, level, timeZone, capacity, activeStudents,
defaultMode, status, postingMode, startsOn, primaryInstructor, assistantInstructors, schedules,
nextSession, viewerRole, createdAt }`. `viewerRole` is `admin`, `instructor` or `student`.
- A **member** is `{ membershipId, userId, name, email, memberRole, status, joinedAt, leftAt,
mutedUntil, subscriptionActive }`. `email` and `subscriptionActive` are only filled in for staff;
  students see `null`.
- **Weekdays** are `0` (Sunday) to `6` (Saturday). `startTime` is local time in the batch's time
  zone. Session times are UTC.
- **Enrollment** refuses (`422 BUSINESS_RULE_VIOLATION`) when the batch is archived or full, or
  when the student's account isn't active. An id that isn't a student is `404`. Enrolling someone
  who is already in the batch is `409 CONFLICT`. The student is notified.
  Removing a student sets the membership to `removed` (the row is kept) and notifies them.
- **Capacity** can't go below the number of active students. Archiving a batch cancels its future
  scheduled sessions and makes the group read-only.
- **Schedules.** Creating a rule generates its sessions for the next 28 days at once. Ending a rule
  cancels its sessions after `validUntil`. The cron job below keeps the window rolling. Generation is
  idempotent: unique `(schedule_id, starts_at)` means a second run creates nothing.

### Group communication (Phase 3)

Service: `packages/core/src/services/groups.ts`. Each batch has one group. Access is decided on the
server on every request:

- **Members only.** Non-members (including instructors of other batches) get `404 NOT_FOUND` on
  every group endpoint, attachments included.
- **Subscription policy (D-38).** A student needs an **active base subscription** to read or post.
  Without one, every group endpoint returns `403 SUBSCRIPTION_REQUIRED`, and `GET /groups` lists the
  group as `access: "subscription_required"` with no message preview. The student keeps their place
  in the batch. Instructors and admins need no subscription.
- **Posting** also needs the batch to be active (not draft or archived), the group's
  `postingMode` to allow it (`instructors` = only staff post), and the member not to be muted.
  Otherwise `403 FORBIDDEN` with a message saying why. `GET /batches/{id}/group` returns
  `viewer.canPost` and `viewer.postingBlockedReason` so clients can explain before the user types.

| Endpoint                                             | Auth                           | Input                                                                         | Success                                                                |
| ---------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `GET /groups`                                        | 🔒                             | none                                                                          | `200 { data: groupSummary[] }`, latest activity first                  |
| `GET /batches/{id}/group`                            | 🔒 member                      | none                                                                          | `200 { data: { group, timeZone, viewer, announcements, serverTime } }` |
| `GET /batches/{id}/messages`                         | 🔒 member                      | query `limit` (1–100, default 50), `cursor?`                                  | `200` list, newest first                                               |
| `POST /batches/{id}/messages`                        | 🔒 member `[messages.post]`    | `{ body? (≤ 4000), replyToId?, attachmentIds?: uuid[] (≤ 5) }`, text or files | `201 { data: message }`                                                |
| `GET /batches/{id}/messages/updates`                 | 🔒 member                      | query `since` (ISO time), `wait` (`true` default)                             | `200 { data: { messages, announcements, serverTime } }`                |
| `POST /batches/{id}/messages/read`                   | 🔒 member                      | `{ lastReadAt? }` (default now)                                               | `200 { data: { lastReadAt } }`                                         |
| `DELETE /batches/{id}/messages/{messageId}`          | 🔒 author, or moderator        | none                                                                          | `200 { data: message }` (a tombstone)                                  |
| `POST /batches/{id}/attachments`                     | 🔒 member who can post         | `multipart/form-data` with one `file` field                                   | `201 { data: attachment }`                                             |
| `GET /attachments/{attachmentId}`                    | 🔒 member                      | none                                                                          | `200` file bytes                                                       |
| `GET /batches/{id}/announcements`                    | 🔒 member                      | none                                                                          | `200 { data: announcement[] }`                                         |
| `POST /batches/{id}/announcements`                   | 🅰, 🅸 `[announcements.publish]` | `{ title (1–120), body (1–4000), pinned? (default true) }`                    | `201 { data: announcement }`                                           |
| `PATCH /batches/{id}/announcements/{announcementId}` | 🅰, 🅸 `[announcements.publish]` | `{ pinned }`                                                                  | `200 { data: announcement }`                                           |
| `POST /batches/{id}/members/{userId}/mute`           | 🅰, 🅸 `[messages.moderate]`     | `{ minutes (5 to 43 200), reason (3–500) }`                                   | `200 { data: { userId, mutedUntil } }`                                 |
| `DELETE /batches/{id}/members/{userId}/mute`         | 🅰, 🅸 `[messages.moderate]`     | none                                                                          | `200 { data: { userId, mutedUntil: null } }`                           |

- A **message** is `{ id, batchId, author: { id, name, role }, body, replyTo, attachments,
createdAt, updatedAt, deleted, deletedByModerator, mine }`. A deleted message keeps its id and
  time but has `body: null` and no attachments, so every client can show "message deleted" in place.
- **Realtime (D-36).** `GET …/messages/updates?since=` is a long poll. With `wait=true` the server
  holds the request for up to 25 seconds and answers as soon as a message or announcement is
  created, edited or deleted after `since`. Clients pass the previous `serverTime` as the next
  `since` and merge by id (newer `updatedAt` wins). `runGroupFeed` in `@repo/api-client` does this
  for web and mobile, backs off on network errors and stops on `403`/`404`.
- **Unread counts** come from `batch_message_reads.last_read_at`. Posting moves your own marker
  forward. `POST …/read` never moves it backwards.
- **Moderation.** Authors may delete their own messages. Moderators (the batch's instructors and
  admins) may delete other members' messages, except that only an admin may delete an admin's
  message. Instructors may mute students; only an admin may mute an instructor; nobody can mute
  themselves. Moderator deletions (`group.message_deleted`, with a 200-character preview) and mutes
  (`group.member_muted` with the reason, `group.member_unmuted`) are audit logged. A muted member
  can still read.
- **Announcements** are pinned by default, appear at the top of the group, and create an in-app
  notification for every active member except the author.
- **Attachments (D-37).** Upload first, then send the returned ids with the message (an
  attachment can be used once, by its uploader, in the same batch). Limits: 4 MB per file, 5 per
  message. Allowed types are JPEG, PNG and WebP images, and PDF, `.docx`, `.xlsx`, `.pptx` and plain
  text documents. The type is **detected from the file's bytes**, not from its name or the declared
  content type, so an HTML page named `photo.png` is refused (`400 VALIDATION_FAILED`). Downloads are
  served only through `GET /attachments/{id}` after the same membership and subscription checks,
  with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`,
  `Cache-Control: private`, images `inline` and documents as `attachment`. Unsent uploads are
  visible only to their uploader.
- **Rate limits.** 30 messages per minute and 20 uploads per 10 minutes per user
  (`429 RATE_LIMITED` with `Retry-After`).

### Live classes (Phase 4)

Service: `packages/core/src/classroom/service.ts` (D-39). One engine serves Regular, Interactive and
Premium classes. Every permission is computed on the server from the class mode, the caller's role
in the batch, their entitlements (from the database), host decisions and recording consent; the
join token carries exactly those grants, so LiveKit enforces them. Without the `LIVEKIT_*` server
variables, endpoints that need LiveKit answer `503 SERVICE_UNAVAILABLE`.

- **Roles.** Hosts are the batch's instructors (`classes.manage_assigned`) and admins. Students are
  active student members (`classes.join`). Anyone else gets `404 NOT_FOUND`; a former student of
  the batch gets `403 NOT_ENROLLED`.
- **Join refusals** use stable codes: `403 SUBSCRIPTION_REQUIRED` (checked first), `403
ADDON_REQUIRED` (Premium class without Premium), `403 NOT_ENROLLED`, `403 FORBIDDEN` with
  `details.reason: "REMOVED"`, and `422 BUSINESS_RULE_VIOLATION` with `details.reason` one of
  `TOO_EARLY`, `NOT_STARTED`, `ENDED`, `CANCELLED`, `LOCKED`. `GET /classes/{id}` reports the same
  result in `viewer.access` (`{ allowed: false, reason, message }`) without throwing.
- **Tokens** are valid 10 minutes for one room, identity = user id, attributes `{ role }` set by the
  server. They never carry `roomAdmin`, `roomRecord`, `roomCreate` or `canUpdateOwnMetadata`.
  Connected clients get refreshed tokens from LiveKit; after a disconnect, call `join` again.

| Endpoint                                     | Auth                                      | Input                                                                                                                                                                                          | Success                                                                                               |
| -------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `GET /classes`                               | 🔒                                        | query `from?`, `to?` (ISO; default yesterday to +14 days; ≤ 92 days)                                                                                                                           | `200 { data: classListItem[] }` (with the caller's `role`)                                            |
| `GET /classes/{id}`                          | 🔒 member                                 | none                                                                                                                                                                                           | `200 { data: classDetail }`                                                                           |
| `POST /classes/{id}/join`                    | 🔒 member `[classes.join]`                | none                                                                                                                                                                                           | `200 { data: { serverUrl, token, expiresAt, identity, permissions, limitedBy, class } }`              |
| `POST /classes/{id}/start`                   | 🅰, 🅸 `[classes.manage_assigned]`          | none                                                                                                                                                                                           | `200 { data: classDetail }` (idempotent while live)                                                   |
| `POST /classes/{id}/end`                     | 🅰, 🅸 `[classes.manage_assigned]`          | none                                                                                                                                                                                           | `200 { data: classDetail }`; closes the room, stops recording, records attendance                     |
| `POST /classes/{id}/hand`                    | 🆂 in the room                             | `{ raised: boolean }`                                                                                                                                                                          | `200 { data: { raised } }`                                                                            |
| `POST /classes/{id}/controls`                | 🅰, 🅸 `[classes.manage_assigned]`          | `{ action: "lock", locked }` \| `{ action: "lower_all_hands" }` \| `{ action: "mute_all" }` (Premium) \| `{ action: "spotlight", userId \| null }` (not Regular)                               | `200 { data: classDetail }`                                                                           |
| `POST /classes/{id}/participants/{userId}`   | 🅰, 🅸 `[classes.manage_assigned]`          | `{ action: "mute", source: "camera" \| "microphone" \| "screen_share" }` \| `lower_hand` \| `remove` \| `readmit` \| `{ action: "set_devices", camera?, microphone?, screenShare? (Premium) }` | `200 { data: { ok: true } }`                                                                          |
| `PUT /classes/{id}/recording-consent`        | 🆂 `[classes.join]`, Premium class         | `{ granted: boolean }`                                                                                                                                                                         | `200 { data: classDetail }`                                                                           |
| `POST /classes/{id}/recording`               | 🅰, 🅸 `[classes.manage_assigned]`, Premium | `{ action: "start" \| "stop" }`                                                                                                                                                                | `200 { data: recording }`; `422` with `details.pendingConsent` if a student in the room hasn't agreed |
| `GET /classes/{id}/attendance`               | 🅰, 🅸 `[attendance.manage_assigned]`       | none                                                                                                                                                                                           | `200 { data: { final, thresholdPercent, scheduledSeconds, entries } }`                                |
| `PATCH /classes/{id}/attendance/{studentId}` | 🅰, 🅸 `[attendance.manage_assigned]`       | `{ status, reason (3–500) }`, after the class ends                                                                                                                                             | `200 { data: entry }` (audit logged)                                                                  |
| `POST /webhooks/livekit`                     | LiveKit signature                         | raw LiveKit event                                                                                                                                                                              | `200 { data: { handled } }`; `401` for a bad signature                                                |

- `permissions` is `{ mode, role, canPublishCamera, canPublishMicrophone, canScreenShare,
canRaiseHand, canChat, layouts, canModerate, canUseAdvancedControls, canRecord, maxVideoQuality }`.
  `limitedBy` says why a student has fewer than the mode offers: `ADDON_REQUIRED` (watch-only in an
  Interactive class, D-04), `HOST_RESTRICTED`, or `RECORDING_CONSENT` (watching hidden while a
  recording runs, D-41).
- **Webhook.** The `Authorization` header must be a JWT signed with `LIVEKIT_API_SECRET` whose
  `sha256` claim matches the raw body (1 MB limit). Each event id is processed once, in one
  transaction with its effects. Events for rooms the app didn't create are acknowledged and
  ignored. Handled: `participant_joined`, `participant_left`, `participant_connection_aborted`,
  `room_finished`, `egress_started|updated|ended`.
- Rate limits: join 20/min, hand 30/min, host actions 120/min per user (`429` with `Retry-After`).
- Host actions, start, end, lock, recording and consent changes, and attendance corrections are
  written to the audit log (`class.*`, `attendance.correct`).

### Payments and subscriptions (Phase 5)

Services: `packages/core/src/billing/service.ts` (students, webhook, cron) and `admin.ts` (admin).
Payments use Razorpay Orders (D-43). **Access starts only after a verified, captured payment**
(D-44): a Checkout success shown in the browser is not proof of payment. Without the `RAZORPAY_*`
server variables, checkout answers `503 SERVICE_UNAVAILABLE`; everything else still works.

- **Prices come from the server.** Checkout bodies are strict (`{ planId?, addonIds[] }`): an
  extra field such as `amountPaise` is a `400 VALIDATION_FAILED`. Quotes and orders are priced
  from the database, and `verify` checks the paid amount, currency and order against the stored
  payment.
- **Idempotency.** Send an `Idempotency-Key` header with `POST /checkout/orders` (8–100
  letters, digits, `-` or `_`; the web app sends a fresh UUID per attempt). The same key from the
  same student returns the same order, so a retry never creates a second one.
- **Refusals** use stable codes: `403 FORBIDDEN` (not a student account), `403 SUBSCRIPTION_REQUIRED`
  (an add-on alone without a current plan), `422 BUSINESS_RULE_VIOLATION` (a plan or add-on off
  sale, Premium with Interactive, an add-on already held), `400 VALIDATION_FAILED` (a bad
  signature, which is also audit logged as `payment.signature_rejected`, or a payment that doesn't
  match the order), `404 NOT_FOUND` (another student's payment, which is never confirmed to
  exist).
- Rate limits: checkout (quote and orders) 10/min, verify 30/min per user.

| Endpoint                                    | Auth                         | Input                                                                                          | Success                                                                                                      |
| ------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /plans`                                | 🌐                           | none                                                                                           | `200 { data: { plans, addons } }` (on sale only)                                                             |
| `GET /me/membership`                        | 🆂 `[subscriptions.read_own]` | none                                                                                           | `200 { data: membership }`: state, current plan, renewals, add-ons, days left, add-ons buyable now           |
| `POST /checkout/quote`                      | 🆂 `[subscriptions.purchase]` | `{ planId?, addonIds[] }`                                                                      | `200 { data: quote }`: lines, periods, total                                                                 |
| `POST /checkout/orders`                     | 🆂 `[subscriptions.purchase]` | header `Idempotency-Key?`; `{ planId?, addonIds[] }`                                           | `201 { data: { paymentId, receiptNumber, quote, razorpay: { keyId, orderId, amountPaise, … } } }`            |
| `POST /checkout/verify`                     | 🆂 `[subscriptions.purchase]` | `{ paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }`                         | `200 { data: { payment, membership } }`; `payment.status` stays `pending` until Razorpay reports it captured |
| `POST /checkout/orders/{paymentId}/cancel`  | 🆂 `[subscriptions.purchase]` | none                                                                                           | `200 { data: paymentDetail }` (a capture reported later still activates)                                     |
| `GET /me/payments`                          | 🆂 `[payments.read_own]`      | query `limit?`, `cursor?`                                                                      | `200 { data: paymentSummary[], page }`                                                                       |
| `GET /me/payments/{id}`                     | 🆂 `[payments.read_own]`      | none                                                                                           | `200 { data: paymentDetail }` with `receipt` once captured                                                   |
| `GET /admin/plans`, `POST /admin/plans`     | 🅰 `[plans.manage]`           | create: `{ code, name, durationMonths (1–36), pricePaise, entitlements (with live.base), … }`  | `200 { data: adminPlan[] }`, `201 { data: adminPlan }`                                                       |
| `PATCH /admin/plans/{id}`                   | 🅰 `[plans.manage]`           | any of name, description, durationMonths, pricePaise, entitlements, active, …, `reason?`       | `200 { data: adminPlan }`; changes apply to new purchases only                                               |
| `GET /admin/addons`, `POST /admin/addons`   | 🅰 `[plans.manage]`           | create: `{ code, name, entitlement, monthlyPricePaise, … }`                                    | `200 { data: adminAddon[] }`, `201 { data: adminAddon }`                                                     |
| `PATCH /admin/addons/{id}`                  | 🅰 `[plans.manage]`           | any of name, description, monthlyPricePaise, active, …, `reason?`                              | `200 { data: adminAddon }`                                                                                   |
| `GET /admin/payments`                       | 🅰 `[payments.read_all]`      | query `status?`, `q?` (name, email, receipt, Razorpay id), `needsReview?`, `limit?`, `cursor?` | `200 { data: adminPayment[], page }`                                                                         |
| `GET /admin/payments/{id}`                  | 🅰 `[payments.read_all]`      | none                                                                                           | `200 { data: adminPaymentDetail }` with webhook events and access periods                                    |
| `GET /admin/subscriptions`                  | 🅰 `[subscriptions.manage]`   | query `status?`, `kind?`, `q?`, `expiringWithinDays?`, `limit?`, `cursor?`                     | `200 { data: adminSubscriptionItem[], page }`                                                                |
| `POST /admin/subscriptions/{itemId}/extend` | 🅰 `[subscriptions.manage]`   | `{ days (1–365), reason (3–500) }`, base plan items only                                       | `200 { data: { items } }` (audit logged)                                                                     |
| `POST /admin/subscriptions/grant`           | 🅰 `[subscriptions.manage]`   | `{ studentId, planId, months?, addonIds[], reason (3–500) }`                                   | `201 { data: { items } }`; complimentary, no payment (audit logged)                                          |
| `GET /admin/reports/subscriptions`          | 🅰 `[reports.read]`           | none                                                                                           | `200 { data: subscriptionReport }`: members, plan mix, 30-day sales, 12-month revenue                        |
| `POST /webhooks/razorpay`                   | Razorpay signature           | raw Razorpay event                                                                             | `200 { data: { status: "processed" \| "ignored" \| "duplicate" } }`; `401` for a bad signature               |

- **Webhook.** `X-Razorpay-Signature` must be the HMAC-SHA256 of the exact raw body (1 MB limit)
  with `RAZORPAY_WEBHOOK_SECRET`, compared in constant time, before anything is parsed. Each
  `x-razorpay-event-id` is processed once, in one transaction with its effects. Handled:
  `payment.authorized` (captured for the server's amount), `payment.captured`, `order.paid`,
  `payment.failed`, `refund.processed` and `payment.refunded` (full refunds revoke access; partial
  refunds are flagged for review). Card, VPA, email and phone details are dropped before the event
  is stored.
- Plan and add-on changes (`plan.*`, `addon.*` with before and after values), extensions
  (`subscription.extended`), grants (`subscription.granted`) and checkout cancellations are written
  to the audit log.

### Internal jobs

| Endpoint                                         | Auth                                 | Success                                                          |
| ------------------------------------------------ | ------------------------------------ | ---------------------------------------------------------------- |
| `GET` or `POST /internal/cron/generate-sessions` | `Authorization: Bearer $CRON_SECRET` | `200 { data: { batches, sessions } }`                            |
| `GET` or `POST /internal/cron/close-classes`     | `Authorization: Bearer $CRON_SECRET` | `200 { data: { ended } }`                                        |
| `GET` or `POST /internal/cron/billing`           | `Authorization: Bearer $CRON_SECRET` | `200 { data: { movedToGrace, expired, reconciled, abandoned } }` |
| `GET` or `POST /internal/cron/notifications`     | `Authorization: Bearer $CRON_SECRET` | `200 { data: { notifications, sent, failed, tokensDisabled } }`  |

`generate-sessions` extends every active batch's sessions to the rolling 28-day window (daily).
`close-classes` ends classes still live 30 minutes after their scheduled end (every 5–15 minutes).
`billing` moves ended plans and add-ons to grace or expired, asks Razorpay about orders left
pending, failed or cancelled (5 minutes to 3 days old) and settles any it reports captured, and
abandons checkouts pending for 24 hours (every 10–15 minutes). `notifications` pushes queued
notifications the after-response dispatch missed, at most once each, and disables tokens Expo
reports as no longer registered (every 1–5 minutes). All are idempotent. The secret is
compared in constant time. Without `CRON_SECRET` configured, or with a wrong secret, the route
answers `404`. The Vercel Cron entry is added with the deployment configuration (Phase 8).

## 3. Planned endpoints

These are designed but not built yet. Each lands in the roadmap phase for its feature, with tests.

**Me (later phases)**

- 🔒 `POST /me/avatar/upload-url`, `GET|PUT /me/notification-preferences`
- 🆂 `GET /me/entitlements`: computed server-side, for display only
- 🆂 `GET /me/batches` (classes: `GET /classes` and attendance: `GET /me/attendance`, implemented)

**Users and instructors** 🅰

- `GET /admin/instructors` (invites are implemented: `POST /admin/users/invite`)

**Batches** (the rest is implemented above)

- 🆂 `POST /batches/{id}/join-requests` (D-08), 🅰🅸 approve or decline
- 🅸 a student search scoped to instructors, so instructors can enroll from the app (the
  enrollment endpoint already accepts them)

**Classes** (the rest is implemented above)

- 🅰🅸 `POST /batches/{id}/classes` (ad hoc), `PATCH /classes/{id}` (reschedule, mode), `POST /classes/{id}/cancel`
- 🆂 `GET /classes/{id}/recordings` with short-lived playback URLs (`recordings.access`)

**Group communication** (the rest is implemented above)

- 🔒 `PATCH /batches/{id}/messages/{messageId}` (edit), `POST …/reactions`
- 🔒 `POST /batches/{id}/realtime-token`: a scoped token if the realtime transport moves to Ably (D-07)

**Materials and recordings**

- 🔒 `GET /batches/{id}/materials`, 🅰🅸 `POST /batches/{id}/materials`, `POST /materials/upload-url`, `DELETE /materials/{id}`
- 🔒 `GET /materials/{id}/download-url`, `GET /recordings/{id}/playback-url` (entitlement checked)

**Webhooks and internal** (no session; signature or secret verified)

- `POST /internal/cron/{job}` for the other jobs (renewal reminders, Phase 6)

**Admin dashboard and reports** 🅰

- `GET /admin/metrics/overview` (active subscribers, MRR-equivalent, churn, upcoming classes)
- `GET /admin/reports/payments?from&to&format=csv|json`, `GET /admin/reports/attendance`
- `GET|PUT /admin/settings/{key}`, `GET /admin/audit-logs`
