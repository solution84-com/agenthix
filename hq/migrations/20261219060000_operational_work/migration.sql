-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "operationalSince" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Task_operationalSince_idx" ON "Task"("operationalSince");

-- A task is due for a milestone, or operational, or neither: never both.
ALTER TABLE "Task" ADD CONSTRAINT "Task_one_due_check" CHECK ("milestoneId" IS NULL OR "operationalSince" IS NULL);
