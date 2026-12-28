-- AlterTable
ALTER TABLE "project_members" ADD COLUMN     "assignedModuleId" TEXT,
ADD COLUMN     "leadId" TEXT,
ADD COLUMN     "onboardingEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "project_members_assignedModuleId_idx" ON "project_members"("assignedModuleId");

-- CreateIndex
CREATE INDEX "project_members_leadId_idx" ON "project_members"("leadId");

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_assignedModuleId_fkey" FOREIGN KEY ("assignedModuleId") REFERENCES "modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
