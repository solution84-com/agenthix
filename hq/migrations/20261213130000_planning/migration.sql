-- Planning across projects (adr-0231 to adr-0234): a parent in any project, milestones any task may have, the Planner
-- role, what blocks a task, and comments by topic. Every row is kept. The Initiative types are in the next migration:
-- Postgres can't use an enum value in the transaction that adds it.

-- AlterEnum
ALTER TYPE "ProjectRole" ADD VALUE 'PLANNER';
ALTER TYPE "TaskTypeKind" ADD VALUE 'INITIATIVE';

-- A new project is private unless its maker says otherwise; no project's own level changes.
ALTER TABLE "Project" ALTER COLUMN "accessLevel" SET DEFAULT 'PRIVATE';

-- ── A task's parent: the epic column under its new name, every value kept ─────────────────────────────────────
ALTER TABLE "Task" RENAME COLUMN "epicId" TO "parentId";
ALTER TABLE "Task" RENAME CONSTRAINT "Task_epicId_fkey" TO "Task_parentId_fkey";
ALTER INDEX "Task_epicId_idx" RENAME TO "Task_parentId_idx";

ALTER TABLE "Task" ADD COLUMN     "rewordedAt" TIMESTAMP(3),
ADD COLUMN     "rewordedById" TEXT;

CREATE INDEX "Task_milestoneId_idx" ON "Task"("milestoneId");

-- ── What a task waits on ──────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE "TaskBlock" (
    "taskId" TEXT NOT NULL,
    "blockedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskBlock_pkey" PRIMARY KEY ("taskId","blockedById")
);

CREATE INDEX "TaskBlock_blockedById_idx" ON "TaskBlock"("blockedById");

ALTER TABLE "TaskBlock" ADD CONSTRAINT "TaskBlock_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskBlock" ADD CONSTRAINT "TaskBlock_blockedById_fkey" FOREIGN KEY ("blockedById") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Milestones: a number from the project's one sequence, and a release ───────────────────────────────────────
ALTER TABLE "Milestone" ADD COLUMN     "description" TEXT,
ADD COLUMN     "number" INTEGER,
ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "releasedById" TEXT,
ALTER COLUMN "date" DROP NOT NULL;

-- Numbered after their project's highest task, by date.
UPDATE "Milestone" m
SET "number" = n."number"
FROM (
  SELECT x."id",
         COALESCE((SELECT max(t."number") FROM "Task" t WHERE t."projectId" = x."projectId"), 0)
           + row_number() OVER (PARTITION BY x."projectId" ORDER BY x."date", x."createdAt", x."id") AS "number"
  FROM "Milestone" x
) n
WHERE n."id" = m."id";

ALTER TABLE "Milestone" ALTER COLUMN "number" SET NOT NULL;

CREATE UNIQUE INDEX "Milestone_projectId_number_key" ON "Milestone"("projectId", "number");

ALTER TABLE "Milestone" ADD CONSTRAINT "Milestone_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Comments: open to who sees the tasks, edited, resolved, and who they name ─────────────────────────────────
ALTER TABLE "TaskComment" ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "open" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resolvedAt" TIMESTAMP(3),
ADD COLUMN     "resolvedById" TEXT;

CREATE TABLE "CommentMention" (
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "CommentMention_pkey" PRIMARY KEY ("commentId","userId")
);

CREATE INDEX "CommentMention_userId_idx" ON "CommentMention"("userId");

ALTER TABLE "CommentMention" ADD CONSTRAINT "CommentMention_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TaskComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommentMention" ADD CONSTRAINT "CommentMention_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What a person wrote is open. What was saved from a conversation may hold the work, and so may the three lines HQ
-- wrote in a person's name: about a branch that clashed, a branch that was merged, and who a task is done for. Only
-- their words tell those apart; a person's comment that happens to read the same stays closed.
UPDATE "TaskComment"
SET "open" = true
WHERE "authorType" = 'USER'
  AND NOT "savedFromConversation"
  AND "content" NOT LIKE 'I tried to merge the branch % into %, and nothing was merged: %'
  AND "content" NOT LIKE 'The branch % was merged into % as v% and closed.'
  AND "content" NOT LIKE 'This task is now done on behalf of %.';
