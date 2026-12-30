-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "aiAssistEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "issue_context_caches" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "evidenceHash" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "generationModel" TEXT,
    "usedFallback" BOOLEAN NOT NULL DEFAULT false,
    "generatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "issue_context_caches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "issue_context_caches_issueId_key" ON "issue_context_caches"("issueId");

-- CreateIndex
CREATE INDEX "issue_context_caches_projectId_generatedAt_idx" ON "issue_context_caches"("projectId", "generatedAt");

-- AddForeignKey
ALTER TABLE "issue_context_caches" ADD CONSTRAINT "issue_context_caches_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_context_caches" ADD CONSTRAINT "issue_context_caches_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
