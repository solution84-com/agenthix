-- ── planning_initiative_types
-- Every project has the type Initiative, beside Task and Epic (adr-0174, adr-0233). Apart from the migration before it,
-- since Postgres can't use an enum value in the transaction that adds it.

-- A project's own type of that name becomes it, keeping its statuses, its tasks and its boards: the one spelled just so
-- where there are two, and no longer archived, as no built-in type is.
UPDATE "TaskType" t
SET "kind" = 'INITIATIVE', "name" = 'Initiative', "archivedAt" = NULL, "updatedAt" = NOW()
FROM (
  SELECT DISTINCT ON ("projectId") "id"
  FROM "TaskType"
  WHERE "kind" = 'CUSTOM' AND lower("name") = 'initiative'
  ORDER BY "projectId", ("name" = 'Initiative') DESC, "createdAt", "id"
) own
WHERE own."id" = t."id";

-- Every other project gets one, last in its list, with the four statuses a built-in type starts with. A project that
-- gave Task or Epic that name gets it under the next free one.
DO $$
DECLARE
  p RECORD;
  type_id TEXT;
  type_name TEXT;
  n INT;
BEGIN
  FOR p IN
    SELECT "id" FROM "Project" x
    WHERE NOT EXISTS (SELECT 1 FROM "TaskType" t WHERE t."projectId" = x."id" AND t."kind" = 'INITIATIVE')
  LOOP
    type_name := 'Initiative';
    n := 1;
    WHILE EXISTS (SELECT 1 FROM "TaskType" t WHERE t."projectId" = p."id" AND lower(t."name") = lower(type_name)) LOOP
      n := n + 1;
      type_name := 'Initiative ' || n;
    END LOOP;
    type_id := gen_random_uuid()::text;
    INSERT INTO "TaskType" ("id", "projectId", "name", "icon", "kind", "order", "updatedAt")
    VALUES (type_id, p."id", type_name, 'task', 'INITIATIVE',
            (SELECT COALESCE(max(t."order"), -1) + 1 FROM "TaskType" t WHERE t."projectId" = p."id"), NOW());
    INSERT INTO "TypeColumn" ("id", "typeId", "name", "colour", "order", "state", "defaultForState", "updatedAt")
    VALUES
      (gen_random_uuid()::text, type_id, 'Backlog',     'neutral', 0, 'BACKLOG',     true, NOW()),
      (gen_random_uuid()::text, type_id, 'To do',       'neutral', 1, 'TODO',        true, NOW()),
      (gen_random_uuid()::text, type_id, 'In progress', 'accent',  2, 'IN_PROGRESS', true, NOW()),
      (gen_random_uuid()::text, type_id, 'Done',        'success', 3, 'DONE',        true, NOW());
  END LOOP;
END $$;

-- One of each built-in type in a project.
DROP INDEX "TaskType_builtIn_key";
CREATE UNIQUE INDEX "TaskType_builtIn_key" ON "TaskType"("projectId", "kind") WHERE "kind" IN ('TASK', 'EPIC', 'INITIATIVE');

-- ── parent_everywhere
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

-- ── milestone_activity
-- A milestone's activity: when it was made, changed, released and reopened, and the tasks put on it and taken off, by whom.
-- Only adds: a milestone made before this starts with none.

-- CreateEnum
CREATE TYPE "MilestoneActivityKind" AS ENUM ('CREATED', 'EDITED', 'RELEASED', 'REOPENED', 'TASK_ADDED', 'TASK_TAKEN_OFF');

-- CreateTable
CREATE TABLE "MilestoneActivity" (
    "id" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "kind" "MilestoneActivityKind" NOT NULL,
    "userId" TEXT,
    "agentId" TEXT,
    "taskId" TEXT,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MilestoneActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MilestoneActivity_milestoneId_createdAt_idx" ON "MilestoneActivity"("milestoneId", "createdAt");

-- CreateIndex
CREATE INDEX "MilestoneActivity_taskId_idx" ON "MilestoneActivity"("taskId");

-- AddForeignKey
ALTER TABLE "MilestoneActivity" ADD CONSTRAINT "MilestoneActivity_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilestoneActivity" ADD CONSTRAINT "MilestoneActivity_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

