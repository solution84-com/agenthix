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
