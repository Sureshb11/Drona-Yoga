-- Phase 6: keep push_tokens.updated_at current, like every other table (0001 defines set_updated_at).
CREATE TRIGGER "push_tokens_set_updated_at" BEFORE UPDATE ON "push_tokens" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
