-- Stage 6 (WRK-04, WRK-05). Adds columns only; no existing value changes.
--   users.timezone: days, weeks, streaks and reminder hours in the person's own zone (India by default).
--   notification_preferences.reminder_hour / last_reminder_on: one reminder a day at the person's hour.
--   achievement_badges.slug: stable key of each achievement rule.
--
-- To undo:
--   ALTER TABLE "achievement_badges" DROP CONSTRAINT "achievement_badges_slug_unique";
--   ALTER TABLE "achievement_badges" DROP COLUMN "slug";
--   ALTER TABLE "notification_preferences" DROP COLUMN "reminder_hour", DROP COLUMN "last_reminder_on";
--   ALTER TABLE "users" DROP COLUMN "timezone";
--   DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
ALTER TABLE "achievement_badges" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "reminder_hour" integer DEFAULT 18 NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "last_reminder_on" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "timezone" text DEFAULT 'Asia/Kolkata' NOT NULL;--> statement-breakpoint
ALTER TABLE "achievement_badges" ADD CONSTRAINT "achievement_badges_slug_unique" UNIQUE("slug");