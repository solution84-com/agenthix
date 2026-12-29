-- CreateEnum
CREATE TYPE "ComputerState" AS ENUM ('WAITING', 'STARTING', 'RUNNING', 'ENDING', 'ENDED');

-- AlterTable
ALTER TABLE "Org" ADD COLUMN     "computersIdleMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "computersMemoryGb" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "computersOn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "computersPerProject" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "Computer" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "executionSiteId" TEXT NOT NULL,
    "state" "ComputerState" NOT NULL DEFAULT 'WAITING',
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "askedForUserId" TEXT NOT NULL,
    "askedByAgentId" TEXT,
    "environment" TEXT,
    "environmentAt" TIMESTAMP(3),
    "startingAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "ticketHash" TEXT,
    "secretHash" TEXT,
    "machine" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "endedWhy" TEXT,
    "endedByUserId" TEXT,
    "saveTriedAt" TIMESTAMP(3),
    "saveProblem" TEXT,
    "savedAt" TIMESTAMP(3),
    "savedAs" JSONB,
    "endAnyway" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Computer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComputerUse" (
    "id" TEXT NOT NULL,
    "computerId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "forUserId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3) NOT NULL,
    "waitedAt" TIMESTAMP(3),

    CONSTRAINT "ComputerUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComputerApp" (
    "id" TEXT NOT NULL,
    "computerId" TEXT NOT NULL,
    "port" INTEGER NOT NULL,
    "folder" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComputerApp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ComputerApp_computerId_port_key" ON "ComputerApp"("computerId", "port");

-- CreateIndex
CREATE INDEX "Computer_projectId_askedAt_idx" ON "Computer"("projectId", "askedAt");

-- CreateIndex
CREATE INDEX "Computer_executionSiteId_state_askedAt_idx" ON "Computer"("executionSiteId", "state", "askedAt");

-- AddForeignKey
ALTER TABLE "Computer" ADD CONSTRAINT "Computer_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Computer" ADD CONSTRAINT "Computer_executionSiteId_fkey" FOREIGN KEY ("executionSiteId") REFERENCES "ExecutionSite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "ComputerUse_computerId_sessionId_key" ON "ComputerUse"("computerId", "sessionId");

-- CreateIndex
CREATE INDEX "ComputerUse_sessionId_joinedAt_idx" ON "ComputerUse"("sessionId", "joinedAt");

-- AddForeignKey
ALTER TABLE "ComputerUse" ADD CONSTRAINT "ComputerUse_computerId_fkey" FOREIGN KEY ("computerId") REFERENCES "Computer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComputerUse" ADD CONSTRAINT "ComputerUse_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AgentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComputerApp" ADD CONSTRAINT "ComputerApp_computerId_fkey" FOREIGN KEY ("computerId") REFERENCES "Computer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterEnum
ALTER TYPE "SecretRecordAction" ADD VALUE 'TO_COMPUTER';

-- What a place has is in its Default environment from here on.
-- AlterTable
ALTER TABLE "PlaceSecret" ADD COLUMN     "environment" TEXT NOT NULL DEFAULT 'Default';

-- AlterTable
ALTER TABLE "SecretRecord" ADD COLUMN     "environment" TEXT NOT NULL DEFAULT 'Default';

-- AlterTable
ALTER TABLE "PlaceVariable" ADD COLUMN     "environment" TEXT NOT NULL DEFAULT 'Default';

-- AlterTable
ALTER TABLE "PlaceVariableChange" ADD COLUMN     "environment" TEXT NOT NULL DEFAULT 'Default';

-- DropIndex
DROP INDEX "PlaceSecret_placeType_placeId_name_key";

-- DropIndex
DROP INDEX "SecretRecord_placeType_placeId_secretName_at_idx";

-- DropIndex
DROP INDEX "PlaceVariable_placeType_placeId_name_key";

-- DropIndex
DROP INDEX "PlaceVariableChange_placeType_placeId_name_at_idx";

-- CreateIndex
CREATE UNIQUE INDEX "PlaceSecret_placeType_placeId_environment_name_key" ON "PlaceSecret"("placeType", "placeId", "environment", "name");

-- CreateIndex
CREATE INDEX "SecretRecord_placeType_placeId_environment_secretName_at_idx" ON "SecretRecord"("placeType", "placeId", "environment", "secretName", "at");

-- CreateIndex
CREATE UNIQUE INDEX "PlaceVariable_placeType_placeId_environment_name_key" ON "PlaceVariable"("placeType", "placeId", "environment", "name");

-- CreateIndex
CREATE INDEX "PlaceVariableChange_placeType_placeId_environment_name_at_idx" ON "PlaceVariableChange"("placeType", "placeId", "environment", "name", "at");

-- CreateTable
CREATE TABLE "PlaceEnvironment" (
    "id" TEXT NOT NULL,
    "placeType" "WorkspaceOwnerType" NOT NULL,
    "placeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "forComputers" BOOLEAN NOT NULL DEFAULT false,
    "forComputersById" TEXT,
    "forComputersAt" TIMESTAMP(3),

    CONSTRAINT "PlaceEnvironment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlaceEnvironment_placeType_placeId_name_key" ON "PlaceEnvironment"("placeType", "placeId", "name");

-- AlterTable
ALTER TABLE "WorkspaceBranch" ADD COLUMN     "fromComputer" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "AgentSession" ADD COLUMN     "computerApprovedAt" TIMESTAMP(3),
ADD COLUMN     "computerDeniedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ComputerUse" ADD COLUMN     "approvedAt" TIMESTAMP(3);
