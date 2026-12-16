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
SELECT "id" || ' is numbered ' || "number" FROM "Milestone" WHERE ("id", "number") NOT IN (
  ('migration-check-milestone-same-1', 11), ('migration-check-milestone-same-2', 12), ('migration-check-milestone-late', 13), ('migration-check-milestone-alone', 1));
SELECT 'the type named initiative is ' || "kind"::text || ' called ' || "name" || ', archived ' || ("archivedAt" IS NOT NULL)::text FROM "TaskType"
  WHERE "id" = 'migration-check-type-own' AND ("kind" <> 'INITIATIVE' OR "name" <> 'Initiative' OR "archivedAt" IS NOT NULL);
SELECT 'the status of the type named initiative is not where it was' WHERE NOT EXISTS (
  SELECT 1 FROM "TypeColumn" WHERE "id" = 'migration-check-column-own' AND "typeId" = 'migration-check-type-own' AND "name" = 'Proposed');
SELECT 'of two types named initiative, the one spelled so is ' || "kind"::text || ', archived ' || ("archivedAt" IS NOT NULL)::text FROM "TaskType"
  WHERE "id" = 'migration-check-type-two-b' AND ("kind" <> 'INITIATIVE' OR "archivedAt" IS NOT NULL);
SELECT 'the other is ' || "kind"::text FROM "TaskType" WHERE "id" = 'migration-check-type-two-a' AND "kind" <> 'CUSTOM';
SELECT 'the project that gave Epic that name has no Initiative 2' WHERE NOT EXISTS (
  SELECT 1 FROM "TaskType" WHERE "projectId" = 'migration-check-project-epic' AND "kind" = 'INITIATIVE' AND "name" = 'Initiative 2');
SELECT 'the type that was an Epic is ' || "kind"::text || ' called ' || "name" FROM "TaskType"
  WHERE "id" = 'migration-check-type-renamed' AND ("kind" <> 'EPIC' OR "name" <> 'Initiative');
SELECT 'the project with Task and Epic has ' || count(*) || ' Initiative types with ' || coalesce(sum(c.n), 0) || ' statuses' FROM "TaskType" t
  LEFT JOIN LATERAL (SELECT count(*) AS n FROM "TypeColumn" WHERE "typeId" = t."id") c ON true
  WHERE t."projectId" = 'migration-check-project' AND t."kind" = 'INITIATIVE' HAVING count(*) <> 1 OR coalesce(sum(c.n), 0) <> 4;
SELECT "id" || ' is open: ' || "open"::text FROM "TaskComment"
  WHERE "id" LIKE 'migration-check-comment-%' AND "open" <> ("id" = 'migration-check-comment-person');
SELECT 'the project filed under a product does not work on it' WHERE NOT EXISTS (
  SELECT 1 FROM "ProjectProduct" WHERE "projectId" = 'migration-check-project-product' AND "productId" = 'migration-check-product' AND "position" = 0);
