CREATE TABLE IF NOT EXISTS "payment_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"razorpay_order_id" text NOT NULL,
	"plan_type" varchar(20) NOT NULL,
	"amount_paise" integer NOT NULL,
	"currency" varchar(3) NOT NULL,
	"status" varchar(20) DEFAULT 'created' NOT NULL,
	"razorpay_payment_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_orders_razorpay_order_id_unique" UNIQUE("razorpay_order_id"),
	CONSTRAINT "payment_orders_razorpay_payment_id_unique" UNIQUE("razorpay_payment_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"status" varchar(20) DEFAULT 'received' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"razorpay_order_id" text,
	"razorpay_payment_id" text,
	"reason" text,
	"received_at" timestamp DEFAULT now() NOT NULL,
	"processed_at" timestamp,
	CONSTRAINT "payment_webhook_events_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
ALTER TABLE "workout_logs" ALTER COLUMN "weight" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "workout_logs" ALTER COLUMN "rpe" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "workout_sets" ALTER COLUMN "weight" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "workout_sets" ALTER COLUMN "rpe" SET DATA TYPE double precision;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_orders_status_created_idx" ON "payment_orders" ("status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_webhook_events_status_idx" ON "payment_webhook_events" ("status");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
