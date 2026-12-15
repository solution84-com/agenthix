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
