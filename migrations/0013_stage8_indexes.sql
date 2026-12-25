-- Stage 8 (DB-06): indexes for the queries that filter by person and date, and for foreign keys
-- used in joins and cascading deletes. Adds indexes only; no data changes. The tables are small
-- today, so each builds in well under a second.
-- The old hand-written drizzle/0006_add_performance_indexes.sql was never applied here and is superseded.
-- Undo:
--   DROP INDEX IF EXISTS "admin_activity_logs_created_idx", "admin_activity_logs_admin_idx", "ai_usage_logs_user_created_idx", "ai_usage_logs_created_idx", "chat_conversations_user_updated_idx", "chat_messages_conversation_created_idx", "chat_messages_user_idx", "email_campaign_recipients_user_idx", "exercise_muscles_muscle_group_idx", "measurement_entries_user_recorded_idx", "pain_entries_user_recorded_idx", "pain_entries_session_idx", "refresh_tokens_user_idx", "soreness_entries_user_recorded_idx", "subscription_history_user_created_idx", "users_created_idx", "workout_logs_user_exercise_idx", "workout_plans_user_idx", "workout_sessions_user_completed_idx", "workout_sessions_user_created_idx", "workout_sessions_plan_idx", "workout_sets_user_exercise_idx", "workout_sets_user_created_idx", "payment_adjustments_user_idx", "payment_adjustments_updated_idx", "payment_orders_user_idx", "payments_user_idx", "payments_created_idx";
CREATE INDEX IF NOT EXISTS "admin_activity_logs_created_idx" ON "admin_activity_logs" ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_activity_logs_admin_idx" ON "admin_activity_logs" ("admin_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_logs_user_created_idx" ON "ai_usage_logs" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_logs_created_idx" ON "ai_usage_logs" ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_conversations_user_updated_idx" ON "chat_conversations" ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_messages_conversation_created_idx" ON "chat_messages" ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_messages_user_idx" ON "chat_messages" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_campaign_recipients_user_idx" ON "email_campaign_recipients" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exercise_muscles_muscle_group_idx" ON "exercise_muscles" ("muscle_group_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "measurement_entries_user_recorded_idx" ON "measurement_entries" ("user_id","recorded_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pain_entries_user_recorded_idx" ON "pain_entries" ("user_id","recorded_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pain_entries_session_idx" ON "pain_entries" ("session_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "refresh_tokens_user_idx" ON "refresh_tokens" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "soreness_entries_user_recorded_idx" ON "soreness_entries" ("user_id","recorded_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_history_user_created_idx" ON "subscription_history" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_created_idx" ON "users" ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_logs_user_exercise_idx" ON "workout_logs" ("user_id","exercise_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_plans_user_idx" ON "workout_plans" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_sessions_user_completed_idx" ON "workout_sessions" ("user_id","completed_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_sessions_user_created_idx" ON "workout_sessions" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_sessions_plan_idx" ON "workout_sessions" ("plan_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_sets_user_exercise_idx" ON "workout_sets" ("user_id","exercise_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_sets_user_created_idx" ON "workout_sets" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_adjustments_user_idx" ON "payment_adjustments" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_adjustments_updated_idx" ON "payment_adjustments" ("updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_orders_user_idx" ON "payment_orders" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_user_idx" ON "payments" ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_created_idx" ON "payments" ("created_at");