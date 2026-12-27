-- ── Who did it

-- AlterTable
ALTER TABLE "TaskActivity" ADD COLUMN     "viaConnection" TEXT;

-- AlterTable
ALTER TABLE "TaskComment" ADD COLUMN     "viaConnection" TEXT;

-- AlterTable
ALTER TABLE "MilestoneActivity" ADD COLUMN     "viaConnection" TEXT;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "queuedViaConnection" TEXT;

-- ── Pages through a connection

-- AlterTable
ALTER TABLE "KnowledgeChange" ADD COLUMN "viaConnection" TEXT;

-- AlterTable
ALTER TABLE "PersonConnection" ADD COLUMN "canReadPages" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "canWritePages" BOOLEAN NOT NULL DEFAULT false;

-- ── A place's artefacts

-- CreateTable
CREATE TABLE "PlaceArtefact" (
    "id" TEXT NOT NULL,
    "projectId" TEXT,
    "personId" TEXT,
    "statusOf" TEXT,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entry" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "files" JSONB NOT NULL,
    "writtenById" TEXT,
    "viaConnection" TEXT,
    "writtenByAgentId" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaceArtefact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlaceArtefact_one_place" CHECK (("projectId" IS NULL) <> ("personId" IS NULL))
);

-- CreateTable
CREATE TABLE "PlaceArtefactUpload" (
    "id" TEXT NOT NULL,
    "holder" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "fileCount" INTEGER NOT NULL DEFAULT 0,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaceArtefactUpload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlaceArtefact_statusOf_key" ON "PlaceArtefact"("statusOf");

-- CreateIndex
CREATE INDEX "PlaceArtefact_projectId_publishedAt_idx" ON "PlaceArtefact"("projectId", "publishedAt");

-- CreateIndex
CREATE INDEX "PlaceArtefact_personId_idx" ON "PlaceArtefact"("personId");

-- CreateIndex
CREATE INDEX "PlaceArtefact_deletedAt_idx" ON "PlaceArtefact"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PlaceArtefactUpload_tokenHash_key" ON "PlaceArtefactUpload"("tokenHash");

-- CreateIndex
CREATE INDEX "PlaceArtefactUpload_createdAt_idx" ON "PlaceArtefactUpload"("createdAt");

-- AddForeignKey
ALTER TABLE "PlaceArtefact" ADD CONSTRAINT "PlaceArtefact_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaceArtefact" ADD CONSTRAINT "PlaceArtefact_personId_fkey" FOREIGN KEY ("personId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── The routine that writes a status update

-- AlterTable
ALTER TABLE "Routine" ADD COLUMN     "statusOf" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Routine_statusOf_key" ON "Routine"("statusOf");

-- ── Questions and working with you

-- CreateEnum
CREATE TYPE "QuestionState" AS ENUM ('OPEN', 'ANSWERED', 'DISMISSED', 'CLOSED', 'NOT_THEIRS', 'WITHDRAWN');

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "aroundWhen" TEXT,
ADD COLUMN     "aroundWhenChangedAt" TIMESTAMP(3),
ADD COLUMN     "howToWork" TEXT,
ADD COLUMN     "howToWorkChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "taskId" TEXT,
    "forUserId" TEXT NOT NULL,
    "askedByUserId" TEXT,
    "connectionId" TEXT,
    "viaConnection" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "options" JSONB NOT NULL DEFAULT '[]',
    "several" BOOLEAN NOT NULL DEFAULT false,
    "recommendedIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "estimateMinutes" INTEGER,
    "neededBy" DATE,
    "holdsUpWork" BOOLEAN NOT NULL DEFAULT false,
    "heldUpMinutes" INTEGER,
    "askedAt" TEXT,
    "state" "QuestionState" NOT NULL DEFAULT 'OPEN',
    "answerOptionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "answerText" TEXT,
    "withdrawnReason" TEXT,
    "settledAt" TIMESTAMP(3),
    "readBackAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Question_forUserId_state_idx" ON "Question"("forUserId", "state");

-- CreateIndex
CREATE INDEX "Question_taskId_idx" ON "Question"("taskId");

-- CreateIndex
CREATE INDEX "Question_projectId_state_idx" ON "Question"("projectId", "state");

-- CreateIndex
CREATE INDEX "Question_askedByUserId_state_idx" ON "Question"("askedByUserId", "state");

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Who does a task

-- A task has one owner, a person, and at most one agent that does it: one of the project's, or one connected to Agenthix.
-- Every task keeps the agent it has.
ALTER TABLE "Task" ADD COLUMN "assignedUserId" TEXT,
ADD COLUMN "assignedConnectionId" TEXT,
ADD COLUMN "assignedViaConnection" TEXT;

ALTER TABLE "Task" ADD CONSTRAINT "Task_one_holder_check" CHECK ("assignedAgentId" IS NULL OR "assignedUserId" IS NULL);
ALTER TABLE "Task" ADD CONSTRAINT "Task_no_person_alone_check" CHECK ("assignedUserId" IS NULL OR "assignedConnectionId" IS NOT NULL);

ALTER TABLE "Task" ADD CONSTRAINT "Task_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Task_assignedUserId_idx" ON "Task"("assignedUserId");

-- ── Project events

-- CreateEnum
CREATE TYPE "ProjectEventKind" AS ENUM ('DECISION', 'RELEASE', 'INCIDENT', 'PLAN_CHANGE', 'MILESTONE_CREATED', 'MILESTONE_RELEASED', 'MILESTONE_MOVED', 'SPRINT_STARTED', 'SPRINT_FINISHED', 'PEOPLE_ADDED', 'PEOPLE_REMOVED', 'AGENTS_ADDED', 'AGENTS_REMOVED', 'LEAD_CHANGED');

-- CreateTable
CREATE TABLE "ProjectEvent" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "ProjectEventKind" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "title" TEXT,
    "reason" TEXT,
    "link" TEXT,
    "userId" TEXT,
    "viaConnection" TEXT,
    "agentId" TEXT,
    "decidedById" TEXT,
    "decidedVia" TEXT,
    "peopleIds" TEXT[],
    "agentIds" TEXT[],
    "milestoneId" TEXT,
    "sprintId" TEXT,
    "fromDate" DATE,
    "toDate" DATE,
    "tookOver" BOOLEAN NOT NULL DEFAULT false,
    "replacesId" TEXT,
    "blankedAt" TIMESTAMP(3),
    "blankedById" TEXT,

    CONSTRAINT "ProjectEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectEvent_replacesId_key" ON "ProjectEvent"("replacesId");

-- CreateIndex
CREATE INDEX "ProjectEvent_projectId_at_id_idx" ON "ProjectEvent"("projectId", "at", "id");

-- AddForeignKey
ALTER TABLE "ProjectEvent" ADD CONSTRAINT "ProjectEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectEvent" ADD CONSTRAINT "ProjectEvent_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "ProjectEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── A new owner reads the task first

-- Any member may change who owns a task. A start that would run with the new owner's access waits until they have read
-- it; every task there is has the owner it had, who has nothing new to read.
ALTER TYPE "TaskActivityKind" ADD VALUE 'OWNER_CHANGED';
ALTER TABLE "Task" ADD COLUMN "ownerUnread" BOOLEAN NOT NULL DEFAULT false;

-- ── What a connected agent reports

-- What a connected agent last said of its work on a task. It goes with the connection, whoever takes it off.
CREATE TYPE "AgentReportState" AS ENUM ('RUNNING', 'NEEDS_YOU', 'STOPPED');
ALTER TABLE "Task" ADD COLUMN "reportedState" "AgentReportState",
ADD COLUMN "reportedWhere" TEXT,
ADD COLUMN "reportedLink" TEXT,
ADD COLUMN "reportedAt" TIMESTAMP(3);
ALTER TABLE "Task" ADD CONSTRAINT "Task_report_check" CHECK (
  ("reportedState" IS NULL AND "reportedAt" IS NULL AND "reportedWhere" IS NULL AND "reportedLink" IS NULL)
  OR ("reportedState" IS NOT NULL AND "reportedAt" IS NOT NULL AND "assignedConnectionId" IS NOT NULL)
);

-- ── An agent asks during a run

-- An Agenthix agent asks a person during a run of a task; a later run is given what came of it.
ALTER TABLE "Question" ADD COLUMN "askedByAgentId" TEXT,
ADD COLUMN "givenToRunAt" TIMESTAMP(3);
