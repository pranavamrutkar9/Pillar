import { OnboardingArtifactStatus, OnboardingJobStatus } from '@prisma/client';
import { prisma } from '../../db/client.js';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export interface RetentionResult {
  explorationEventsDeleted: number;
  archivedBriefsDeleted: number;
  archivedReportsDeleted: number;
  oldJobsDeleted: number;
}

function utcDateCutoff(now: Date, daysAgo: number): Date {
  const utcToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(utcToday - daysAgo * 24 * 60 * 60 * 1000);
}

/**
 * Deletes expired onboarding telemetry, archived artifacts, and terminal jobs:
 * - OnboardingExplorationEvent with viewDate < UTC today - 90d
 * - ARCHIVED OnboardingBrief / OnboardingReadinessReport with archivedAt < now - 90d
 * - COMPLETED / CANCELLED OnboardingGenerationJob with updatedAt < now - 30d
 */
export async function runRetention(now: Date = new Date()): Promise<RetentionResult> {
  const eventCutoff = utcDateCutoff(now, 90);
  const archiveCutoff = new Date(now.getTime() - NINETY_DAYS_MS);
  const jobCutoff = new Date(now.getTime() - THIRTY_DAYS_MS);

  const [eventsRes, briefsRes, reportsRes, jobsRes] = await Promise.all([
    prisma.onboardingExplorationEvent.deleteMany({
      where: {
        viewDate: { lt: eventCutoff },
      },
    }),
    prisma.onboardingBrief.deleteMany({
      where: {
        status: OnboardingArtifactStatus.ARCHIVED,
        archivedAt: { lt: archiveCutoff },
      },
    }),
    prisma.onboardingReadinessReport.deleteMany({
      where: {
        status: OnboardingArtifactStatus.ARCHIVED,
        archivedAt: { lt: archiveCutoff },
      },
    }),
    prisma.onboardingGenerationJob.deleteMany({
      where: {
        status: {
          in: [OnboardingJobStatus.COMPLETED, OnboardingJobStatus.CANCELLED],
        },
        updatedAt: { lt: jobCutoff },
      },
    }),
  ]);

  return {
    explorationEventsDeleted: eventsRes.count,
    archivedBriefsDeleted: briefsRes.count,
    archivedReportsDeleted: reportsRes.count,
    oldJobsDeleted: jobsRes.count,
  };
}
