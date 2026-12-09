-- Phase 5: guards on payment rows and the student purchase permission. Additive only.
-- A payment's amount, currency, order, owner, receipt and line items are fixed when the order is
-- created; a captured payment can only move on to refunded, and a refund is final.
CREATE OR REPLACE FUNCTION payments_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.amount_paise IS DISTINCT FROM OLD.amount_paise
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.provider_order_id IS DISTINCT FROM OLD.provider_order_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.receipt_number IS DISTINCT FROM OLD.receipt_number
     OR NEW.line_items::text IS DISTINCT FROM OLD.line_items::text THEN
    RAISE EXCEPTION 'payments: amount, currency, order, student, receipt and line items are immutable'
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status::text = 'refunded' AND NEW.status::text <> 'refunded' THEN
    RAISE EXCEPTION 'payments: a refunded payment cannot change status' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status::text = 'captured' AND NEW.status::text NOT IN ('captured', 'refunded') THEN
    RAISE EXCEPTION 'payments: a captured payment can only become refunded' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status::text IN ('captured', 'refunded')
     AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id THEN
    RAISE EXCEPTION 'payments: the captured Razorpay payment id cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "payments_guard" BEFORE UPDATE ON "payments" FOR EACH ROW EXECUTE FUNCTION payments_guard();
--> statement-breakpoint
INSERT INTO "permissions" ("key", "description") VALUES ('subscriptions.purchase', 'Buy a membership plan and add-ons') ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_key", "permission_key") VALUES ('student', 'subscriptions.purchase'), ('super_admin', 'subscriptions.purchase') ON CONFLICT DO NOTHING;
