-- Removes duplicate rows, then adds the unique rules that stop new ones.
-- Where a duplicate matters for safety or money, the cautious row wins:
-- medical history keeps every reported condition and restriction, AI quotas keep the highest
-- usage, and joint data keeps the highest involvement.

-- Medical history: one row per person. Merge conditions, joints and restrictions into the newest row.
-- The app saved JSON arrays as JSON text, so both forms are unpacked.
WITH ranked AS (
  SELECT id, user_id, row_number() OVER (PARTITION BY user_id ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id) AS rn
  FROM user_medical_history
), merged AS (
  SELECT d.user_id,
    (SELECT jsonb_agg(DISTINCT e) FROM user_medical_history x,
       jsonb_array_elements(CASE jsonb_typeof(x.medical_conditions) WHEN 'array' THEN x.medical_conditions WHEN 'string' THEN CASE WHEN left(x.medical_conditions #>> '{}', 1) = '[' THEN (x.medical_conditions #>> '{}')::jsonb ELSE '[]'::jsonb END ELSE '[]'::jsonb END) e
     WHERE x.user_id = d.user_id) AS conditions,
    (SELECT jsonb_agg(DISTINCT e) FROM user_medical_history x,
       jsonb_array_elements(CASE jsonb_typeof(x.affected_joints) WHEN 'array' THEN x.affected_joints WHEN 'string' THEN CASE WHEN left(x.affected_joints #>> '{}', 1) = '[' THEN (x.affected_joints #>> '{}')::jsonb ELSE '[]'::jsonb END ELSE '[]'::jsonb END) e
     WHERE x.user_id = d.user_id) AS joints,
    bool_or(d.exclude_high_impact_activities) AS high_impact,
    bool_or(d.exclude_heavy_lifting) AS heavy,
    bool_or(d.exclude_overhead_movements) AS overhead
  FROM user_medical_history d
  WHERE d.user_id IN (SELECT user_id FROM ranked WHERE rn = 2)
  GROUP BY d.user_id
)
UPDATE user_medical_history k SET
  medical_conditions = COALESCE(m.conditions, k.medical_conditions),
  affected_joints = COALESCE(m.joints, k.affected_joints),
  exclude_high_impact_activities = COALESCE(m.high_impact, k.exclude_high_impact_activities),
  exclude_heavy_lifting = COALESCE(m.heavy, k.exclude_heavy_lifting),
  exclude_overhead_movements = COALESCE(m.overhead, k.exclude_overhead_movements)
FROM merged m, ranked r
WHERE k.user_id = m.user_id AND r.id = k.id AND r.rn = 1;
--> statement-breakpoint
DELETE FROM user_medical_history WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY user_id ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id) AS rn FROM user_medical_history) r WHERE rn > 1
);
--> statement-breakpoint
DELETE FROM ai_usage_quotas WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY user_id, feature ORDER BY used_count DESC, updated_at DESC NULLS LAST, id) AS rn FROM ai_usage_quotas) r WHERE rn > 1
);
--> statement-breakpoint
DELETE FROM joint_involvement WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (
    PARTITION BY exercise_id, joint
    ORDER BY CASE involvement_level::text WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, updated_at DESC NULLS LAST, id
  ) AS rn FROM joint_involvement) r WHERE rn > 1
);
--> statement-breakpoint
DELETE FROM exercise_muscles WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (
    PARTITION BY exercise_id, muscle_group_id
    ORDER BY CASE role WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END, id
  ) AS rn FROM exercise_muscles) r WHERE rn > 1
);
--> statement-breakpoint
DELETE FROM favorite_exercises WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY user_id, exercise_id ORDER BY created_at NULLS LAST, id) AS rn FROM favorite_exercises) r WHERE rn > 1
);
--> statement-breakpoint
DELETE FROM user_achievements WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY user_id, badge_id ORDER BY earned_at NULLS LAST, id) AS rn FROM user_achievements) r WHERE rn > 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ai_usage_quotas_user_feature_unique" ON "ai_usage_quotas" ("user_id","feature");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "exercise_muscles_exercise_muscle_unique" ON "exercise_muscles" ("exercise_id","muscle_group_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "favorite_exercises_user_exercise_unique" ON "favorite_exercises" ("user_id","exercise_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "joint_involvement_exercise_joint_unique" ON "joint_involvement" ("exercise_id","joint");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_achievements_user_badge_unique" ON "user_achievements" ("user_id","badge_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_medical_history_user_unique" ON "user_medical_history" ("user_id");
