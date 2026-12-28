import {
  NotificationType,
  OnboardingArtifactStatus,
  OnboardingJobKind,
  OnboardingJobStatus,
  Prisma,
} from '@prisma/client';
import { prisma } from '../../../db/client.js';
import { lockProjectRow } from '../../../lib/dbLocks.js';
import type { ClaimedOnboardingJob } from './generationQueue.js';

export interface GenerationResultPayload {
  content: Prisma.InputJsonValue;
  sourceSnapshot?: Prisma.InputJsonValue | null;
  generationModel?: string | null;
  usedFallback?: boolean;
  notificationTitle?: string;
  notificationBody?: string;
}

export interface FinalizeJobResult {
  finalized: boolean;
  reason?:
    | 'job_missing'
    | 'job_not_claimed_by_lease'
    | 'member_missing'
    | 'member_rejoined'
    | 'onboarding_disabled'
    | 'artifact_missing'
    | 'artifact_version_mismatch'
    | 'artifact_archived'
    | 'unsupported_kind';
  notificationSourceId?: string;
}

async function cancelJobInTx(
  tx: Prisma.TransactionClient,
  jobId: string,
  leaseOwner: string
): Promise<void> {
  await tx.onboardingGenerationJob.updateMany({
    where: {
      id: jobId,
      status: OnboardingJobStatus.CLAIMED,
      leaseOwner,
    },
    data: {
      status: OnboardingJobStatus.CANCELLED,
      leaseOwner: null,
      leaseExpiresAt: null,
    },
  });
}

/**
 * Serialized finalization transaction implementing plan v3 section 8.2:
 * - One prisma.$transaction
 * - lockProjectRow(tx, projectId) FIRST
 * - Re-read job (still CLAIMED by this leaseOwner, not CANCELLED)
 * - Re-read ProjectMember (exists, joinedAt === job.memberJoinedAt, onboardingEnabled)
 * - Re-read artifact (version === job.version, not ARCHIVED)
 * - If any check fails: write nothing to artifact/notifications, mark job CANCELLED, return { finalized: false }
 * - If all checks pass: artifact READY, job COMPLETED, notification createMany({ skipDuplicates: true })
 * - No Socket.io, no email, no queue calls.
 */
export async function finalizeJob(
  job: Pick<
    ClaimedOnboardingJob,
    'id' | 'projectId' | 'userId' | 'kind' | 'version' | 'memberJoinedAt' | 'leaseOwner'
  >,
  result: GenerationResultPayload
): Promise<FinalizeJobResult> {
  return prisma.$transaction(
    async (tx) => {
      // 1. Acquire project row lock FIRST (matches POST/PATCH/DELETE /members)
      await lockProjectRow(tx, job.projectId);

      // 2. Re-read job: must still be CLAIMED by this leaseOwner (not CANCELLED or reclaimed)
      const currentJob = await tx.onboardingGenerationJob.findUnique({
        where: { id: job.id },
        select: {
          id: true,
          status: true,
          leaseOwner: true,
        },
      });
      if (!currentJob) {
        return { finalized: false, reason: 'job_missing' };
      }
      if (
        currentJob.status !== OnboardingJobStatus.CLAIMED ||
        currentJob.leaseOwner !== job.leaseOwner
      ) {
        return { finalized: false, reason: 'job_not_claimed_by_lease' };
      }

      // 3. Re-read ProjectMember: must exist, joinedAt matches, onboardingEnabled true
      const member = await tx.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: job.projectId,
            userId: job.userId,
          },
        },
        select: {
          joinedAt: true,
          onboardingEnabled: true,
        },
      });

      if (!member) {
        await cancelJobInTx(tx, job.id, job.leaseOwner);
        return { finalized: false, reason: 'member_missing' };
      }

      const expectedJoinedAtMs = new Date(job.memberJoinedAt).getTime();
      if (member.joinedAt.getTime() !== expectedJoinedAtMs) {
        await cancelJobInTx(tx, job.id, job.leaseOwner);
        return { finalized: false, reason: 'member_rejoined' };
      }

      if (!member.onboardingEnabled) {
        await cancelJobInTx(tx, job.id, job.leaseOwner);
        return { finalized: false, reason: 'onboarding_disabled' };
      }

      if (job.kind !== OnboardingJobKind.DAY0_BRIEF) {
        await cancelJobInTx(tx, job.id, job.leaseOwner);
        return { finalized: false, reason: 'unsupported_kind' };
      }

      // 4. Re-read artifact: version matches, not ARCHIVED
      const brief = await tx.onboardingBrief.findUnique({
        where: {
          projectId_userId: {
            projectId: job.projectId,
            userId: job.userId,
          },
        },
        select: {
          id: true,
          version: true,
          status: true,
        },
      });

      if (!brief) {
        await cancelJobInTx(tx, job.id, job.leaseOwner);
        return { finalized: false, reason: 'artifact_missing' };
      }

      if (brief.version !== job.version) {
        await cancelJobInTx(tx, job.id, job.leaseOwner);
        return { finalized: false, reason: 'artifact_version_mismatch' };
      }

      if (brief.status === OnboardingArtifactStatus.ARCHIVED) {
        await cancelJobInTx(tx, job.id, job.leaseOwner);
        return { finalized: false, reason: 'artifact_archived' };
      }

      // 5. Commit READY artifact, COMPLETED job, and deduplicated in-app Notification atomically
      const now = new Date();
      await tx.onboardingBrief.update({
        where: { id: brief.id },
        data: {
          status: OnboardingArtifactStatus.READY,
          content: result.content,
          ...(result.sourceSnapshot !== undefined
            ? { sourceSnapshot: result.sourceSnapshot ?? Prisma.JsonNull }
            : {}),
          generationModel: result.generationModel ?? null,
          usedFallback: result.usedFallback ?? false,
          error: null,
          generatedAt: now,
        },
      });

      await tx.onboardingGenerationJob.update({
        where: { id: job.id },
        data: {
          status: OnboardingJobStatus.COMPLETED,
          completedAt: now,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: null,
        },
      });

      const sourceId = `onboarding:day0:${job.projectId}:${job.userId}:v${job.version}`;
      await tx.notification.createMany({
        data: [
          {
            userId: job.userId,
            actorId: null,
            type: NotificationType.ONBOARDING_BRIEF_READY,
            sourceId,
            title: result.notificationTitle ?? 'Your Day 0 Brief is ready',
            body:
              result.notificationBody ??
              'Your personalized project onboarding brief is ready to review.',
            metadata: {
              projectId: job.projectId,
              briefVersion: job.version,
            } as Prisma.InputJsonValue,
          },
        ],
        skipDuplicates: true,
      });

      return { finalized: true, notificationSourceId: sourceId };
    },
    { maxWait: 10000, timeout: 20000 }
  );
}
