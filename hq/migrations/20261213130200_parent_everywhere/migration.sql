-- A task's parent goes by one name in what HQ keeps as JSON, as it does in the column (adr-0233): nothing reads the
-- earlier one. A saved board's filter names the parent whose subtasks it shows.
UPDATE "Board"
SET "filter" = ("filter" - 'epicId') || jsonb_build_object('parentId', "filter" -> 'epicId')
WHERE "filter" ? 'epicId';

-- A task's Activity lists the fields an edit changed, in their order.
UPDATE "TaskActivity"
SET "detail" = jsonb_set("detail", '{fields}', (
  SELECT jsonb_agg(CASE WHEN f.name = '"epicId"'::jsonb THEN '"parentId"'::jsonb ELSE f.name END ORDER BY f.place)
  FROM jsonb_array_elements("detail" -> 'fields') WITH ORDINALITY AS f(name, place)
))
WHERE jsonb_typeof("detail" -> 'fields') = 'array' AND "detail" -> 'fields' ? 'epicId';

-- An epic may run from now on, as any task may. Nothing starts because of that: a start time it kept from before it
-- became an epic would never have come, and a run left in its agent's line would never have been taken, so neither
-- stays to come now. Who may run one starts it.
UPDATE "Task" t
SET "scheduleAt" = NULL, "scheduleNextDueAt" = NULL, "scheduleSetByUserId" = NULL, "scheduleSetByAgentId" = NULL
FROM "TaskType" y
WHERE y."id" = t."typeId" AND y."kind" = 'EPIC' AND t."scheduleNextDueAt" IS NOT NULL;
UPDATE "Task" t
SET "runState" = 'RUN_NONE', "runStateReason" = NULL, "runStartedBy" = NULL, "executionState" = 'NOT_STARTED'
FROM "TaskType" y
WHERE y."id" = t."typeId" AND y."kind" = 'EPIC' AND t."runState" = 'RUN_QUEUED';
