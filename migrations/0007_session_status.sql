-- WRK-02: opening a workout no longer counts as completing it.
-- Sessions get a status and a start time; completed_at is set only when the workout is finished.
--
-- Existing rows: completed_at used to be written at the start, so it becomes started_at.
-- A session with no duration, no logged exercise and no logged set was opened and never
-- used: it becomes 'abandoned' and loses completed_at, so it stops counting towards streaks.
-- Everything else stays 'completed' with its completed_at unchanged.
--
-- To undo: UPDATE workout_sessions SET completed_at = COALESCE(completed_at, started_at);
-- then drop the check, status and started_at, and set completed_at NOT NULL again.

ALTER TABLE "workout_sessions" ALTER COLUMN "completed_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD COLUMN "status" text DEFAULT 'completed' NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD COLUMN "started_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_status_check" CHECK ("status" IN ('in_progress', 'completed', 'abandoned'));--> statement-breakpoint
UPDATE "workout_sessions" SET "started_at" = COALESCE("created_at", "completed_at");--> statement-breakpoint
UPDATE "workout_sessions" s
SET "status" = 'abandoned', "completed_at" = NULL
WHERE COALESCE(s."duration", 0) = 0
  AND NOT EXISTS (SELECT 1 FROM "workout_logs" l WHERE l."session_id" = s."id")
  AND NOT EXISTS (SELECT 1 FROM "workout_sets" w WHERE w."session_id" = s."id");
