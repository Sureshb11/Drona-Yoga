# Database

PostgreSQL on **Neon** in deployed environments, accessed with **Drizzle ORM**. Local development
and tests can use **PGlite** (Postgres compiled to WebAssembly) so that no credentials are needed.

- Schema: `packages/db/src/schema/*.ts` (one file per module; relations in `relations.ts`)
- Migrations: `packages/db/migrations/*.sql` (generated, reviewed and committed)
- Client: `createDatabase(url)` in `packages/db/src/client.ts`
- Seed: `packages/core/src/seed/development.ts`

This file describes the schema as implemented in migrations `0000` to `0007`. Enum value lists live
in `packages/contracts` (`src/enums.ts` and `src/entities/*.ts`), and the Postgres enums are built
from them, so the two can't drift apart.

## 1. Conventions

- **Keys.** Primary keys are `uuid` with `gen_random_uuid()` (v4). Exceptions: `roles.key`,
  `permissions.key` and `role_permissions (role_key, permission_key)` use natural keys, and
  `rate_limits` uses `(key, window_start)`.
- **Timestamps.** Every table has `created_at` and `updated_at` (`timestamptz`, UTC). The
  `set_updated_at` trigger sets `updated_at` on every UPDATE, whatever the client sends. Drizzle also
  sets it (`$onUpdate`) so the returned row is current.
- **Money** is an `integer` number of paise, plus `currency char(3)` (default `INR`). Checks keep
  amounts positive.
- **Deletion.** Foreign keys default to `ON DELETE RESTRICT`, so deleting a parent can never quietly
  remove financial, attendance or membership history. Only rows that are useless without their
  user cascade: `sessions`, `accounts` and `notifications`. Business records change by status
  (`status`, `left_at`, `deleted_at`) instead of being deleted.
- **Append-only tables.** Database triggers reject DELETE and TRUNCATE on `payments`,
  `payment_events`, `subscriptions`, `student_subscriptions`, `attendance_records`,
  `batch_members`, `audit_logs`, `class_attendance_segments`, `class_recordings` and
  `class_recording_consents`, and reject UPDATE on `audit_logs` (SQLSTATE `23001`). This holds
  for every client, including a psql session, not just the app.
- **Invariants in the database.** Unique indexes, partial unique indexes and CHECK constraints
  enforce the rules below even if application code has a bug. Services catch unique violations
  (`23505`) and return `CONFLICT`.
- **Case-insensitive email.** `users_email_lower_key` is a unique index on `lower(email)`. The app
  also lower-cases email before storing it.

## 2. Relationships

```mermaid
erDiagram
  roles ||--o{ users : "role"
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : "granted by"
  users ||--o{ sessions : has
  users ||--o{ accounts : has
  users ||--|| profiles : has
  users ||--o| instructors : "is (instructor)"
  users ||--o| students : "is (student)"
  batches ||--o{ batch_members : has
  users ||--o{ batch_members : "belongs to"
  batches ||--o{ class_schedules : has
  batches ||--o{ class_sessions : has
  class_schedules ||--o{ class_sessions : generates
  class_sessions ||--o{ attendance_records : has
  users ||--o{ attendance_records : attends
  class_sessions ||--o{ class_attendance_segments : "connections"
  class_sessions ||--o{ class_participant_controls : "host decisions"
  class_sessions ||--o{ class_recording_consents : "consents"
  class_sessions ||--o{ class_recordings : "recordings"
  users ||--o{ subscriptions : buys
  subscriptions ||--o{ student_subscriptions : contains
  subscription_plans ||--o{ student_subscriptions : "plan item"
  subscription_addons ||--o{ student_subscriptions : "add-on item"
  student_subscriptions ||--o{ student_subscriptions : "add-on of"
  subscriptions ||--o{ payments : "paid by"
  payments ||--o{ payment_events : webhooks
  batches ||--o{ batch_messages : has
  batches ||--o{ announcements : has
  batches ||--o{ learning_materials : has
  class_sessions ||--o{ learning_materials : "optional"
  users ||--o{ notifications : receives
  users ||--o{ audit_logs : "acts in"
```

Every foreign key:

