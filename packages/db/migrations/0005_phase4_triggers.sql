-- Phase 4: updated_at triggers for the classroom tables, and append-only guards for the records
-- attendance and recordings are built from. Additive and idempotent where Postgres allows.
CREATE TRIGGER "class_participant_controls_set_updated_at" BEFORE UPDATE ON "class_participant_controls" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "class_attendance_segments_set_updated_at" BEFORE UPDATE ON "class_attendance_segments" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "class_recording_consents_set_updated_at" BEFORE UPDATE ON "class_recording_consents" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "class_recordings_set_updated_at" BEFORE UPDATE ON "class_recordings" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "livekit_webhook_events_set_updated_at" BEFORE UPDATE ON "livekit_webhook_events" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "class_attendance_segments_forbid_delete" BEFORE DELETE ON "class_attendance_segments" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "class_recordings_forbid_delete" BEFORE DELETE ON "class_recordings" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "class_recording_consents_forbid_delete" BEFORE DELETE ON "class_recording_consents" FOR EACH ROW EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "class_attendance_segments_forbid_truncate" BEFORE TRUNCATE ON "class_attendance_segments" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "class_recordings_forbid_truncate" BEFORE TRUNCATE ON "class_recordings" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
--> statement-breakpoint
CREATE TRIGGER "class_recording_consents_forbid_truncate" BEFORE TRUNCATE ON "class_recording_consents" FOR EACH STATEMENT EXECUTE FUNCTION forbid_delete();
