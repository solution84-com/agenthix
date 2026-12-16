-- ── product tree

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "parentId" TEXT;

-- CreateTable
CREATE TABLE "ProjectProduct" (
    "projectId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectProduct_pkey" PRIMARY KEY ("projectId","productId")
);

-- CreateTable
CREATE TABLE "TaskProduct" (
    "taskId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskProduct_pkey" PRIMARY KEY ("taskId","productId")
);

-- CreateIndex
CREATE INDEX "ProjectProduct_productId_idx" ON "ProjectProduct"("productId");

-- CreateIndex
CREATE INDEX "TaskProduct_productId_idx" ON "TaskProduct"("productId");

-- CreateIndex
CREATE INDEX "Product_parentId_idx" ON "Product"("parentId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProduct" ADD CONSTRAINT "ProjectProduct_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProduct" ADD CONSTRAINT "ProjectProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskProduct" ADD CONSTRAINT "TaskProduct_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskProduct" ADD CONSTRAINT "TaskProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: each project's one product becomes the first product it works on. No task is given a product.
INSERT INTO "ProjectProduct" ("projectId", "productId", "position")
SELECT "id", "productId", 0 FROM "Project" WHERE "productId" IS NOT NULL;

-- ── organisation task types

-- An organisation's task type: a TaskType with no project, offered in every project. Every existing type keeps its
-- project; nothing is moved or lost.
ALTER TABLE "TaskType" ALTER COLUMN "projectId" DROP NOT NULL;

-- The organisation's types are unique by name among themselves (a project's are, by TaskType_projectId_name_key).
CREATE UNIQUE INDEX "TaskType_org_name_key" ON "TaskType"("name") WHERE "projectId" IS NULL;
