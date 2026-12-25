-- Stage 7 (PAY-07): one row per reminder sent before a prepaid pass ends, so the reminder job
-- never emails anyone twice. Adds a table only; nothing existing changes.
-- Undo: DROP TABLE IF EXISTS "billing_reminders";
CREATE TABLE IF NOT EXISTS "billing_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"pass_ends_at" timestamp with time zone NOT NULL,
	"kind" varchar(10) NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_reminders_once" UNIQUE("user_id","pass_ends_at","kind")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "billing_reminders" ADD CONSTRAINT "billing_reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
