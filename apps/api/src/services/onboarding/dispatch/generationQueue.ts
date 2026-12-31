import crypto from 'node:crypto';
import {
  OnboardingArtifactStatus,
  OnboardingJobKind,
  OnboardingJobStatus,
  Prisma,
} from '@prisma/client';
import { prisma } from '../../../db/client.js';
import { lockProjectRow } from '../../../lib/dbLocks.js';
import { redactSecrets } from '../evidence/secretRedaction.js';

export const LEASE_DURATION_MS = 120_000;
export const BACKOFF_MS: readonly number[] = [15_000, 60_000, 300_000, 900_000];
export const MAX_ERROR_LENGTH = 300;
export const DEFAULT_MAX_ATTEMPTS = 5;

export interface EnqueueJobInput {
  projectId: string;
  userId: string;
  kind: OnboardingJobKind;
  version: number;
  memberJoinedAt: Date;
  payload?: Prisma.InputJsonValue | null;
  maxAttempts?: number;
}

export interface ClaimedOnboardingJob {
  id: string;
  projectId: string;
  userId: string;
  kind: OnboardingJobKind;
  version: number;
  memberJoinedAt: Date;
  status: OnboardingJobStatus;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: Date;
  leaseOwner: string;
  leaseExpiresAt: Date;
  payload: Prisma.JsonValue | null;
  lastError: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function redactAndTruncateError(err: unknown): string {
  const raw =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === 'string'
        ? err
        : 'Unknown error';

  const { text: secretRedacted } = redactSecrets(raw);
  const redacted = secretRedacted
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\s+/g, ' ')
    .trim();

  if (redacted.length <= MAX_ERROR_LENGTH) return redacted;
  return redacted.slice(0, MAX_ERROR_LENGTH - 3) + '...';
}

export function computeBackoffMs(attemptCount: number): number {
  const idx = Math.min(Math.max(0, attemptCount - 1), BACKOFF_MS.length - 1);
  return BACKOFF_MS[idx];
}

/**
 * Inserts a durable onboarding generation job INSIDE the caller's transaction.
 * Uses PostgreSQL NOW() for nextRetryAt/createdAt/updatedAt so enqueueing and
 * claiming share the exact same database clock (immune to app/DB clock skew).
 */
export async function enqueueJob(
  tx: Prisma.TransactionClient,
  input: EnqueueJobInput
): Promise<ClaimedOnboardingJob> {
  const id = `ob_${crypto.randomBytes(12).toString('hex')}`;
  const maxAttempts = input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const payloadJson =
    input.payload !== undefined && input.payload !== null
      ? JSON.stringify(input.payload)
      : null;

  const rows = await tx.$queryRaw<ClaimedOnboardingJob[]>`
    INSERT INTO "onboarding_generation_jobs" (
      "id",
      "projectId",
      "userId",
      "kind",
      "version",
      "memberJoinedAt",
      "status",
      "attemptCount",
      "maxAttempts",
      "nextRetryAt",
      "payload",
      "createdAt",
      "updatedAt"
    ) VALUES (
      ${id},
      ${input.projectId},
      ${input.userId},
      CAST(${input.kind} AS "OnboardingJobKind"),
      ${input.version},
      ${input.memberJoinedAt},
      CAST('PENDING' AS "OnboardingJobStatus"),
      0,
      ${maxAttempts},
      NOW(),
      ${payloadJson}::jsonb,
      NOW(),
      NOW()
    )
    RETURNING *
  `;

  return rows[0];
}

/**
 * Atomically claims at most one due or lease-expired job using FOR UPDATE SKIP LOCKED.
 */
