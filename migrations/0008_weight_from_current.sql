-- The profile form saved only current_weight, leaving weight (which the planner, Progress,
-- BMI and nutrition read) empty. The code now keeps them in step; this copies the value for
-- people saved before that fix. Only rows with no weight at all are touched.
--
-- To undo: nothing records which rows were filled, and the copied value equals the person's
-- own current weight, so there is nothing harmful to reverse.
UPDATE "users" SET "weight" = "current_weight" WHERE "weight" IS NULL AND "current_weight" IS NOT NULL;
