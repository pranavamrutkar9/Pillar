-- CreateEnum
CREATE TYPE "ContributionType" AS ENUM ('ISSUE_CLOSED', 'ADR_AUTHORED', 'RFC_AUTHORED', 'PR_AUTHORED', 'PR_MERGED', 'PR_LINKED', 'MODULE_OWNED', 'COMMENT_CREATED');

-- CreateEnum
CREATE TYPE "ProfileProjectVisibility" AS ENUM ('PUBLIC', 'ANONYMIZED', 'PRIVATE');

-- CreateEnum
CREATE TYPE "ProjectShowcasePolicy" AS ENUM ('NONE', 'ANONYMIZED_ONLY', 'PUBLIC_ALLOWED');

-- AlterTable
ALTER TABLE "modules" ADD COLUMN     "ownerId" TEXT;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "showcasePolicy" "ProjectShowcasePolicy" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "techStack" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "isProfilePublic" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "contributions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "type" "ContributionType" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_contribution_summaries" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "issuesClosed" INTEGER NOT NULL DEFAULT 0,
    "adrsAuthored" INTEGER NOT NULL DEFAULT 0,
    "rfcsAuthored" INTEGER NOT NULL DEFAULT 0,
    "prsAuthored" INTEGER NOT NULL DEFAULT 0,
    "prsMerged" INTEGER NOT NULL DEFAULT 0,
    "prsLinked" INTEGER NOT NULL DEFAULT 0,
    "modulesOwned" INTEGER NOT NULL DEFAULT 0,
    "comments" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_contribution_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_project_privacy" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "visibility" "ProfileProjectVisibility" NOT NULL DEFAULT 'PRIVATE',
    "showRole" BOOLEAN NOT NULL DEFAULT false,
    "showIssues" BOOLEAN NOT NULL DEFAULT false,
    "showAdrs" BOOLEAN NOT NULL DEFAULT false,
    "showPullRequests" BOOLEAN NOT NULL DEFAULT false,
    "showModules" BOOLEAN NOT NULL DEFAULT false,
    "includeInHeatmap" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_project_privacy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "username_redirects" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "previousUsername" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "username_redirects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_ownership_history" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "previousOwnerId" TEXT,
    "newOwnerId" TEXT NOT NULL,
    "assignedBy" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "module_ownership_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contributions_userId_occurredAt_idx" ON "contributions"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "contributions_projectId_occurredAt_idx" ON "contributions"("projectId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "contributions_userId_type_sourceId_key" ON "contributions"("userId", "type", "sourceId");

-- CreateIndex
CREATE INDEX "daily_contribution_summaries_userId_date_idx" ON "daily_contribution_summaries"("userId", "date");

-- CreateIndex
CREATE INDEX "daily_contribution_summaries_projectId_date_idx" ON "daily_contribution_summaries"("projectId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "daily_contribution_summaries_userId_projectId_date_key" ON "daily_contribution_summaries"("userId", "projectId", "date");

-- CreateIndex
CREATE INDEX "user_project_privacy_userId_idx" ON "user_project_privacy"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "user_project_privacy_userId_projectId_key" ON "user_project_privacy"("userId", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "username_redirects_previousUsername_key" ON "username_redirects"("previousUsername");

-- CreateIndex
CREATE INDEX "username_redirects_previousUsername_idx" ON "username_redirects"("previousUsername");

-- CreateIndex
CREATE INDEX "module_ownership_history_moduleId_assignedAt_idx" ON "module_ownership_history"("moduleId", "assignedAt");

-- CreateIndex
CREATE INDEX "module_ownership_history_newOwnerId_idx" ON "module_ownership_history"("newOwnerId");

-- CreateIndex
CREATE INDEX "modules_ownerId_idx" ON "modules"("ownerId");

-- AddForeignKey
ALTER TABLE "modules" ADD CONSTRAINT "modules_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_contribution_summaries" ADD CONSTRAINT "daily_contribution_summaries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_contribution_summaries" ADD CONSTRAINT "daily_contribution_summaries_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_project_privacy" ADD CONSTRAINT "user_project_privacy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_project_privacy" ADD CONSTRAINT "user_project_privacy_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "username_redirects" ADD CONSTRAINT "username_redirects_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_ownership_history" ADD CONSTRAINT "module_ownership_history_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_ownership_history" ADD CONSTRAINT "module_ownership_history_previousOwnerId_fkey" FOREIGN KEY ("previousOwnerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_ownership_history" ADD CONSTRAINT "module_ownership_history_newOwnerId_fkey" FOREIGN KEY ("newOwnerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Case-insensitive unique indexes
CREATE UNIQUE INDEX "users_lower_username_idx" ON "users" (LOWER("username")) WHERE "username" IS NOT NULL;
CREATE UNIQUE INDEX "username_redirects_lower_idx" ON "username_redirects" (LOWER("previousUsername"));
