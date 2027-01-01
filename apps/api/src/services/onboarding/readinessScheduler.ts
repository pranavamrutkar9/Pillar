import {
  OnboardingArtifactStatus,
  OnboardingJobKind,
  Prisma,
} from '@prisma/client';
import { prisma } from '../../db/client.js';
import { lockProjectRow } from '../../lib/dbLocks.js';
import { enqueueJob } from './dispatch/generationQueue.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DUE_BATCH_LIMIT = 20;

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

export async function resolveLead(
  tx: Prisma.TransactionClient,
  projectId: string,
  member: { userId: string; leadId: string | null }
): Promise<string | null> {
  const leadId = member.leadId ?? null;
  const rows = await tx.$queryRaw<Array<{ resolvedLeadId: string | null }>>`
    SELECT
      CASE
        WHEN ${leadId}::text IS NOT NULL
          AND ${leadId}::text <> ${member.userId}
          AND (
            EXISTS (
              SELECT 1 FROM "project_members" pm
              WHERE pm."projectId" = ${projectId} AND pm."userId" = ${leadId}::text
            )
            OR EXISTS (
              SELECT 1 FROM "workspace_members" wm
              WHERE wm."workspaceId" = p."workspaceId"
                AND wm."userId" = ${leadId}::text
                AND wm."role" = 'ADMIN'
            )
          )
        THEN ${leadId}::text
        WHEN p."createdBy" IS NOT NULL
          AND p."createdBy" <> ${member.userId}
          AND (
            EXISTS (
              SELECT 1 FROM "project_members" pm
              WHERE pm."projectId" = ${projectId} AND pm."userId" = p."createdBy"
            )
            OR EXISTS (
              SELECT 1 FROM "workspace_members" wm
              WHERE wm."workspaceId" = p."workspaceId"
                AND wm."userId" = p."createdBy"
                AND wm."role" = 'ADMIN'
            )
          )
        THEN p."createdBy"
        ELSE NULL
      END AS "resolvedLeadId"
    FROM "projects" p
    WHERE p."id" = ${projectId}
    LIMIT 1
  `;

  return rows[0]?.resolvedLeadId ?? null;
}

export interface DueReadinessCheckResult {
  found: number;
  enqueued: number;
  skipped: number;
}

/**
 * Finds members eligible for automatic Day 7 summary generation (DB clock NOW()):
 * - onboardingEnabled = true
 * - Enrolled through the new flow: a non-ARCHIVED OnboardingBrief exists with
 *   memberJoinedAt = pm.joinedAt
 * - joinedAt + 7 days <= NOW() AND joinedAt > NOW() - 30 days (no stale backlog flood)
 * - No non-ARCHIVED OnboardingReadinessReport for that memberJoinedAt
 *
 * Atomically creates/bumps their PENDING report + DAY7_READINESS job under
 * lockProjectRow so concurrent ticks/instances stay idempotent.
 */