export async function claimDueJob(
  instanceId: string,
  allowedKinds?: OnboardingJobKind[]
): Promise<ClaimedOnboardingJob | null> {
  if (allowedKinds && allowedKinds.length === 0) {
    return null;
  }

  return prisma.$transaction(
    async (tx) => {
      const leaseSeconds = Math.ceil(LEASE_DURATION_MS / 1000);

      const rows =
        allowedKinds && allowedKinds.length > 0
          ? await tx.$queryRaw<ClaimedOnboardingJob[]>`
              WITH due AS (
                SELECT "id"
                FROM "onboarding_generation_jobs"
                WHERE "kind"::text = ANY(${allowedKinds}::text[])
                  AND (
                    (
                      "status" IN ('PENDING', 'FAILED')
                      AND "nextRetryAt" <= NOW()
                      AND "attemptCount" < "maxAttempts"
                    )
                    OR (
                      "status" = 'CLAIMED'
                      AND "leaseExpiresAt" < NOW()
                      AND "attemptCount" < "maxAttempts"
                    )
                  )
                ORDER BY "nextRetryAt" ASC, "createdAt" ASC
                LIMIT 1
                FOR UPDATE SKIP LOCKED
              )
              UPDATE "onboarding_generation_jobs" AS j
              SET
                "status" = 'CLAIMED',
                "leaseOwner" = ${instanceId},
                "leaseExpiresAt" = NOW() + (${leaseSeconds} * INTERVAL '1 second'),
                "attemptCount" = j."attemptCount" + 1,
                "updatedAt" = NOW()
              FROM due
              WHERE j."id" = due."id"
              RETURNING j.*
            `
          : await tx.$queryRaw<ClaimedOnboardingJob[]>`
              WITH due AS (
                SELECT "id"
                FROM "onboarding_generation_jobs"
                WHERE (
                  (
                    "status" IN ('PENDING', 'FAILED')
                    AND "nextRetryAt" <= NOW()
                    AND "attemptCount" < "maxAttempts"
                  )
                  OR (
                    "status" = 'CLAIMED'
                    AND "leaseExpiresAt" < NOW()
                    AND "attemptCount" < "maxAttempts"
                  )
                )
                ORDER BY "nextRetryAt" ASC, "createdAt" ASC
                LIMIT 1
                FOR UPDATE SKIP LOCKED
              )
              UPDATE "onboarding_generation_jobs" AS j
              SET
                "status" = 'CLAIMED',
                "leaseOwner" = ${instanceId},
                "leaseExpiresAt" = NOW() + (${leaseSeconds} * INTERVAL '1 second'),
                "attemptCount" = j."attemptCount" + 1,
                "updatedAt" = NOW()
              FROM due
              WHERE j."id" = due."id"
              RETURNING j.*
            `;

      return rows[0] ?? null;
    },
    { maxWait: 10000, timeout: 15000 }
  );
}

/**
 * Releases a claimed job back to FAILED with exponential backoff (15s, 60s, 5m, 15m).
 * Guarded by leaseOwner so a stale worker cannot overwrite a newer claimant.
 */
export async function releaseForRetry(
  jobId: string,
  leaseOwner: string,
  attemptCount: number,
  err: unknown
): Promise<{ updated: boolean; nextRetryAt: Date }> {
  const backoffMs = computeBackoffMs(attemptCount);
  const backoffSeconds = Math.ceil(backoffMs / 1000);
  const lastError = redactAndTruncateError(err);

  const rows = await prisma.$queryRaw<Array<{ nextRetryAt: Date }>>`
    UPDATE "onboarding_generation_jobs"
    SET
      "status" = 'FAILED',
      "nextRetryAt" = NOW() + (${backoffSeconds} * INTERVAL '1 second'),
      "leaseOwner" = NULL,
      "leaseExpiresAt" = NULL,
      "lastError" = ${lastError},
      "updatedAt" = NOW()
    WHERE "id" = ${jobId}
      AND "status" = 'CLAIMED'
      AND "leaseOwner" = ${leaseOwner}
    RETURNING "nextRetryAt"
  `;

  return {
    updated: rows.length > 0,
    nextRetryAt: rows[0]?.nextRetryAt ?? new Date(Date.now() + backoffMs),
  };
}

/**
 * Marks a claimed job as terminally FAILED and marks the matching artifact FAILED
 * inside a lockProjectRow-serialized transaction (if still active and same version).
 */
