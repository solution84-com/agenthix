-- CreateEnum
CREATE TYPE "RecentKind" AS ENUM ('SPACE', 'PROJECT', 'BOARD', 'TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PinKind" ADD VALUE 'TASK';
ALTER TYPE "PinKind" ADD VALUE 'ARTEFACT';
ALTER TYPE "PinKind" ADD VALUE 'WORKSPACE';
ALTER TYPE "PinKind" ADD VALUE 'ROUTINE';
ALTER TYPE "PinKind" ADD VALUE 'WORKROOM';

-- CreateTable
CREATE TABLE "RecentOpen" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "RecentKind" NOT NULL,
    "itemId" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecentOpen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecentOpen_userId_kind_openedAt_itemId_idx" ON "RecentOpen"("userId", "kind", "openedAt" DESC, "itemId" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "RecentOpen_userId_kind_itemId_key" ON "RecentOpen"("userId", "kind", "itemId");

-- AddForeignKey
ALTER TABLE "RecentOpen" ADD CONSTRAINT "RecentOpen_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
