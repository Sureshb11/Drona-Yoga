-- Custom migration (hand-written, reviewed). Additive only: creates functions, triggers and
-- reference rows. Reference inserts use ON CONFLICT DO NOTHING, so re-running never overwrites
-- changes an admin has made.

-- 1. updated_at is maintained by the database on every UPDATE.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "roles_set_updated_at" BEFORE UPDATE ON "roles" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "permissions_set_updated_at" BEFORE UPDATE ON "permissions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "role_permissions_set_updated_at" BEFORE UPDATE ON "role_permissions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "users_set_updated_at" BEFORE UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "sessions_set_updated_at" BEFORE UPDATE ON "sessions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "accounts_set_updated_at" BEFORE UPDATE ON "accounts" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "verifications_set_updated_at" BEFORE UPDATE ON "verifications" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "profiles_set_updated_at" BEFORE UPDATE ON "profiles" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "instructors_set_updated_at" BEFORE UPDATE ON "instructors" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "students_set_updated_at" BEFORE UPDATE ON "students" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "batches_set_updated_at" BEFORE UPDATE ON "batches" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "batch_members_set_updated_at" BEFORE UPDATE ON "batch_members" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "class_schedules_set_updated_at" BEFORE UPDATE ON "class_schedules" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "class_sessions_set_updated_at" BEFORE UPDATE ON "class_sessions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "attendance_records_set_updated_at" BEFORE UPDATE ON "attendance_records" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "subscription_plans_set_updated_at" BEFORE UPDATE ON "subscription_plans" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "subscription_addons_set_updated_at" BEFORE UPDATE ON "subscription_addons" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "subscriptions_set_updated_at" BEFORE UPDATE ON "subscriptions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "student_subscriptions_set_updated_at" BEFORE UPDATE ON "student_subscriptions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "payments_set_updated_at" BEFORE UPDATE ON "payments" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "payment_events_set_updated_at" BEFORE UPDATE ON "payment_events" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "batch_messages_set_updated_at" BEFORE UPDATE ON "batch_messages" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "announcements_set_updated_at" BEFORE UPDATE ON "announcements" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "learning_materials_set_updated_at" BEFORE UPDATE ON "learning_materials" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "notifications_set_updated_at" BEFORE UPDATE ON "notifications" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "rate_limits_set_updated_at" BEFORE UPDATE ON "rate_limits" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint

-- 2. History protection. Financial, attendance, membership and audit rows change by status
-- transition only and are never deleted. Audit log rows can't be changed at all.
CREATE OR REPLACE FUNCTION forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Rows in % are kept for history and cannot be deleted', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Rows in % are append-only and cannot be changed', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "payments_forbid_delete" BEFORE DELETE ON "payments" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "payments_forbid_truncate" BEFORE TRUNCATE ON "payments" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "payment_events_forbid_delete" BEFORE DELETE ON "payment_events" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "payment_events_forbid_truncate" BEFORE TRUNCATE ON "payment_events" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "subscriptions_forbid_delete" BEFORE DELETE ON "subscriptions" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "subscriptions_forbid_truncate" BEFORE TRUNCATE ON "subscriptions" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "student_subscriptions_forbid_delete" BEFORE DELETE ON "student_subscriptions" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "student_subscriptions_forbid_truncate" BEFORE TRUNCATE ON "student_subscriptions" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "attendance_records_forbid_delete" BEFORE DELETE ON "attendance_records" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "attendance_records_forbid_truncate" BEFORE TRUNCATE ON "attendance_records" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "batch_members_forbid_delete" BEFORE DELETE ON "batch_members" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "batch_members_forbid_truncate" BEFORE TRUNCATE ON "batch_members" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "audit_logs_forbid_delete" BEFORE DELETE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "audit_logs_forbid_truncate" BEFORE TRUNCATE ON "audit_logs" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "audit_logs_forbid_update" BEFORE UPDATE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION forbid_update();
--> statement-breakpoint

