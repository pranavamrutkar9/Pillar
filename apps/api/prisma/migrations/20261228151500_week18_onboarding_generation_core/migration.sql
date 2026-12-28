-- CreateEnum
CREATE TYPE "OnboardingArtifactStatus" AS ENUM ('PENDING', 'GENERATING', 'READY', 'FAILED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "OnboardingJobKind" AS ENUM ('DAY0_BRIEF', 'DAY7_READINESS');

-- CreateEnum
CREATE TYPE "OnboardingJobStatus" AS ENUM ('PENDING', 'CLAIMED', 'COMPLETED', 'FAILED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'ONBOARDING_BRIEF_READY';
ALTER TYPE "NotificationType" ADD VALUE 'ONBOARDING_READINESS_READY';

-- CreateTable
CREATE TABLE "onboarding_generation_jobs" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "OnboardingJobKind" NOT NULL,
    "version" INTEGER NOT NULL,
    "memberJoinedAt" TIMESTAMP(3) NOT NULL,
    "status" "OnboardingJobStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRetryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseOwner" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "payload" JSONB,
    "lastError" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_generation_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_briefs" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignedModuleId" TEXT,
    "memberJoinedAt" TIMESTAMP(3) NOT NULL,
    "status" "OnboardingArtifactStatus" NOT NULL DEFAULT 'PENDING',
    "content" JSONB,
    "sourceSnapshot" JSONB,
    "error" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "generationModel" TEXT,
    "usedFallback" BOOLEAN NOT NULL DEFAULT false,
    "dismissedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "generatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_briefs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "onboarding_generation_jobs_status_nextRetryAt_leaseExpiresA_idx" ON "onboarding_generation_jobs"("status", "nextRetryAt", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "onboarding_generation_jobs_projectId_userId_idx" ON "onboarding_generation_jobs"("projectId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_generation_jobs_projectId_userId_kind_version_key" ON "onboarding_generation_jobs"("projectId", "userId", "kind", "version");

-- CreateIndex
CREATE INDEX "onboarding_briefs_projectId_status_idx" ON "onboarding_briefs"("projectId", "status");

-- CreateIndex
CREATE INDEX "onboarding_briefs_status_archivedAt_idx" ON "onboarding_briefs"("status", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_briefs_projectId_userId_key" ON "onboarding_briefs"("projectId", "userId");

-- AddForeignKey
ALTER TABLE "onboarding_generation_jobs" ADD CONSTRAINT "onboarding_generation_jobs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_generation_jobs" ADD CONSTRAINT "onboarding_generation_jobs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_briefs" ADD CONSTRAINT "onboarding_briefs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_briefs" ADD CONSTRAINT "onboarding_briefs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_briefs" ADD CONSTRAINT "onboarding_briefs_assignedModuleId_fkey" FOREIGN KEY ("assignedModuleId") REFERENCES "modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
