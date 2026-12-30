-- CreateEnum
CREATE TYPE "OnboardingEntityType" AS ENUM ('ISSUE', 'ADR', 'RFC', 'MODULE');

-- CreateTable
CREATE TABLE "onboarding_exploration_events" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entityType" "OnboardingEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "viewDate" DATE NOT NULL,
    "viewCount" INTEGER NOT NULL DEFAULT 1,
    "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_exploration_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_readiness_reports" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resolvedLeadId" TEXT,
    "memberJoinedAt" TIMESTAMP(3) NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "status" "OnboardingArtifactStatus" NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "activityLevel" TEXT,
    "coverageScore" INTEGER,
    "joinerContent" JSONB,
    "leadContent" JSONB,
    "metricsSnapshot" JSONB,
    "error" TEXT,
    "generationModel" TEXT,
    "usedFallback" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "generatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_readiness_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "onboarding_exploration_events_projectId_userId_lastAt_idx" ON "onboarding_exploration_events"("projectId", "userId", "lastAt");

-- CreateIndex
CREATE INDEX "onboarding_exploration_events_viewDate_idx" ON "onboarding_exploration_events"("viewDate");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_exploration_events_projectId_userId_entityType_e_key" ON "onboarding_exploration_events"("projectId", "userId", "entityType", "entityId", "viewDate");

-- CreateIndex
CREATE INDEX "onboarding_readiness_reports_projectId_status_idx" ON "onboarding_readiness_reports"("projectId", "status");

-- CreateIndex
CREATE INDEX "onboarding_readiness_reports_resolvedLeadId_idx" ON "onboarding_readiness_reports"("resolvedLeadId");

-- CreateIndex
CREATE INDEX "onboarding_readiness_reports_status_archivedAt_idx" ON "onboarding_readiness_reports"("status", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_readiness_reports_projectId_userId_key" ON "onboarding_readiness_reports"("projectId", "userId");

-- AddForeignKey
ALTER TABLE "onboarding_exploration_events" ADD CONSTRAINT "onboarding_exploration_events_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_exploration_events" ADD CONSTRAINT "onboarding_exploration_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_readiness_reports" ADD CONSTRAINT "onboarding_readiness_reports_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_readiness_reports" ADD CONSTRAINT "onboarding_readiness_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_readiness_reports" ADD CONSTRAINT "onboarding_readiness_reports_resolvedLeadId_fkey" FOREIGN KEY ("resolvedLeadId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
