-- Phase 3: updated_at triggers for the new tables, and the permission that lets instructors
-- manage students in their assigned batches. Additive and idempotent.
CREATE TRIGGER "batch_message_reads_set_updated_at" BEFORE UPDATE ON "batch_message_reads" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "message_attachments_set_updated_at" BEFORE UPDATE ON "message_attachments" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
INSERT INTO "permissions" ("key", "description") VALUES ('batch_members.manage_assigned', 'Enroll and remove students in assigned batches') ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_key", "permission_key") VALUES ('instructor', 'batch_members.manage_assigned'), ('super_admin', 'batch_members.manage_assigned') ON CONFLICT DO NOTHING;
