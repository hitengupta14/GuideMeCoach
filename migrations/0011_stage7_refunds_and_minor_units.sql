-- Stage 7 (PAY-06, PAY-10).
--   payments.amount_minor: the charge in minor units (paise or cents), filled from the old columns.
--   payments.refunded_minor: how much of it has been refunded.
--   payment_adjustments: one row per Razorpay refund or dispute.
-- Adds only; the old amount and charged_amount columns stay.
-- Undo:
--   DROP TABLE IF EXISTS "payment_adjustments";
--   ALTER TABLE "payments" DROP COLUMN IF EXISTS "refunded_minor", DROP COLUMN IF EXISTS "amount_minor";
CREATE TABLE IF NOT EXISTS "payment_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid,
	"user_id" uuid,
	"kind" varchar(10) NOT NULL,
	"razorpay_id" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" varchar(3) NOT NULL,
	"status" varchar(20) NOT NULL,
	"reason" text,
	"requested_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_adjustments_razorpay_id_unique" UNIQUE("razorpay_id")
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "amount_minor" integer;--> statement-breakpoint
-- charged_amount is in rupees (major units) where set; amount has held paise since Stage 1.
UPDATE "payments" SET "amount_minor" = COALESCE(ROUND("charged_amount" * 100), ROUND("amount"))::integer WHERE "amount_minor" IS NULL;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "amount_minor" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "refunded_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_adjustments_payment_idx" ON "payment_adjustments" ("payment_id");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "payment_adjustments" ADD CONSTRAINT "payment_adjustments_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "payment_adjustments" ADD CONSTRAINT "payment_adjustments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
