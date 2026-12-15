-- What a count can't show: each seeded value the newer migrations carry under another name, or into another place, and
-- that is not there after them, as one line. No lines: every value was carried.
SELECT 'the task in an epic has no parent' WHERE NOT EXISTS (
  SELECT 1 FROM "Task" WHERE "id" = 'migration-check-in-epic' AND "parentId" = 'migration-check-epic');
SELECT 'the board filtered by an epic is ' || "filter"::text FROM "Board"
  WHERE "id" = 'migration-check-board-epic' AND "filter" <> '{"sprint": {"current": true}, "parentId": "migration-check-epic"}'::jsonb;
SELECT 'the board with no filter is ' || "filter"::text FROM "Board" WHERE "id" = 'migration-check-board-none' AND "filter" <> '{}'::jsonb;
SELECT 'the edit that set an epic is ' || "detail"::text FROM "TaskActivity"
  WHERE "id" = 'migration-check-activity-epic' AND "detail" <> '{"fields": ["planStart", "parentId", "milestoneId"]}'::jsonb;
SELECT 'the other edit is ' || "detail"::text FROM "TaskActivity"
  WHERE "id" = 'migration-check-activity-other' AND "detail" <> '{"fields": ["title"]}'::jsonb;
SELECT "id" || ' would start' FROM "Task"
  WHERE "id" IN ('migration-check-epic-due', 'migration-check-epic-line')
    AND ("scheduleNextDueAt" IS NOT NULL OR "scheduleAt" IS NOT NULL OR "runState" <> 'RUN_NONE' OR "executionState" <> 'NOT_STARTED');
SELECT 'a task lost its start time or its place in line' WHERE NOT EXISTS (
  SELECT 1 FROM "Task" WHERE "id" = 'migration-check-task-due' AND "scheduleNextDueAt" IS NOT NULL AND "scheduleAt" IS NOT NULL AND "runState" = 'RUN_QUEUED');
