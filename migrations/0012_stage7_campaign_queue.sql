-- Stage 7 (ADM-01).
--   email_campaign_recipients: one row per person a campaign goes to, so sending can pause and
--   resume and never repeats.
--   email_campaigns.skipped_count, finished_at.
--   notification_preferences.marketing_emails: news emails opt-out (default on, as before).
-- Adds only.
-- Undo:
--   DROP TABLE IF EXISTS "email_campaign_recipients";
--   ALTER TABLE "email_campaigns" DROP COLUMN IF EXISTS "skipped_count", DROP COLUMN IF EXISTS "finished_at";
--   ALTER TABLE "notification_preferences" DROP COLUMN IF EXISTS "marketing_emails";
CREATE TABLE IF NOT EXISTS "email_campaign_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD COLUMN "skipped_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "marketing_emails" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_campaign_recipients_once" ON "email_campaign_recipients" ("campaign_id","user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_campaign_recipients_status_idx" ON "email_campaign_recipients" ("campaign_id","status");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "email_campaign_recipients" ADD CONSTRAINT "email_campaign_recipients_campaign_id_email_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "email_campaigns"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "email_campaign_recipients" ADD CONSTRAINT "email_campaign_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