export async function markFailedTerminal(
  job: Pick<ClaimedOnboardingJob, 'id' | 'projectId' | 'userId' | 'kind' | 'version' | 'leaseOwner'>,
  err: unknown
): Promise<{ updated: boolean }> {
  const lastError = redactAndTruncateError(err);

  return prisma.$transaction(
    async (tx) => {
      await lockProjectRow(tx, job.projectId);

      const res = await tx.onboardingGenerationJob.updateMany({
        where: {
          id: job.id,
          status: OnboardingJobStatus.CLAIMED,
          leaseOwner: job.leaseOwner,
        },
        data: {
          status: OnboardingJobStatus.FAILED,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError,
        },
      });

      if (res.count === 0) {
        return { updated: false };
      }

      if (job.kind === OnboardingJobKind.DAY0_BRIEF) {
        await tx.onboardingBrief.updateMany({
          where: {
            projectId: job.projectId,
            userId: job.userId,
            version: job.version,
            status: { not: OnboardingArtifactStatus.ARCHIVED },
          },
          data: {
            status: OnboardingArtifactStatus.FAILED,
            error: lastError,
          },
        });
      }

      return { updated: true };
    },
    { maxWait: 10000, timeout: 15000 }
  );
}

/**
 * Cancels all PENDING or CLAIMED jobs for (projectId, userId) inside caller's transaction.
 */
export async function cancelJobsFor(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string,
  kind?: OnboardingJobKind
): Promise<number> {
  const res = await tx.onboardingGenerationJob.updateMany({
    where: {
      projectId,
      userId,
      ...(kind ? { kind } : {}),
      status: {
        in: [OnboardingJobStatus.PENDING, OnboardingJobStatus.CLAIMED],
      },
    },
    data: {
      status: OnboardingJobStatus.CANCELLED,
      leaseOwner: null,
      leaseExpiresAt: null,
    },
  });

  return res.count;
}

/**
 * Sweeps CLAIMED jobs whose lease expired AND that have already exhausted maxAttempts,
 * marking them terminally FAILED and marking matching non-archived DAY0_BRIEF rows FAILED
 * inside lockProjectRow-serialized transactions.
 */
export async function sweepExpiredExhaustedJobs(
  allowedKinds?: OnboardingJobKind[]
): Promise<number> {
  if (allowedKinds && allowedKinds.length === 0) {
    return 0;
  }

  const exhausted =
    allowedKinds && allowedKinds.length > 0
      ? await prisma.$queryRaw<
          Array<{
            id: string;
            projectId: string;
            userId: string;
            kind: OnboardingJobKind;
            version: number;
          }>
        >`
          SELECT "id", "projectId", "userId", "kind", "version"
          FROM "onboarding_generation_jobs"
          WHERE "status" = 'CLAIMED'
            AND "leaseExpiresAt" < NOW()
            AND "attemptCount" >= "maxAttempts"
            AND "kind"::text = ANY(${allowedKinds}::text[])
          LIMIT 25
        `
      : await prisma.$queryRaw<
          Array<{
            id: string;
            projectId: string;
            userId: string;
            kind: OnboardingJobKind;
            version: number;
          }>
        >`
          SELECT "id", "projectId", "userId", "kind", "version"
          FROM "onboarding_generation_jobs"
          WHERE "status" = 'CLAIMED'
            AND "leaseExpiresAt" < NOW()
            AND "attemptCount" >= "maxAttempts"
          LIMIT 25
        `;

  let swept = 0;
  const terminalMessage = 'Lease expired after maximum attempts';

  for (const job of exhausted) {
    const didSweep = await prisma.$transaction(
      async (tx) => {
        await lockProjectRow(tx, job.projectId);

        const updated = await tx.$executeRaw`
          UPDATE "onboarding_generation_jobs"
          SET
            "status" = 'FAILED',
            "leaseOwner" = NULL,
            "leaseExpiresAt" = NULL,
            "lastError" = ${terminalMessage},
            "updatedAt" = NOW()
          WHERE "id" = ${job.id}
            AND "status" = 'CLAIMED'
            AND "leaseExpiresAt" < NOW()
            AND "attemptCount" >= "maxAttempts"
        `;

        if (updated === 0) {
          return false;
        }

        if (job.kind === OnboardingJobKind.DAY0_BRIEF) {
          await tx.onboardingBrief.updateMany({
            where: {
              projectId: job.projectId,
              userId: job.userId,
              version: job.version,
              status: { not: OnboardingArtifactStatus.ARCHIVED },
            },
            data: {
              status: OnboardingArtifactStatus.FAILED,
              error: terminalMessage,
            },
          });
        }

        return true;
      },
      { maxWait: 10000, timeout: 15000 }
    );

    if (didSweep) swept += 1;
  }

  return swept;
}
