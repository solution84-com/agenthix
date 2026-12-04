-- CreateEnum
CREATE TYPE "SpaceKind" AS ENUM ('TEAM', 'PERSON');

-- CreateEnum
CREATE TYPE "SpaceRole" AS ENUM ('ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "ProjectChangeKind" AS ENUM ('MOVED', 'TAKEN_OVER', 'CLOSED', 'REOPENED');

-- AlterEnum
ALTER TYPE "ProjectAccessLevel" ADD VALUE 'SPACE';

-- AlterEnum: a pinned team space (the space switcher's Pinned)
ALTER TYPE "PinKind" ADD VALUE 'SPACE';

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "closedById" TEXT,
ADD COLUMN     "finishesOn" DATE,
ADD COLUMN     "spaceId" TEXT,
ADD COLUMN     "startsOn" DATE;

-- CreateTable
CREATE TABLE "Space" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT,
    "kind" "SpaceKind" NOT NULL,
    "personOwnerId" TEXT,
    "defaultSiteId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Space_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpaceMember" (
    "spaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "SpaceRole" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpaceMember_pkey" PRIMARY KEY ("spaceId","userId")
);

-- CreateTable
CREATE TABLE "ProjectChange" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "ProjectChangeKind" NOT NULL,
    "byId" TEXT,
    "fromSpaceId" TEXT,
    "toSpaceId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Space_key_key" ON "Space"("key");

-- CreateIndex
CREATE UNIQUE INDEX "Space_personOwnerId_key" ON "Space"("personOwnerId");

-- CreateIndex
CREATE INDEX "SpaceMember_userId_idx" ON "SpaceMember"("userId");

-- CreateIndex
CREATE INDEX "ProjectChange_projectId_at_idx" ON "ProjectChange"("projectId", "at");

-- CreateIndex
CREATE INDEX "Project_spaceId_idx" ON "Project"("spaceId");

-- AddForeignKey
ALTER TABLE "Space" ADD CONSTRAINT "Space_personOwnerId_fkey" FOREIGN KEY ("personOwnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Space" ADD CONSTRAINT "Space_defaultSiteId_fkey" FOREIGN KEY ("defaultSiteId") REFERENCES "ExecutionSite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpaceMember" ADD CONSTRAINT "SpaceMember_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpaceMember" ADD CONSTRAINT "SpaceMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectChange" ADD CONSTRAINT "ProjectChange_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectChange" ADD CONSTRAINT "ProjectChange_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectChange" ADD CONSTRAINT "ProjectChange_fromSpaceId_fkey" FOREIGN KEY ("fromSpaceId") REFERENCES "Space"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectChange" ADD CONSTRAINT "ProjectChange_toSpaceId_fkey" FOREIGN KEY ("toSpaceId") REFERENCES "Space"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Backfill (spaces spec S26): every project into a space, every row kept ──────────────────────────────────

-- A person space for each person who has an account (deactivated included) or still owns a personal project.
INSERT INTO "Space" ("id", "name", "key", "kind", "personOwnerId", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'Your space', 'person-' || u."id", 'PERSON', u."id", NOW(), NOW()
FROM "User" u
WHERE u."erasedAt" IS NULL
   OR EXISTS (SELECT 1 FROM "Project" p WHERE p."personalOwnerId" = u."id");

-- Each personal project into its owner's person space.
UPDATE "Project" p SET "spaceId" = s."id"
FROM "Space" s
WHERE p."personalOwnerId" IS NOT NULL AND s."personOwnerId" = p."personalOwnerId";

-- The person's own default project is now called Personal.
UPDATE "Project" SET "name" = 'Personal' WHERE "personalSpace" AND "name" = 'My tasks';

-- General, once anyone has an account; a fresh install's setup makes it instead.
INSERT INTO "Space" ("id", "name", "key", "description", "kind", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'General', 'general', NULL, 'TEAM', NOW(), NOW()
WHERE EXISTS (SELECT 1 FROM "User") OR EXISTS (SELECT 1 FROM "Project" WHERE "personalOwnerId" IS NULL);

-- Every other project into General.
UPDATE "Project" SET "spaceId" = (SELECT "id" FROM "Space" WHERE "key" = 'general')
WHERE "personalOwnerId" IS NULL;

-- General's people: org admins as its admins, every other active member as a member. No project member row is
-- added: a space role counts in no project (S6).
INSERT INTO "SpaceMember" ("spaceId", "userId", "role", "createdAt")
SELECT s."id", u."id", CASE WHEN us."role" = 'ADMIN' THEN 'ADMIN'::"SpaceRole" ELSE 'MEMBER'::"SpaceRole" END, NOW()
FROM "User" u
JOIN "UserSettings" us ON us."userId" = u."id"
CROSS JOIN "Space" s
WHERE s."key" = 'general' AND u."deactivatedAt" IS NULL AND u."erasedAt" IS NULL;

-- ── Tighten ─────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE "Project" ALTER COLUMN "spaceId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

