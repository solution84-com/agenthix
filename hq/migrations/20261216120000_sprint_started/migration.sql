-- A sprint is in progress once someone starts it, until it is finished: finishing one starts none.
ALTER TABLE "Sprint" ADD COLUMN "startedAt" TIMESTAMP(3);

-- Each project's running sprint stays running: the lowest-numbered not finished was its current one. It counts as
-- started on its first day.
UPDATE "Sprint" AS s
SET "startedAt" = s."startDate"
FROM (
  SELECT DISTINCT ON ("projectId") "id"
  FROM "Sprint"
  WHERE "finishedAt" IS NULL
  ORDER BY "projectId", "number" ASC
) AS running
WHERE s."id" = running."id";