export async function runDueReadinessCheck(options?: {
  projectId?: string;
}): Promise<DueReadinessCheckResult> {
  const filterProjectId = options?.projectId;
  const dueMembers = filterProjectId
    ? await prisma.$queryRaw<
        Array<{ projectId: string; userId: string; joinedAt: Date }>
      >`
        SELECT pm."projectId", pm."userId", pm."joinedAt"
        FROM "project_members" pm
        WHERE pm."projectId" = ${filterProjectId}
          AND pm."onboardingEnabled" = true
          AND pm."joinedAt" + INTERVAL '7 days' <= NOW()
          AND pm."joinedAt" > NOW() - INTERVAL '30 days'
          AND EXISTS (
            SELECT 1
            FROM "onboarding_briefs" ob
            WHERE ob."projectId" = pm."projectId"
              AND ob."userId" = pm."userId"
              AND ob."memberJoinedAt" = pm."joinedAt"
              AND ob."status" <> 'ARCHIVED'
          )
          AND NOT EXISTS (
            SELECT 1
            FROM "onboarding_readiness_reports" rr
            WHERE rr."projectId" = pm."projectId"
              AND rr."userId" = pm."userId"
              AND rr."memberJoinedAt" = pm."joinedAt"
              AND rr."status" <> 'ARCHIVED'
          )
        ORDER BY pm."joinedAt" ASC
        LIMIT ${DUE_BATCH_LIMIT}
      `
    : await prisma.$queryRaw<
        Array<{ projectId: string; userId: string; joinedAt: Date }>
      >`
        SELECT pm."projectId", pm."userId", pm."joinedAt"
        FROM "project_members" pm
        WHERE pm."onboardingEnabled" = true
          AND pm."joinedAt" + INTERVAL '7 days' <= NOW()
          AND pm."joinedAt" > NOW() - INTERVAL '30 days'
          AND EXISTS (
            SELECT 1
            FROM "onboarding_briefs" ob
            WHERE ob."projectId" = pm."projectId"
              AND ob."userId" = pm."userId"
              AND ob."memberJoinedAt" = pm."joinedAt"
              AND ob."status" <> 'ARCHIVED'
          )
          AND NOT EXISTS (
            SELECT 1
            FROM "onboarding_readiness_reports" rr
            WHERE rr."projectId" = pm."projectId"
              AND rr."userId" = pm."userId"
              AND rr."memberJoinedAt" = pm."joinedAt"
              AND rr."status" <> 'ARCHIVED'
          )
        ORDER BY pm."joinedAt" ASC
        LIMIT ${DUE_BATCH_LIMIT}
      `;

  let enqueued = 0;
  let skipped = 0;

  for (const candidate of dueMembers) {
    try {
      const created = await prisma.$transaction(
        async (tx) => {
          await lockProjectRow(tx, candidate.projectId);

          const [member, brief, existing] = await Promise.all([
            tx.projectMember.findUnique({
              where: {
                projectId_userId: {
                  projectId: candidate.projectId,
                  userId: candidate.userId,
                },
              },
              select: {
                userId: true,
                leadId: true,
                joinedAt: true,
                onboardingEnabled: true,
              },
            }),
            tx.onboardingBrief.findUnique({
              where: {
                projectId_userId: {
                  projectId: candidate.projectId,
                  userId: candidate.userId,
                },
              },
              select: {
                memberJoinedAt: true,
                status: true,
              },
            }),
            tx.onboardingReadinessReport.findUnique({
              where: {
                projectId_userId: {
                  projectId: candidate.projectId,
                  userId: candidate.userId,
                },
              },
              select: {
                id: true,
                version: true,
                memberJoinedAt: true,
                status: true,
              },
            }),
          ]);

          if (
            !member ||
            !member.onboardingEnabled ||
            member.joinedAt.getTime() !== new Date(candidate.joinedAt).getTime()
          ) {
            return false;
          }

          if (
            !brief ||
            brief.status === OnboardingArtifactStatus.ARCHIVED ||
            brief.memberJoinedAt.getTime() !== member.joinedAt.getTime()
          ) {
            return false;
          }

          if (
            existing &&
            existing.memberJoinedAt.getTime() === member.joinedAt.getTime() &&
            existing.status !== OnboardingArtifactStatus.ARCHIVED
          ) {
            return false;
          }

          const resolvedLeadId = await resolveLead(tx, candidate.projectId, member);
          const windowStart = member.joinedAt;
          const windowEnd = new Date(member.joinedAt.getTime() + SEVEN_DAYS_MS);

          const report = existing
            ? await tx.onboardingReadinessReport.update({
                where: { id: existing.id },
                data: {
                  resolvedLeadId,
                  memberJoinedAt: member.joinedAt,
                  windowStart,
                  windowEnd,
                  status: OnboardingArtifactStatus.PENDING,
                  version: existing.version + 1,
                  activityLevel: null,
                  coverageScore: null,
                  joinerContent: Prisma.JsonNull,
                  leadContent: Prisma.JsonNull,
                  metricsSnapshot: Prisma.JsonNull,
                  error: null,
                  generationModel: null,
                  usedFallback: false,
                  archivedAt: null,
                  generatedAt: null,
                },
                select: { version: true },
              })
            : await tx.onboardingReadinessReport.create({
                data: {
                  projectId: candidate.projectId,
                  userId: candidate.userId,
                  resolvedLeadId,
                  memberJoinedAt: member.joinedAt,
                  windowStart,
                  windowEnd,
                  status: OnboardingArtifactStatus.PENDING,
                  version: 1,
                },
                select: { version: true },
              });

          await enqueueJob(tx, {
            projectId: candidate.projectId,
            userId: candidate.userId,
            kind: OnboardingJobKind.DAY7_READINESS,
            version: report.version,
            memberJoinedAt: member.joinedAt,
            payload: { isManualPreview: false },
          });

          return true;
        },
        { maxWait: 10000, timeout: 30000 }
      );

      if (created) enqueued += 1;
      else skipped += 1;
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        skipped += 1;
        continue;
      }
      console.error(
        `[ReadinessScheduler] Failed scheduling projectId=${candidate.projectId} userId=${candidate.userId}:`,
        err
      );
      skipped += 1;
    }
  }

  return { found: dueMembers.length, enqueued, skipped };
}
