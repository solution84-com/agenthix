-- What a count can't show: each seeded value the newer migrations carry under another name, or into another place, or
-- must leave as it was, and that is not so after them, as one line. No lines: every value was carried.
SELECT "id" || ' lost its milestone' FROM "Task"
  WHERE "id" IN ('migration-check-due', 'migration-check-done') AND "milestoneId" IS DISTINCT FROM 'migration-check-milestone';
SELECT 'the task under another has no parent' WHERE NOT EXISTS (
  SELECT 1 FROM "Task" WHERE "id" = 'migration-check-under' AND "parentId" = 'migration-check-due');
-- A label is the organisation's own word: none makes a task operational.
SELECT "id" || ' became operational' FROM "Task" WHERE "operationalSince" IS NOT NULL;
