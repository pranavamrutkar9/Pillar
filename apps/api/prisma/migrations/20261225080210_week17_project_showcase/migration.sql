/*
  Warnings:

  - A unique constraint covering the columns `[userId,type,sourceId]` on the table `notifications` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[showcaseSlug]` on the table `projects` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "ProjectSlugKind" AS ENUM ('ACTIVE', 'REDIRECT');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'PROJECT_MILESTONE_SHIPPED';

-- AlterTable
ALTER TABLE "cycles" ADD COLUMN     "completedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "sourceId" TEXT;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "isShowcasePublic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "liveDemoUrl" TEXT,
ADD COLUMN     "showMilestones" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "showRepositoryLink" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "showRoadmap" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "showTeam" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "showcaseSlug" TEXT,
ADD COLUMN     "showcaseSummary" TEXT;

-- CreateTable
CREATE TABLE "project_slugs" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "kind" "ProjectSlugKind" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_slugs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_milestones" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "cycleId" TEXT,
    "title" TEXT NOT NULL,
    "shippedIssuesCount" INTEGER NOT NULL,
    "shippedAt" TIMESTAMP(3) NOT NULL,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_follows" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_follows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_slugs_slug_key" ON "project_slugs"("slug");

-- CreateIndex
CREATE INDEX "project_slugs_projectId_kind_idx" ON "project_slugs"("projectId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "project_milestones_cycleId_key" ON "project_milestones"("cycleId");

-- CreateIndex
CREATE INDEX "project_milestones_projectId_isHidden_shippedAt_idx" ON "project_milestones"("projectId", "isHidden", "shippedAt");

-- CreateIndex
CREATE INDEX "project_follows_userId_idx" ON "project_follows"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "project_follows_projectId_userId_key" ON "project_follows"("projectId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_type_sourceId_key" ON "notifications"("userId", "type", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "projects_showcaseSlug_key" ON "projects"("showcaseSlug");

-- CreateIndex
CREATE INDEX "projects_isShowcasePublic_showcasePolicy_idx" ON "projects"("isShowcasePublic", "showcasePolicy");

-- AddForeignKey
ALTER TABLE "project_slugs" ADD CONSTRAINT "project_slugs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "cycles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_follows" ADD CONSTRAINT "project_follows_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_follows" ADD CONSTRAINT "project_follows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