| Table                                                                                                     | Column                     | References                 | On delete                  | Meaning                                             |
| --------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------- | -------------------------- | --------------------------------------------------- |
| `users`                                                                                                   | `role`                     | `roles.key`                | restrict (update cascades) | The user's single role                              |
| `role_permissions`                                                                                        | `role_key`                 | `roles.key`                | cascade                    | Grant belongs to a role                             |
| `role_permissions`                                                                                        | `permission_key`           | `permissions.key`          | cascade                    | Grant names a permission                            |
| `sessions`                                                                                                | `user_id`                  | `users.id`                 | cascade                    | Login session                                       |
| `accounts`                                                                                                | `user_id`                  | `users.id`                 | cascade                    | Credential (password hash) or future OAuth link     |
| `profiles`                                                                                                | `user_id` (unique)         | `users.id`                 | restrict                   | 1:1 contact details and time zone                   |
| `instructors`                                                                                             | `user_id` (unique)         | `users.id`                 | restrict                   | 1:1 teaching profile                                |
| `students`                                                                                                | `user_id` (unique)         | `users.id`                 | restrict                   | 1:1 practice profile                                |
| `batches`                                                                                                 | `created_by`               | `users.id`                 | restrict                   | Admin who created it                                |
| `batch_members`                                                                                           | `batch_id`                 | `batches.id`               | restrict                   | Membership in a batch                               |
| `batch_members`                                                                                           | `user_id`                  | `users.id`                 | restrict                   | Member (instructor or student)                      |
| `batch_members`                                                                                           | `added_by`                 | `users.id`                 | restrict                   | Who added the member                                |
| `class_schedules`                                                                                         | `batch_id`                 | `batches.id`               | restrict                   | Recurring rule for a batch                          |
| `class_sessions`                                                                                          | `batch_id`                 | `batches.id`               | restrict                   | One class occurrence                                |
| `class_sessions`                                                                                          | `schedule_id`              | `class_schedules.id`       | restrict                   | Generating rule (null for ad hoc classes)           |
| `class_sessions`                                                                                          | `instructor_id`            | `users.id`                 | restrict                   | Teacher for this class                              |
| `attendance_records`                                                                                      | `class_session_id`         | `class_sessions.id`        | restrict                   | Attendance for one class                            |
| `attendance_records`                                                                                      | `student_id`               | `users.id`                 | restrict                   | The student                                         |
| `attendance_records`                                                                                      | `corrected_by`             | `users.id`                 | restrict                   | Instructor or admin who corrected it                |
| `class_attendance_segments`, `class_participant_controls`, `class_recording_consents`, `class_recordings` | `class_session_id`         | `class_sessions.id`        | restrict                   | Per-class classroom state (Phase 4)                 |
| `class_attendance_segments`, `class_participant_controls`, `class_recording_consents`                     | `user_id`                  | `users.id`                 | restrict                   | The participant                                     |
| `class_participant_controls`                                                                              | `removed_by`               | `users.id`                 | restrict                   | Host who removed them                               |
| `class_recordings`                                                                                        | `started_by`, `stopped_by` | `users.id`                 | restrict                   | Host who started or stopped it                      |
| `subscriptions`                                                                                           | `student_id`               | `users.id`                 | restrict                   | Buyer                                               |
| `subscriptions`                                                                                           | `created_by`               | `users.id`                 | restrict                   | Admin, for grants and adjustments                   |
| `student_subscriptions`                                                                                   | `subscription_id`          | `subscriptions.id`         | restrict                   | Item belongs to a purchase or grant                 |
| `student_subscriptions`                                                                                   | `student_id`               | `users.id`                 | restrict                   | Student with access (copied for fast access checks) |
| `student_subscriptions`                                                                                   | `plan_id`                  | `subscription_plans.id`    | restrict                   | Plan item                                           |
| `student_subscriptions`                                                                                   | `addon_id`                 | `subscription_addons.id`   | restrict                   | Add-on item                                         |
| `student_subscriptions`                                                                                   | `parent_item_id`           | `student_subscriptions.id` | restrict                   | The plan item an add-on extends                     |
| `payments`                                                                                                | `student_id`               | `users.id`                 | restrict                   | Payer                                               |
| `payments`                                                                                                | `subscription_id`          | `subscriptions.id`         | restrict                   | What the payment bought (set once paid)             |
| `payment_events`                                                                                          | `payment_id`               | `payments.id`              | restrict                   | Webhook event matched to a payment                  |
| `batch_messages`                                                                                          | `batch_id`                 | `batches.id`               | restrict                   | Group chat message                                  |
| `batch_messages`                                                                                          | `author_id`                | `users.id`                 | restrict                   | Author                                              |
| `batch_messages`                                                                                          | `reply_to_id`              | `batch_messages.id`        | restrict                   | Thread reply                                        |
| `batch_messages`                                                                                          | `deleted_by`               | `users.id`                 | restrict                   | Moderator who hid it                                |
| `announcements`                                                                                           | `batch_id`                 | `batches.id`               | restrict                   | Batch announcement (null = platform-wide)           |
| `announcements`                                                                                           | `author_id`                | `users.id`                 | restrict                   | Author                                              |
| `learning_materials`                                                                                      | `batch_id`                 | `batches.id`               | restrict                   | Material shared with a batch                        |
| `learning_materials`                                                                                      | `class_session_id`         | `class_sessions.id`        | restrict                   | Optional link to one class                          |
| `learning_materials`                                                                                      | `created_by`               | `users.id`                 | restrict                   | Uploader                                            |
| `notifications`                                                                                           | `user_id`                  | `users.id`                 | cascade                    | In-app notification                                 |
| `audit_logs`                                                                                              | `actor_id`                 | `users.id`                 | restrict                   | Who did it (null for system actions)                |

