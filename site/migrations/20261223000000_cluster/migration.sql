-- AlterTable
ALTER TABLE "AgentRun" ADD COLUMN "awayFromHome" BOOLEAN,
ADD COLUMN "machine" TEXT;

-- CreateTable
CREATE TABLE "ProjectHome" (
    "projectId" TEXT NOT NULL,
    "machine" TEXT NOT NULL,
    "leftOn" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectHome_pkey" PRIMARY KEY ("projectId")
);

-- CreateIndex
CREATE INDEX "ProjectHome_machine_idx" ON "ProjectHome"("machine");
