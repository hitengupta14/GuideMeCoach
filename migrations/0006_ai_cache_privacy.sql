-- Removes personal details (chat messages, health conditions, free text) from AI cache metadata.
-- Keeps only the fields listed in SAFE_CACHE_METADATA (src/lib/ai-cache.ts).
-- Values saved as JSON text are unpacked first.
UPDATE ai_response_cache
SET metadata = (
  SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
  FROM jsonb_each(
    CASE jsonb_typeof(metadata)
      WHEN 'object' THEN metadata
      WHEN 'string' THEN CASE WHEN left(metadata #>> '{}', 1) = '{' THEN (metadata #>> '{}')::jsonb ELSE '{}'::jsonb END
      ELSE '{}'::jsonb
    END
  ) AS e(key, value)
  WHERE e.key IN ('userId', 'goal', 'userGoal', 'experienceLevel', 'daysPerWeek', 'duration', 'preferredLocation',
                  'weeksBack', 'lastSessionAt', 'lastWorkoutAt', 'activityLevel', 'exerciseName')
)
WHERE metadata IS NOT NULL;
