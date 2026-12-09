# Backup Strategy and Recovery Plan

What's backed up, how to restore it, and who does what during an incident. Rule zero: **never
reset, drop or overwrite the production database**. Every restore goes to a new branch first.

## 1. What holds data

| Data                                                                             | Where                         | Loss impact                 | Protection                                                                                                          |
| -------------------------------------------------------------------------------- | ----------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Accounts, batches, classes, attendance, chat, payments, subscriptions, audit log | Neon Postgres (`main` branch) | Critical (money and access) | Neon point-in-time restore + weekly logical dump; append-only triggers; `app_runtime` can't delete protected tables |
| Chat attachments                                                                 | R2 bucket (attachments)       | Medium                      | Objects are never overwritten (`If-None-Match: *`) and the app never deletes them; weekly copy to a backup bucket   |
| Class recordings                                                                 | R2 bucket (recordings)        | Medium                      | Same as attachments                                                                                                 |
| Payment truth                                                                    | Razorpay                      | n/a                         | Razorpay keeps orders, payments and refunds; the billing cron re-checks orders against it                           |
| Live video                                                                       | LiveKit                       | n/a                         | Not stored except recordings                                                                                        |
| Configuration and secrets                                                        | Vercel / EAS environments     | High (outage)               | Owner keeps a copy in a password manager; every value is documented in ENVIRONMENT.md                               |
| Code and migrations                                                              | Git                           | High                        | Remote repository; migrations are files in `packages/db/migrations`                                                 |

## 2. Database backups

1. **Point-in-time restore (primary).** Neon keeps the write-ahead history of every branch for the
   project's restore window. Use a plan with **at least 7 days** (check the window under Project
   settings → Storage; the free plan's window is too short for production). This recovers from bad
   writes, accidental changes and a failed migration to any second inside the window.
2. **Weekly logical dump (secondary, off-provider).** Protects against losing the Neon project or
   account itself. Every Monday, from a trusted machine with `pg_dump` 17:

   ```bash
   pg_dump --format=custom --no-owner --no-privileges \
     --file="drona-$(date +%F).dump" '<owner, unpooled URL>'
   ```

   Encrypt it (for example `age -r <owner public key>`) and store it outside Neon and Vercel (the
   owner's cloud drive or a separate R2 bucket in another account). Keep 8 weekly and 12 monthly
   dumps. The dump holds personal data and payment records: treat it like production.

3. **Before every production migration:** create a named branch as a restore point:
   `neonctl branches create --name pre-<release> --parent main`. Delete it after a week once the
   release is healthy.

## 3. File backups

Weekly, with `rclone` and read-only tokens for the source buckets:

```bash
rclone copy r2:<attachments-bucket> r2-backup:<attachments-backup> --immutable
rclone copy r2:<recordings-bucket> r2-backup:<recordings-backup> --immutable
```

`--immutable` never overwrites, so a corrupted source can't spoil the backup. The backup bucket
is private and in a separate Cloudflare account or at another provider.

## 4. Recovery procedures

### 4.1 Bad data written (bug, mistaken admin action)

1. Find the time just before the change (audit log `created_at`, Vercel logs, Sentry).
2. Neon console → Branches → **Restore** → "to a new branch" at that timestamp (never in place).
3. Compare the affected rows between the restored branch and `main`, and write a reviewed,
   transactional fix (an SQL script or a one-off script that goes through core services, so audit
   entries are written). Get the owner's approval before running it on `main`.
4. Financial rows: don't edit `payments`. Refund or correct through Razorpay and let the webhook
   and billing cron update the database.

### 4.2 Failed migration

1. Roll back the code in Vercel (DEPLOYMENT.md §4). Migrations only add, so old code keeps working.
2. If the migration left data wrong, restore the `pre-<release>` branch to a new branch, compare,
   and fix forward with a new migration.

### 4.3 Neon project lost or unavailable for a long time

1. Status page first: most outages resolve without action.
2. If the project is gone: create a new Neon database in `sin1`, restore the latest
   encrypted dump (`pg_restore --no-owner --dbname='<new owner URL>' drona-<date>.dump`), run
   `packages/db/sql/app-role.sql`, set the `app_runtime` password, update `DATABASE_URL` in
   Vercel and redeploy.
3. Reconcile payments made after the dump: list Razorpay payments since the dump date and let the
   billing cron re-check them (it looks up unresolved orders), or re-send the webhooks from the
   Razorpay dashboard. The webhook handler is idempotent (`payment_events` unique event id).

### 4.4 Leaked secret

Rotate in the provider, update Vercel/EAS, redeploy. Specific effects:

- `BETTER_AUTH_SECRET`: everyone is signed out. Rotate if there's any doubt.
- `RAZORPAY_*`, `LIVEKIT_*`: create the new key first, deploy, then revoke the old one.
- `CRON_SECRET`: update it in Vercel; Vercel's cron sends the new value after redeploy.
- Database password: reset `app_runtime` in Neon, update `DATABASE_URL`, redeploy.
- R2 tokens: create new scoped tokens, deploy, revoke the old ones.

### 4.5 Restore drill

Once before launch and then every quarter: restore `main` to a new branch at "1 hour ago", point a
**preview** deployment at it, sign in, and check that recent payments, enrollments and messages
are present. Record the date and the time it took in RELEASE-CHECKLIST.md.

## 5. Targets

| Target                    | Value                                                     |
| ------------------------- | --------------------------------------------------------- |
| Recovery point (database) | Seconds (inside the PITR window); 1 week from dumps       |
| Recovery time (database)  | Under 1 hour for a branch restore; half a day from a dump |
| Recovery point (files)    | 1 week (weekly copy)                                      |
| Who decides on a restore  | The owner. Claude prepares commands and waits for a yes   |