-- 3. Reference data: roles, permissions and the default role grants (must match
-- packages/core/src/auth/permissions.ts; a test checks this).
INSERT INTO "roles" ("key", "name", "description") VALUES
  ('super_admin', 'Admin', 'Runs the platform: users, batches, plans, payments, reports and settings'),
  ('instructor', 'Instructor', 'Teaches assigned batches: classes, attendance, materials and group chat'),
  ('student', 'Student', 'Subscribes, joins batches and attends live classes')
ON CONFLICT ("key") DO NOTHING;

--> statement-breakpoint
INSERT INTO "permissions" ("key", "description") VALUES
  ('profile.read_own', 'Read your own profile'),
  ('profile.update_own', 'Update your own profile'),
  ('users.read', 'View users'),
  ('users.manage', 'Change user roles and status'),
  ('audit_logs.read', 'View the audit log'),
  ('batches.manage', 'Create, edit and archive batches'),
  ('batches.read_assigned', 'View batches you teach'),
  ('batches.read_enrolled', 'View batches you are enrolled in'),
  ('classes.manage_assigned', 'Schedule, start and end classes for batches you teach'),
  ('classes.join', 'Join classes of batches you are enrolled in'),
  ('attendance.manage_assigned', 'Record and correct attendance for batches you teach'),
  ('attendance.read_own', 'View your own attendance'),
  ('materials.manage_assigned', 'Share learning materials with batches you teach'),
  ('materials.read_enrolled', 'Read learning materials of your batches'),
  ('messages.post', 'Post in your batch groups'),
  ('messages.moderate', 'Moderate batch group messages'),
  ('announcements.publish', 'Publish announcements'),
  ('plans.manage', 'Manage plans, add-ons and prices'),
  ('subscriptions.manage', 'Grant and adjust subscriptions'),
  ('subscriptions.read_own', 'View your own subscriptions'),
  ('payments.read_all', 'View all payments'),
  ('payments.read_own', 'View your own payments'),
  ('reports.read', 'View reports and analytics'),
  ('settings.manage', 'Change system settings')
ON CONFLICT ("key") DO NOTHING;

--> statement-breakpoint
INSERT INTO "role_permissions" ("role_key", "permission_key") VALUES
  ('super_admin', 'profile.read_own'),
  ('super_admin', 'profile.update_own'),
  ('super_admin', 'users.read'),
  ('super_admin', 'users.manage'),
  ('super_admin', 'audit_logs.read'),
  ('super_admin', 'batches.manage'),
  ('super_admin', 'batches.read_assigned'),
  ('super_admin', 'batches.read_enrolled'),
  ('super_admin', 'classes.manage_assigned'),
  ('super_admin', 'classes.join'),
  ('super_admin', 'attendance.manage_assigned'),
  ('super_admin', 'attendance.read_own'),
  ('super_admin', 'materials.manage_assigned'),
  ('super_admin', 'materials.read_enrolled'),
  ('super_admin', 'messages.post'),
  ('super_admin', 'messages.moderate'),
  ('super_admin', 'announcements.publish'),
  ('super_admin', 'plans.manage'),
  ('super_admin', 'subscriptions.manage'),
  ('super_admin', 'subscriptions.read_own'),
  ('super_admin', 'payments.read_all'),
  ('super_admin', 'payments.read_own'),
  ('super_admin', 'reports.read'),
  ('super_admin', 'settings.manage'),
  ('instructor', 'profile.read_own'),
  ('instructor', 'profile.update_own'),
  ('instructor', 'batches.read_assigned'),
  ('instructor', 'classes.manage_assigned'),
  ('instructor', 'attendance.manage_assigned'),
  ('instructor', 'materials.manage_assigned'),
  ('instructor', 'messages.post'),
  ('instructor', 'messages.moderate'),
  ('instructor', 'announcements.publish'),
  ('student', 'profile.read_own'),
  ('student', 'profile.update_own'),
  ('student', 'batches.read_enrolled'),
  ('student', 'classes.join'),
  ('student', 'attendance.read_own'),
  ('student', 'materials.read_enrolled'),
  ('student', 'messages.post'),
  ('student', 'subscriptions.read_own'),
  ('student', 'payments.read_own')
ON CONFLICT DO NOTHING;
