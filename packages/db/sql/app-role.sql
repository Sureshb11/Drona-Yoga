-- Least-privilege runtime role for the deployed app (docs/DEPLOYMENT.md, "Database roles").
--
-- Run once per Neon project, in the Neon SQL Editor, as the database owner (neondb_owner), after
-- the first migration. Then set the password in the Neon console (Roles → app_runtime → Reset
-- password) and use this role in DATABASE_URL. Migrations keep using the owner role
-- (DATABASE_URL_UNPOOLED). Safe to run again: it only creates and grants.
--
-- Created with SQL, not the console, so the role is not a member of neon_superuser: it can read
-- and write rows, and nothing else (no DDL, no roles, no databases).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    CREATE ROLE app_runtime LOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_runtime;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_runtime;

-- Tables created by later migrations (run by this same owner) get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_runtime;

-- Records that are never deleted. Triggers already refuse this (migrations 0001 and 0005); the
-- missing privilege is a second lock that holds even if a trigger is ever dropped.
REVOKE DELETE, TRUNCATE ON
  payments, payment_events, subscriptions, student_subscriptions, attendance_records,
  batch_members, audit_logs, class_attendance_segments, class_recordings, class_recording_consents
FROM app_runtime;

-- The audit log is append-only.
REVOKE UPDATE ON audit_logs FROM app_runtime;

-- The migrations journal belongs to the owner.
REVOKE ALL ON SCHEMA drizzle FROM app_runtime;