## 3. Tables

### Accounts and access

**`users`** (Better Auth core table): `name`, `email`, `email_verified`, `image`, `role` (FK to
`roles`), `status` (`active`, `invited`, `suspended`), `last_active_at`. Indexes: unique
`lower(email)`, `role`, `created_at`. Sign-up always creates `role = student`; only admins change
roles (`PATCH /admin/users/{id}`).

**`sessions`**: `token` (unique), `user_id`, `expires_at`, `ip_address`, `user_agent`. A session is
created at sign-in and deleted at sign-out, on password reset (all of the user's sessions) and on
suspension.

**`accounts`**: `provider_id` and `account_id` (unique together), `password` (scrypt hash from
Better Auth when `provider_id = credential`), plus OAuth token columns kept for future providers.

**`verifications`**: `identifier`, `value`, `expires_at`. Holds password reset tokens (1 hour, single
use). Email verification uses signed, expiring tokens (24 hours) and doesn't store rows here.

**`roles`**: `key` (`super_admin`, `instructor`, `student`), `name`, `description`.
**`permissions`**: `key` (24 keys, listed in `PERMISSIONS` in contracts), `description`.
**`role_permissions`**: `(role_key, permission_key)`. This table is the runtime source of truth for
what each role may do. Migration `0001` inserts the defaults below, and a test keeps them equal to
`DEFAULT_ROLE_PERMISSIONS` in `packages/core/src/auth/permissions.ts`.

| Role          | Permissions                                                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `student`     | `profile.read_own`, `profile.update_own`, `batches.read_enrolled`, `classes.join`, `attendance.read_own`, `materials.read_enrolled`, `messages.post`, `subscriptions.read_own`, `subscriptions.purchase`, `payments.read_own` |
| `instructor`  | `profile.read_own`, `profile.update_own`, `batches.read_assigned`, `classes.manage_assigned`, `attendance.manage_assigned`, `materials.manage_assigned`, `messages.post`, `messages.moderate`, `announcements.publish`        |
| `super_admin` | All 26, including `users.read`, `users.manage`, `audit_logs.read`, `batches.manage`, `plans.manage`, `subscriptions.manage`, `payments.read_all`, `reports.read` and `settings.manage`                                        |

A permission says what kind of action a role may take. Scope (which batch, whose record) is checked
by the service for that feature, for example "this instructor is assigned to this batch".

### People

**`profiles`** (one per user, created with the account): `phone`, `city`, `time_zone` (default
`Asia/Kolkata`), `bio`.

**`instructors`** (one per instructor user): `slug` (unique, used in the public URL), `title`,
`specialties[]`, `certifications[]`, `languages[]`, `years_experience` (0–80), `is_public`,
`featured`.

**`students`** (one per student user): `experience_level` (`beginner`, `intermediate`, `advanced`),
`goals[]`, `date_of_birth`, emergency contact name and phone.

The student row is created with the account. When an admin changes a user's role, the matching
instructor or student row is created if missing (`ensureRoleRecord`). Rows are kept, never deleted,
when a role changes.

### Batches and classes

**`batches`**: `name`, `slug` (unique), `description`, `level`, `time_zone`, `capacity` (1–500),
`default_mode` (`regular`, `interactive`, `premium`), `status` (`draft`, `active`, `archived`),
`starts_on`, `created_by`, and `posting_mode` (`everyone` or `instructors`: who may post in the
batch group).

**`batch_members`**: one row per (batch, user) membership period. `member_role`
(`primary_instructor`, `assistant_instructor`, `student`) and `status` (`requested`, `active`,
`removed`, `left`), plus `added_by`, `joined_at`, `left_at` and `muted_until` (set by a group
moderator; posting is refused until then).

- `batch_members_live_key`: at most one `requested` or `active` row per (batch, user). A student who
  leaves and rejoins gets a new row, so history is kept.
- `batch_members_one_primary_key`: at most one active primary instructor per batch.
- Rows can't be deleted: leaving or removal is a status change.

**`class_schedules`**: a recurring rule. `weekdays smallint[]` (1–7 entries, `0` = Sunday to
`6` = Saturday, as JavaScript's `getUTCDay`),
`start_time` (local time in the batch's time zone), `duration_minutes` (15–240), `mode`,
`valid_from`, `valid_until` (≥ `valid_from`).

**`class_sessions`**: one class occurrence. `title`, `starts_at` < `ends_at` (UTC), `mode`, `status`
(`scheduled`, `live`, `completed`, `cancelled`), `instructor_id`, `room_name` (unique: the LiveKit
room, a fresh unguessable `class-<uuid>` on every start), `started_at`, `ended_at`,
`cancelled_reason`, `locked_at` (set while a host has locked the room). Unique on `(schedule_id,
starts_at)`, so the session generator can run repeatedly without creating duplicates.

**`attendance_records`**: one per (class session, student), unique. `status` (`present`, `partial`,
`absent`, `excused`), `connected_seconds` (≥ 0), `joined_at`, `left_at`, plus `corrected_by` and
`correction_reason` for manual corrections. Rows can't be deleted. Written when a class ends;
recalculation never overwrites a corrected row (`ON CONFLICT … DO UPDATE … WHERE corrected_by IS
NULL`).

**`class_attendance_segments`** (Phase 4): one row per LiveKit connection, from participant
webhooks. `participant_sid` (unique), `class_session_id`, `user_id`, `joined_at`, `left_at` (null
while connected; ≥ `joined_at`). Attendance is the union of a student's segments. Append-only.

**`class_participant_controls`** (Phase 4): host decisions about one participant in one class,
unique on `(class_session_id, user_id)`: `camera_allowed`, `microphone_allowed` (default true),
`screen_share_allowed` (default false; Premium), `removed_at`, `removed_by`. Read on every join, so
rejoining can't undo them.

**`class_recording_consents`** (Phase 4): a student's answer for one Premium class, unique on
`(class_session_id, user_id)`: `granted`, `decided_at`. Changes are audit logged. Append-only (no
deletes).

**`class_recordings`** (Phase 4): one LiveKit Egress recording. `egress_id` (unique), `status`
(`recording_status`: `starting`, `active`, `stopping`, `completed`, `failed`), `storage_key` in the
private bucket, `started_by`, `stopped_by`, `started_at`, `ended_at`, `duration_seconds`,
`size_bytes`, `error`. A partial unique index allows one recording in progress per class. Never
deleted.

**`livekit_webhook_events`** (Phase 4): `event_id` (unique), `event_type`, `room_name`,
`received_at`. A delivery is processed only if its insert succeeds, in the same transaction as its
effects, so redeliveries are no-ops.

### Billing

The model separates **what was bought** from **what grants access**:

- **`subscription_plans`** (catalogue): `code` (unique), `name`, `duration_months` (1–36),
  `price_paise` (> 0), `entitlements entitlement_key[]`, `features[]`, `active`, `highlighted`,
  `sort_order`.
- **`subscription_addons`** (catalogue): `code` (unique), `entitlement` (one key, such as
  `classroom.interactive`), `monthly_price_paise` (> 0), `active`, `sort_order`.
- **`subscriptions`** (header): one per checkout or admin grant. `student_id`, `source`
  (`purchase`, `complimentary`, `admin_adjustment`), `status`, `total_paise`, `created_by`, `note`.
- **`student_subscriptions`** (the items that grant access): `kind` (`plan` or `addon`), `plan_id`
  or `addon_id` (exactly one, enforced by `student_subscriptions_item_check`), `parent_item_id` (an
  add-on points to the plan item it extends; plan items have none), `status` (`pending_payment`,
  `active`, `grace`, `expired`, `cancelled`, `refunded`), `starts_at` < `ends_at`, `grace_until`,
  `unit_price_paise` (a snapshot of the price paid), `cancelled_at`. Indexed on
  `(student_id, status, ends_at)` for entitlement checks.
- **`payments`**: `receipt_number` (unique, `RCPT-YYYY-NNNNN` from the `payment_receipt_seq`
  sequence), `provider` (`razorpay`), `provider_order_id` (unique), `provider_payment_id` (unique),
  `idempotency_key` (unique, stored as `student id:key`), `amount_paise` (> 0), `status`
  (`pending`, `captured`, `failed`, `cancelled`, `refunded`), `method` (`upi`, `card`,
  `netbanking`, `wallet`, `emi`, `paylater`), `line_items jsonb` (a snapshot of what was priced at
  checkout, with the item each line activated), `failure_code`, `failure_reason`, `refunded_paise`
  (0 to `amount_paise`, `payments_refunded_check`), `review_reason` (set when an admin must act,
  such as a refund due), `captured_at`, `cancelled_at`, `refunded_at`. Indexed on `created_at` for
  the admin list. Rows can't be deleted, and a refund is a status change.
- **`payments_guard()`** (BEFORE UPDATE trigger, migration `0007`): `amount_paise`, `currency`,
  `provider_order_id`, `student_id`, `receipt_number` and `line_items` never change; a captured
  payment can only become `refunded`; `refunded` is final; a captured payment's
  `provider_payment_id` can't be replaced. Status rules: DECISIONS D-45.
- **`payment_events`**: every provider webhook. Unique `(provider, event_id)` makes processing
  idempotent: a replayed event conflicts instead of being applied twice. It stores `event_type`,
  `payload_sha256`, the (redacted) `payload`, `status` (`received`, `processed`, `ignored`,
  `failed`), `processed_at` and `error`.

Entitlements are always computed on the server from active `student_subscriptions` rows
(BUSINESS-RULES.md), never taken from the client.

### Activity and communication

- **`batch_messages`**: `body` (1–4000 characters; for a message that is only attachments the
  service stores a short caption such as "Photo" or the file name),
  `reply_to_id`, `edited_at`. Deleting sets `deleted_at` and `deleted_by` instead of removing the
  row, and the API then hides the body and attachments. Indexed on `(batch_id, created_at)` for
  history and `(batch_id, updated_at)` for the realtime feed, which also picks up deletions.
- **`message_attachments`** (Phase 3): one uploaded file. `batch_id`, `message_id` (null until the
  message is sent; an attachment is used once), `uploaded_by`, `kind` (`image`, `document`),
  `file_name` (1–200 characters, cleaned), `mime_type` (detected from the bytes), `size_bytes`
  (> 0) and `storage_key` (unique; the file itself lives in the storage provider, never in the
  database).
- **`batch_message_reads`** (Phase 3): the read marker behind unread counts. Primary key
  `(batch_id, user_id)`, `last_read_at`. Updates use `greatest(...)` so the marker never moves
  backwards. Removed when the user is deleted (cascade); it holds no history.
- **`announcements`**: `batch_id` (null = platform-wide), `title`, `body`, `pinned`,
  `published_at` (null = draft).
- **`learning_materials`**: `kind` (`pdf`, `video`, `audio`, `image`, `link`). A link needs `url`;
  every other kind needs a `storage_key` (unique), enforced by `learning_materials_source_check`.
  Also `mime_type`, `size_bytes`, an optional `class_session_id`, and `deleted_at` for soft delete.
- **`notifications`**: `category` (`class`, `batch`, `billing`, `account`, `system`), `title`,
  `body`, `data jsonb`, `read_at`. A partial index covers unread notifications.

### Platform

- **`audit_logs`**: `actor_id`, `action` (for example `user.access_changed`, `profile.updated`,
  `seed.applied`), `entity_type`, `entity_id`, `before` and `after` (jsonb, redacted: secrets and
  personal values are never stored), `ip_address`, `request_id`. Written in the **same transaction**
  as the change it records, so there is no change without an entry and no entry without the change.
  Rows can't be updated or deleted.
- **`rate_limits`**: fixed-window counters keyed by `(key, window_start)`, used by the auth
  endpoints (see SECURITY.md). Expired windows hold no business data and can be pruned by a
  scheduled job (not yet built).

## 4. Transactions

Operations that change several rows run in one transaction through `db.transaction`. The Neon
WebSocket `Pool` driver supports interactive transactions (the HTTP driver doesn't, so it isn't
used). Current transactional operations:

- `PATCH /admin/users/{id}`: locks the user row (`SELECT … FOR UPDATE`), checks the safety rules
  (no self-demotion or self-suspension, never remove the last active admin), updates the role or
  status, creates the matching role row, deletes the user's sessions on suspension, and writes the
  audit entry. If any step fails, nothing changes.
- `PATCH /me`: profile and student fields plus an audit entry (field names only, not values).
- Sign-up: Better Auth creates the user and credential, and a database hook creates the profile and
  student rows. The adapter runs with `transaction: true`.
- Batch changes (create, update, instructors, enroll, remove, schedules): the batch row is locked
  (`FOR UPDATE`) so capacity and the one-primary-instructor rule hold under concurrent requests;
  the change, its audit entry, generated or cancelled sessions and notifications commit together.
- Group moderation (delete another member's message, mute, announcements) writes its audit entry and
  notifications in the same transaction. Sending a message claims its attachments in the same
  transaction, so a file can't end up on two messages.
- Class start (row lock, status, audit), class end (recording status, segment close-out, status,
  attendance for every student, audit), recording consent (row and audit), attendance correction
  (row lock, upsert, audit) and each LiveKit webhook delivery (dedupe row plus its effects).
- Payment settlement (verify, webhook and reconciliation all call the same step): locks the payment
  row, then the student row (so two renewals never stack onto the same end date), writes the
  status, the access items and their periods, and the audit entry together. Each Razorpay webhook
  delivery's dedupe row commits with its effects. Order creation, admin extensions and grants are
  single transactions too.
- The development seed runs in a single transaction.

## 5. Migrations

```bash
pnpm db:generate   # after editing packages/db/src/schema: writes a new SQL migration
pnpm db:migrate    # applies pending migrations to DATABASE_URL_UNPOOLED or DATABASE_URL
pnpm db:seed       # development data (refuses to run in production)
pnpm db:setup      # migrate, then seed
```

| Migration                                        | Contents                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0000_initial_schema.sql`                        | Generated by drizzle-kit: enums, the 28 tables, foreign keys, indexes and checks                                                                                                                                                                                            |
| `0001_triggers_and_reference_data.sql`           | Hand-written: the `set_updated_at`, `forbid_delete` and `forbid_update` functions and their triggers; roles, permissions and default grants (`ON CONFLICT DO NOTHING`)                                                                                                      |
| `0002_phase3_batches_and_groups.sql`             | Generated: `attachment_kind` and `posting_mode` enums, `message_attachments` and `batch_message_reads`, `batches.posting_mode` (default `everyone`), `batch_members.muted_until` (nullable), indexes for the realtime feed. Additive only                                   |
| `0003_phase3_triggers_and_permissions.sql`       | Hand-written: `updated_at` triggers for the two new tables; the `batch_members.manage_assigned` permission granted to instructors and admins (`ON CONFLICT DO NOTHING`)                                                                                                     |
| `0004_phase4_live_classroom.sql`                 | Generated: `recording_status` enum; `class_participant_controls`, `class_attendance_segments`, `class_recording_consents`, `class_recordings`, `livekit_webhook_events`; `class_sessions.locked_at` (nullable). Additive only                                               |
| `0005_phase4_triggers.sql`                       | Hand-written: `updated_at` triggers for the five new tables; DELETE and TRUNCATE guards on segments, recordings and consents                                                                                                                                                |
| `0006_phase5_payments.sql`                       | Generated: `payment_status` gains `cancelled`, `payment_method` gains `emi` and `paylater`; `payment_receipt_seq`; `payments.failure_code`, `refunded_paise` (default 0), `review_reason`, `cancelled_at`; `payments_created_idx`; `payments_refunded_check`. Additive only |
| `0007_phase5_payment_guards_and_permissions.sql` | Hand-written: the `payments_guard()` BEFORE UPDATE trigger; the `subscriptions.purchase` permission granted to students and admins (`ON CONFLICT DO NOTHING`)                                                                                                               |

Rules:

- **Never reset a production database and never delete existing records.** Every migration is
  additive. `packages/db/src/db.test.ts` fails if a migration contains `DROP TABLE`, `DROP COLUMN`,
  `DROP TYPE`, `DROP SCHEMA`, `DROP INDEX`, `DROP CONSTRAINT`, or a statement starting with
  `TRUNCATE`, `DELETE FROM` or `UPDATE … SET`. A destructive change needs explicit approval and an
  expand → migrate → contract plan over separate releases.
- **Review every generated migration** before committing it. Custom SQL goes in its own migration
  file with `--> statement-breakpoint` between statements.
- **Never use `drizzle-kit push`** against shared or production databases.
- **Test migrations on a development database first.** Tests apply every migration to a fresh
  PGlite database on each run and check that applying them twice is harmless. Then apply them to a
  Neon development branch, then to a branch copied from production, and only then to production.
- `pnpm db:migrate` refuses to run when `APP_ENV`, `NODE_ENV` or `VERCEL_ENV` is `production`
  unless `MIGRATE_ALLOW_PRODUCTION=true` is set for that one deploy step.
- Migrations use the direct (unpooled) Neon connection string (`DATABASE_URL_UNPOOLED`); the app
  uses the pooled one (`DATABASE_URL`).

### Runtime role (production)

The deployed app connects as `app_runtime`, created by `packages/db/sql/app-role.sql` (D-54): DML
only, no DDL, no `DELETE` or `TRUNCATE` on `payments`, `payment_events`, `subscriptions`,
`student_subscriptions`, `attendance_records`, `batch_members`, `audit_logs`,
`class_attendance_segments`, `class_recordings` and `class_recording_consents`, no `UPDATE` on
`audit_logs`, and no access to the `drizzle` migrations schema. Migrations run as the owner.
Re-run the script after a migration that adds tables (it is idempotent; default privileges cover
new tables created by the owner). Tests: `packages/db/src/app-role.test.ts`.

## 6. Drivers and local development

`createDatabase(url)` picks the driver from the URL:

| URL                              | Driver                                        | Use                                   |
| -------------------------------- | --------------------------------------------- | ------------------------------------- |
| `postgres://…`, `postgresql://…` | `@neondatabase/serverless` `Pool` (WebSocket) | Neon in every deployed environment    |
| `pglite:./.data/dev-db`          | PGlite, stored in a folder                    | Local development without credentials |
| `pglite:memory`                  | PGlite, in memory                             | Tests                                 |

PGlite allows one process per data folder: stop `pnpm dev:web` before running `pnpm db:setup`
against the same folder. The app refuses a `pglite:` URL when `APP_ENV=production`.
