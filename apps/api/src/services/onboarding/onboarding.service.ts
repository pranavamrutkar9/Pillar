import {
  OnboardingArtifactStatus,
  OnboardingEntityType,
  OnboardingJobKind,
  ProjectRole,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../../db/client.js';
import { lockIssueRow, lockProjectRow } from '../../lib/dbLocks.js';
import { issueService } from '../issue.service.js';
import {
  cancelJobsFor,
  enqueueJob,
  redactAndTruncateError,
} from './dispatch/generationQueue.js';
import {
  buildIssueContext,
  type EvidenceItem,
  type WhoToAskItem,
  type WhyItExistsItem,
} from './builders/issueContext.builder.js';
import {
  buildDeterministicGotchasFallback,
  generateIssueGotchas,
  GOTCHAS_DAILY_LLM_CAP,
  type GenerateGotchasDeps,
  type GotchasCacheContent,
  type HydratedGotchaItem,
} from './generateIssueGotchas.js';
import { resolveLead } from './readinessScheduler.js';
import { startOfUtcDay } from './generateDay0Brief.js';

export const BRIEF_GENERATE_COOLDOWN_SECONDS = 60;
export const GOTCHAS_COOLDOWN_SECONDS = 60;
export const READINESS_GENERATE_COOLDOWN_SECONDS = 300;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface ReadinessJoinerDto {
  status: OnboardingArtifactStatus | 'NOT_STARTED';
  dayNumber: number;
  dueAt: string;
  version: number | null;
  usedFallback: boolean;
  generatedAt: string | null;
  error: string | null;
  joinerContent: unknown | null;
}

export interface ReadinessLeadDto {
  status: OnboardingArtifactStatus | 'NOT_STARTED';
  dayNumber: number;
  dueAt: string;
  version: number | null;
  usedFallback: boolean;
  generatedAt: string | null;
  error: string | null;
  resolvedLeadId: string | null;
  leadContent: unknown | null;
}

export interface OnboardingTeamRowDto {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  joinedAt: string;
  dayNumber: number;
  status: OnboardingArtifactStatus | 'NOT_STARTED';
  activityLevel: string | null;
  coverageScore: number | null;
}

export type IssueGotchasState = 'NONE' | 'AVAILABLE' | 'STALE' | 'CAPPED' | 'DISABLED';

export interface IssueContextDto {
  issueId: string;
  projectId: string;
  sequenceId: number;
  aiAssistEnabled: boolean;
  whyItExists: WhyItExistsItem[];
  whoToAsk: WhoToAskItem[];
  evidenceHash: string;
  gotchas: {
    state: IssueGotchasState;
    items?: HydratedGotchaItem[];
    evidencePreview: EvidenceItem[];
    generatedAt?: string;
    usedFallback?: boolean;
  };
}

export type GenerateGotchasRouteResult =
  | {
      ok: true;
      state: IssueGotchasState;
      items: HydratedGotchaItem[];
      evidencePreview: EvidenceItem[];
      generatedAt: string;
      usedFallback: boolean;
      evidenceHash: string;
    }
  | { ok: false; status: 429; retryAfterSeconds: number; message: string };

const inFlightGotchaGenerations = new Map<
  string,
  Promise<GenerateGotchasRouteResult>
>();

export interface BriefDto {
  status: OnboardingArtifactStatus;
  version: number;
  usedFallback: boolean;
  generatedAt: string | null;
  dismissedAt: string | null;
  error: string | null;
  content: unknown | null;
  assignedModuleId: string | null;
}

export type GenerateBriefResult =
  | { ok: true; brief: BriefDto }
  | { ok: false; status: 429; retryAfterSeconds: number; message: string };

export type ClaimIssueResult =
  | {
      ok: true;
      claimed: boolean;
      alreadyAssignedToYou: boolean;
      issue: {
        id: string;
        projectId: string;
        assigneeId: string | null;
      };
    }
  | {
      ok: false;
      code: 'ISSUE_UNAVAILABLE';
      reason: 'ALREADY_ASSIGNED' | 'BLOCKED' | 'DONE';
      message: string;
    };

function createHttpError(name: string, message: string): Error {
  return Object.assign(new Error(message), { name });
}

function toBriefDto(brief: {
  status: OnboardingArtifactStatus;
  version: number;
  usedFallback: boolean;
  generatedAt: Date | null;
  dismissedAt: Date | null;
  error: string | null;
  content: unknown;
  assignedModuleId: string | null;
}): BriefDto {
  return {
    status: brief.status,
    version: brief.version,
    usedFallback: brief.usedFallback,
    generatedAt: brief.generatedAt ? brief.generatedAt.toISOString() : null,
    dismissedAt: brief.dismissedAt ? brief.dismissedAt.toISOString() : null,
    error: brief.error ? redactAndTruncateError(brief.error) : null,
    content: brief.status === OnboardingArtifactStatus.READY ? brief.content : null,
    assignedModuleId: brief.assignedModuleId,
  };
}

/**
 * Matches requireProjectAdmin semantics: effective admin if
 * ProjectMember.role === ADMIN OR WorkspaceMember.role === ADMIN.
 */
async function isEffectiveProjectAdmin(
  projectId: string,
  userId: string
): Promise<boolean> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      members: {
        where: { userId },
        select: { role: true },
      },
      workspace: {
        select: {
          members: {
            where: { userId },
            select: { role: true },
          },
        },
      },
    },
  });

  if (!project) {
    throw createHttpError('NotFoundError', 'Project not found');
  }

  return (
    project.members[0]?.role === ProjectRole.ADMIN ||
    project.workspace.members[0]?.role === WorkspaceRole.ADMIN
  );
}

export const onboardingService = {
  async getBrief(
    projectId: string,
    requesterId: string,
    requestedUserId?: string
  ): Promise<{ brief: BriefDto | null }> {
    const targetUserId = requestedUserId || requesterId;

    if (targetUserId !== requesterId) {
      const [isAdmin, targetMember] = await Promise.all([
        isEffectiveProjectAdmin(projectId, requesterId),
        prisma.projectMember.findUnique({
          where: {
            projectId_userId: { projectId, userId: targetUserId },
          },
          select: { leadId: true },
        }),
      ]);

      const isExplicitLead = Boolean(
        targetMember && targetMember.leadId === requesterId
      );

      if (!isAdmin && !isExplicitLead) {
        throw createHttpError(
          'ForbiddenError',
          'You do not have permission to view this member brief'
        );
      }
    }

    const brief = await prisma.onboardingBrief.findUnique({
      where: {
        projectId_userId: { projectId, userId: targetUserId },
      },
      select: {
        status: true,
        version: true,
        usedFallback: true,
        generatedAt: true,
        dismissedAt: true,
        error: true,
        content: true,
        assignedModuleId: true,
      },
    });

    if (!brief || brief.status === OnboardingArtifactStatus.ARCHIVED) {
      return { brief: null };
    }

    return { brief: toBriefDto(brief) };
  },

  async generateBrief(
    projectId: string,
    requesterId: string,
    requestedUserId?: string
  ): Promise<GenerateBriefResult> {
    const targetUserId = requestedUserId || requesterId;

    if (targetUserId !== requesterId) {
      const isAdmin = await isEffectiveProjectAdmin(projectId, requesterId);
      if (!isAdmin) {
        throw createHttpError(
          'ForbiddenError',
          'Only project admins can regenerate another member brief'
        );
      }
    }

    return prisma.$transaction(
      async (tx) => {
        await lockProjectRow(tx, projectId);

        const member = await tx.projectMember.findUnique({
          where: {
            projectId_userId: { projectId, userId: targetUserId },
          },
          select: {
            joinedAt: true,
            assignedModuleId: true,
            onboardingEnabled: true,
          },
        });

        if (!member || !member.onboardingEnabled) {
          throw createHttpError(
            'ConflictError',
            'Member must belong to this project with onboarding enabled'
          );
        }

        // Enforce 60s cooldown using PostgreSQL clock (immune to app/DB clock skew)
        const latestJobRows = await tx.$queryRaw<
          Array<{ id: string; ageSeconds: number }>
        >`
          SELECT
            "id",
            EXTRACT(EPOCH FROM (NOW() - "createdAt"))::double precision AS "ageSeconds"
          FROM "onboarding_generation_jobs"
          WHERE "projectId" = ${projectId}
            AND "userId" = ${targetUserId}
            AND "kind" = 'DAY0_BRIEF'
          ORDER BY "createdAt" DESC
          LIMIT 1
        `;

        if (latestJobRows.length > 0) {
          const ageSeconds = Number(latestJobRows[0].ageSeconds);
          if (ageSeconds < BRIEF_GENERATE_COOLDOWN_SECONDS) {
            const retryAfterSeconds = Math.max(
              1,
              Math.ceil(BRIEF_GENERATE_COOLDOWN_SECONDS - ageSeconds)
            );
            return {
              ok: false as const,
              status: 429 as const,
              retryAfterSeconds,
              message: `Please wait ${retryAfterSeconds}s before regenerating this brief.`,
            };
          }
        }

        await cancelJobsFor(tx, projectId, targetUserId, OnboardingJobKind.DAY0_BRIEF);

        const existingBrief = await tx.onboardingBrief.findUnique({
          where: {
            projectId_userId: { projectId, userId: targetUserId },
          },
          select: {
            id: true,
            version: true,
          },
        });

        // DO NOT null existing content on regenerate so UI can keep showing it while PENDING
        const brief = existingBrief
          ? await tx.onboardingBrief.update({
              where: { id: existingBrief.id },
              data: {
                assignedModuleId: member.assignedModuleId,
                memberJoinedAt: member.joinedAt,
                status: OnboardingArtifactStatus.PENDING,
                error: null,
                version: existingBrief.version + 1,
                archivedAt: null,
              },
              select: {
                status: true,
                version: true,
                usedFallback: true,
                generatedAt: true,
                dismissedAt: true,
                error: true,
                content: true,
                assignedModuleId: true,
              },
            })
          : await tx.onboardingBrief.create({
              data: {
                projectId,
                userId: targetUserId,
                assignedModuleId: member.assignedModuleId,
                memberJoinedAt: member.joinedAt,
                status: OnboardingArtifactStatus.PENDING,
                version: 1,
              },
              select: {
                status: true,
                version: true,
                usedFallback: true,
                generatedAt: true,
                dismissedAt: true,
                error: true,
                content: true,
                assignedModuleId: true,
              },
            });

        await enqueueJob(tx, {
          projectId,
          userId: targetUserId,
          kind: OnboardingJobKind.DAY0_BRIEF,
          version: brief.version,
          memberJoinedAt: member.joinedAt,
        });

        return { ok: true as const, brief: toBriefDto(brief) };
      },
      { maxWait: 10000, timeout: 30000 }
    );
  },

  async dismissBrief(projectId: string, callerId: string): Promise<{ dismissedAt: string }> {
    const existing = await prisma.onboardingBrief.findUnique({
      where: {
        projectId_userId: { projectId, userId: callerId },
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (!existing || existing.status === OnboardingArtifactStatus.ARCHIVED) {
      throw createHttpError('NotFoundError', 'Onboarding brief not found');
    }

    const updated = await prisma.onboardingBrief.update({
      where: { id: existing.id },
      data: { dismissedAt: new Date() },
      select: { dismissedAt: true },
    });

    return { dismissedAt: updated.dismissedAt!.toISOString() };
  },

  /**
   * Claims a starter issue for the caller.
   * - Locks ONLY the issue row via lockIssueRow(tx, issueId) — never the project row.
   * - Cross-project or missing issue returns 404 (never 409) to avoid leaking existence.
   * - Already assigned to caller is idempotent 200.
   * - Reuses issueService.assignIssueInTx + emitIssueUpdatedEvent.
   */
  async claimIssue(
    projectId: string,
    issueId: string,
    callerId: string
  ): Promise<ClaimIssueResult> {
    const txOutcome = await prisma.$transaction(
      async (tx) => {
        await lockIssueRow(tx, issueId);

        const issue = await tx.issue.findUnique({
          where: { id: issueId },
          select: {
            id: true,
            projectId: true,
            assigneeId: true,
            cycleId: true,
            estimate: true,
            status: { select: { isDone: true } },
            relations: {
              where: { relationType: 'BLOCKED_BY' },
              select: {
                relatedIssue: {
                  select: {
                    status: { select: { isDone: true } },
                  },
                },
              },
            },
          },
        });

        if (!issue || issue.projectId !== projectId) {
          throw createHttpError('NotFoundError', 'Issue not found');
        }

        if (issue.assigneeId === callerId) {
          return {
            ok: true as const,
            claimed: true,
            alreadyAssignedToYou: true,
            issue: {
              id: issue.id,
              projectId: issue.projectId,
              assigneeId: issue.assigneeId,
            },
            activityId: undefined as string | undefined,
            cycleId: issue.cycleId,
            estimate: issue.estimate,
          };
        }

        if (issue.status.isDone) {
          return {
            ok: false as const,
            code: 'ISSUE_UNAVAILABLE' as const,
            reason: 'DONE' as const,
            message: 'This issue is already completed.',
          };
        }

        const hasOpenBlocker = issue.relations.some(
          (rel) => !rel.relatedIssue.status.isDone
        );
        if (hasOpenBlocker) {
          return {
            ok: false as const,
            code: 'ISSUE_UNAVAILABLE' as const,
            reason: 'BLOCKED' as const,
            message: 'This issue is currently blocked by an open dependency.',
          };
        }

        if (issue.assigneeId !== null) {
          return {
            ok: false as const,
            code: 'ISSUE_UNAVAILABLE' as const,
            reason: 'ALREADY_ASSIGNED' as const,
            message: 'This issue has already been assigned to another teammate.',
          };
        }

        const assigned = await issueService.assignIssueInTx(
          tx,
          issue,
          callerId,
          callerId
        );

        return {
          ok: true as const,
          claimed: true,
          alreadyAssignedToYou: false,
          issue: {
            id: assigned.newIssue.id,
            projectId: assigned.newIssue.projectId,
            assigneeId: assigned.newIssue.assigneeId,
          },
          activityId: assigned.activityId,
          cycleId: assigned.newIssue.cycleId,
          estimate: assigned.newIssue.estimate,
        };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    if (!txOutcome.ok) {
      return txOutcome;
    }

    if (!txOutcome.alreadyAssignedToYou && txOutcome.activityId) {
      try {
        await issueService.emitIssueUpdatedEvent(projectId, issueId, callerId, {
          activityId: txOutcome.activityId,
          changes: { assigneeId: callerId },
          cycleId: txOutcome.cycleId,
          estimate: txOutcome.estimate,
        });
      } catch (err) {
        console.error('[onboardingService.claimIssue] Failed to emit issue.updated:', err);
      }
    }

    return {
      ok: true,
      claimed: txOutcome.claimed,
      alreadyAssignedToYou: txOutcome.alreadyAssignedToYou,
      issue: txOutcome.issue,
    };
  },

  async getIssueContext(
    projectId: string,
    issueId: string,
    viewerId: string,
    now: Date = new Date()
  ): Promise<IssueContextDto> {
    const context = await buildIssueContext(projectId, issueId, viewerId, now);
    const utcDayStart = startOfUtcDay(now);

    const [cache, generatedToday] = await Promise.all([
      prisma.issueContextCache.findUnique({
        where: { issueId },
        select: {
          evidenceHash: true,
          content: true,
          usedFallback: true,
          generatedAt: true,
        },
      }),
      prisma.issueContextCache.count({
        where: {
          projectId,
          usedFallback: false,
          generatedAt: { gte: utcDayStart },
        },
      }),
    ]);

    const cachedItems =
      cache &&
      cache.content &&
      typeof cache.content === 'object' &&
      Array.isArray((cache.content as unknown as GotchasCacheContent).items)
        ? (cache.content as unknown as GotchasCacheContent).items
        : undefined;

    let gotchas: IssueContextDto['gotchas'];
    if (!context.project.aiAssistEnabled) {
      gotchas = {
        state: 'DISABLED',
        evidencePreview: context.evidence,
      };
    } else if (context.evidence.length === 0) {
      gotchas = {
        state: 'NONE',
        evidencePreview: [],
      };
    } else if (cache && cachedItems && cache.evidenceHash === context.evidenceHash) {
      gotchas = {
        state: 'AVAILABLE',
        items: cachedItems,
        evidencePreview: context.evidence,
        generatedAt: cache.generatedAt.toISOString(),
        usedFallback: cache.usedFallback,
      };
    } else if (cache && cachedItems) {
      gotchas = {
        state: 'STALE',
        items: cachedItems,
        evidencePreview: context.evidence,
        generatedAt: cache.generatedAt.toISOString(),
        usedFallback: cache.usedFallback,
      };
    } else if (generatedToday >= GOTCHAS_DAILY_LLM_CAP) {
      gotchas = {
        state: 'CAPPED',
        evidencePreview: context.evidence,
      };
    } else {
      gotchas = {
        state: 'NONE',
        evidencePreview: context.evidence,
      };
    }

    return {
      issueId: context.issue.id,
      projectId: context.issue.projectId,
      sequenceId: context.issue.sequenceId,
      aiAssistEnabled: context.project.aiAssistEnabled,
      whyItExists: context.whyItExists,
      whoToAsk: context.whoToAsk,
      evidenceHash: context.evidenceHash,
      gotchas,
    };
  },

  async refreshIssueGotchas(
    projectId: string,
    issueId: string,
    viewerId: string,
    deps: GenerateGotchasDeps = {}
  ): Promise<GenerateGotchasRouteResult> {
    const flightKey = `${projectId}:${issueId}`;
    const existingFlight = inFlightGotchaGenerations.get(flightKey);
    if (existingFlight) {
      return existingFlight;
    }

    const work = (async (): Promise<GenerateGotchasRouteResult> => {
      const now = new Date();
      const context = await buildIssueContext(projectId, issueId, viewerId, now);

      if (context.evidence.length === 0) {
        throw createHttpError(
          'ConflictError',
          'No evidence available yet to summarize gotchas for this issue.'
        );
      }

      // Check 60s cooldown using PostgreSQL clock (skew-free)
      const cooldownRows = await prisma.$queryRaw<Array<{ ageSeconds: number }>>`
        SELECT EXTRACT(EPOCH FROM (NOW() - "generatedAt"))::double precision AS "ageSeconds"
        FROM "issue_context_caches"
        WHERE "issueId" = ${issueId}
        LIMIT 1
      `;

      if (cooldownRows.length > 0) {
        const ageSeconds = Number(cooldownRows[0].ageSeconds);
        if (ageSeconds < GOTCHAS_COOLDOWN_SECONDS) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil(GOTCHAS_COOLDOWN_SECONDS - ageSeconds)
          );
          return {
            ok: false,
            status: 429,
            retryAfterSeconds,
            message: `Please wait ${retryAfterSeconds}s before refreshing gotchas for this issue.`,
          };
        }
      }

      const utcDayStart = startOfUtcDay(now);
      let state: IssueGotchasState = 'AVAILABLE';
      let resultContent: GotchasCacheContent;
      let generationModel: string;
      let usedFallback: boolean;

      if (!context.project.aiAssistEnabled) {
        state = 'DISABLED';
        resultContent = buildDeterministicGotchasFallback(context.evidence);
        generationModel = 'deterministic-ai-disabled';
        usedFallback = true;
      } else {
        const generatedToday = await prisma.issueContextCache.count({
          where: {
            projectId,
            usedFallback: false,
            generatedAt: { gte: utcDayStart },
          },
        });

        if (generatedToday >= GOTCHAS_DAILY_LLM_CAP) {
          state = 'CAPPED';
          resultContent = buildDeterministicGotchasFallback(context.evidence);
          generationModel = 'deterministic-cap-fallback';
          usedFallback = true;
        } else {
          // Run LLM outside any database transaction
          const generated = await generateIssueGotchas(context, deps);
          resultContent = generated.content;
          generationModel = generated.generationModel;
          usedFallback = generated.usedFallback;
        }
      }

      // Upsert using DB clock NOW() for generatedAt so cooldown comparisons stay skew-free
      const upsertedRows = await prisma.$queryRaw<Array<{ generatedAt: Date }>>`
        INSERT INTO "issue_context_caches" (
          "id",
          "issueId",
          "projectId",
          "evidenceHash",
          "content",
          "generationModel",
          "usedFallback",
          "generatedAt",
          "createdAt",
          "updatedAt"
        ) VALUES (
          ${`icc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`},
          ${issueId},
          ${projectId},
          ${context.evidenceHash},
          ${JSON.stringify(resultContent)}::jsonb,
          ${generationModel},
          ${usedFallback},
          NOW(),
          NOW(),
          NOW()
        )
        ON CONFLICT ("issueId") DO UPDATE SET
          "projectId" = EXCLUDED."projectId",
          "evidenceHash" = EXCLUDED."evidenceHash",
          "content" = EXCLUDED."content",
          "generationModel" = EXCLUDED."generationModel",
          "usedFallback" = EXCLUDED."usedFallback",
          "generatedAt" = NOW(),
          "updatedAt" = NOW()
        RETURNING "generatedAt"
      `;

      return {
        ok: true,
        state,
        items: resultContent.items,
        evidencePreview: context.evidence,
        generatedAt: upsertedRows[0].generatedAt.toISOString(),
        usedFallback,
        evidenceHash: context.evidenceHash,
      };
    })();

    inFlightGotchaGenerations.set(flightKey, work);
    try {
      return await work;
    } finally {
      if (inFlightGotchaGenerations.get(flightKey) === work) {
        inFlightGotchaGenerations.delete(flightKey);
      }
    }
  },

  /**
   * Records a daily view beacon for a member inside their first 7 days with onboardingEnabled.
   * Silently no-ops (returns recorded: false, route responds 204) when ineligible.
   * Throws NotFoundError (404) when entityId does not belong to :projectId.
   */
  async recordTelemetry(
    projectId: string,
    userId: string,
    entityType: OnboardingEntityType,
    entityId: string
  ): Promise<{ recorded: boolean }> {
    // Check eligibility strictly against PostgreSQL clock NOW()
    const eligible = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "project_members"
      WHERE "projectId" = ${projectId}
        AND "userId" = ${userId}
        AND "onboardingEnabled" = true
        AND NOW() >= "joinedAt"
        AND NOW() <= "joinedAt" + INTERVAL '7 days'
      LIMIT 1
    `;

    if (eligible.length === 0) {
      return { recorded: false };
    }

    // Validate entity belongs to this project for its declared type (else 404, no write)
    let entityExists = false;
    switch (entityType) {
      case OnboardingEntityType.ISSUE:
        entityExists = Boolean(
          await prisma.issue.findFirst({ where: { id: entityId, projectId }, select: { id: true } })
        );
        break;
      case OnboardingEntityType.ADR:
        entityExists = Boolean(
          await prisma.adr.findFirst({ where: { id: entityId, projectId }, select: { id: true } })
        );
        break;
      case OnboardingEntityType.RFC:
        entityExists = Boolean(
          await prisma.rfc.findFirst({ where: { id: entityId, projectId }, select: { id: true } })
        );
        break;
      case OnboardingEntityType.MODULE:
        entityExists = Boolean(
          await prisma.module.findFirst({ where: { id: entityId, projectId }, select: { id: true } })
        );
        break;
    }

    if (!entityExists) {
      throw createHttpError('NotFoundError', 'Entity not found in this project');
    }

    // Upsert once per UTC day with viewCount capped at 20
    const rowId = `oee_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    await prisma.$executeRaw`
      INSERT INTO "onboarding_exploration_events" (
        "id",
        "projectId",
        "userId",
        "entityType",
        "entityId",
        "viewDate",
        "viewCount",
        "firstAt",
        "lastAt"
      ) VALUES (
        ${rowId},
        ${projectId},
        ${userId},
        CAST(${entityType} AS "OnboardingEntityType"),
        ${entityId},
        (NOW() AT TIME ZONE 'UTC')::date,
        1,
        NOW(),
        NOW()
      )
      ON CONFLICT ("projectId", "userId", "entityType", "entityId", "viewDate") DO UPDATE SET
        "viewCount" = LEAST("onboarding_exploration_events"."viewCount" + 1, 20),
        "lastAt" = NOW()
    `;

    return { recorded: true };
  },

  /**
   * Returns strictly joinerContent to the member themselves OR strictly leadContent
   * to an effective project admin / resolvedLeadId / explicit leadId.
   * NEVER returns both contents in one response.
   */
  async getReadiness(
    projectId: string,
    requesterId: string,
    requestedUserId?: string
  ): Promise<
    | { viewerRole: 'JOINER'; report: ReadinessJoinerDto }
    | { viewerRole: 'LEAD'; report: ReadinessLeadDto }
  > {
    const targetUserId = requestedUserId || requesterId;
    const isSelf = targetUserId === requesterId;

    const [member, report] = await Promise.all([
      prisma.projectMember.findUnique({
        where: {
          projectId_userId: { projectId, userId: targetUserId },
        },
        select: {
          userId: true,
          joinedAt: true,
          leadId: true,
          onboardingEnabled: true,
        },
      }),
      prisma.onboardingReadinessReport.findUnique({
        where: {
          projectId_userId: { projectId, userId: targetUserId },
        },
        select: {
          status: true,
          version: true,
          resolvedLeadId: true,
          memberJoinedAt: true,
          windowStart: true,
          windowEnd: true,
          usedFallback: true,
          generatedAt: true,
          error: true,
          joinerContent: true,
          leadContent: true,
        },
      }),
    ]);

    if (!isSelf) {
      const isAdmin = await isEffectiveProjectAdmin(projectId, requesterId);
      const isResolvedLead = Boolean(report && report.resolvedLeadId === requesterId);
      const isExplicitLead = Boolean(member && member.leadId === requesterId);

      if (!isAdmin && !isResolvedLead && !isExplicitLead) {
        throw createHttpError(
          'ForbiddenError',
          'You do not have permission to view this member summary'
        );
      }
    }

    if (!member) {
      throw createHttpError('NotFoundError', 'Project member not found');
    }

    const joinedAt = member.joinedAt;
    const dueAt = new Date(joinedAt.getTime() + SEVEN_DAYS_MS);
    const dayNumber = Math.max(
      1,
      Math.min(7, Math.floor((Date.now() - joinedAt.getTime()) / (24 * 60 * 60 * 1000)) + 1)
    );

    const activeReport =
      report &&
      report.status !== OnboardingArtifactStatus.ARCHIVED &&
      report.memberJoinedAt.getTime() === joinedAt.getTime()
        ? report
        : null;

    if (isSelf) {
      return {
        viewerRole: 'JOINER',
        report: {
          status: activeReport ? activeReport.status : 'NOT_STARTED',
          dayNumber,
          dueAt: dueAt.toISOString(),
          version: activeReport ? activeReport.version : null,
          usedFallback: activeReport ? activeReport.usedFallback : false,
          generatedAt: activeReport?.generatedAt
            ? activeReport.generatedAt.toISOString()
            : null,
          error: activeReport?.error ? redactAndTruncateError(activeReport.error) : null,
          joinerContent: activeReport ? activeReport.joinerContent : null,
        },
      };
    }

    return {
      viewerRole: 'LEAD',
      report: {
        status: activeReport ? activeReport.status : 'NOT_STARTED',
        dayNumber,
        dueAt: dueAt.toISOString(),
        version: activeReport ? activeReport.version : null,
        usedFallback: activeReport ? activeReport.usedFallback : false,
        generatedAt: activeReport?.generatedAt
          ? activeReport.generatedAt.toISOString()
          : null,
        error: activeReport?.error ? redactAndTruncateError(activeReport.error) : null,
        resolvedLeadId: activeReport?.resolvedLeadId ?? member.leadId ?? null,
        leadContent: activeReport ? activeReport.leadContent : null,
      },
    };
  },

  async generateReadiness(
    projectId: string,
    requesterId: string,
    requestedUserId?: string
  ): Promise<
    | { ok: true; status: OnboardingArtifactStatus; version: number }
    | { ok: false; status: 429; retryAfterSeconds: number; message: string }
  > {
    const targetUserId = requestedUserId || requesterId;

    if (targetUserId !== requesterId) {
      const isAdmin = await isEffectiveProjectAdmin(projectId, requesterId);
      if (!isAdmin) {
        throw createHttpError(
          'ForbiddenError',
          'Only project admins can regenerate another member summary'
        );
      }
    }

    return prisma.$transaction(
      async (tx) => {
        await lockProjectRow(tx, projectId);

        const member = await tx.projectMember.findUnique({
          where: {
            projectId_userId: { projectId, userId: targetUserId },
          },
          select: {
            userId: true,
            joinedAt: true,
            leadId: true,
            onboardingEnabled: true,
          },
        });

        if (!member || !member.onboardingEnabled) {
          throw createHttpError(
            'ConflictError',
            'Member must belong to this project with onboarding enabled'
          );
        }

        // Enforce 5-minute cooldown using PostgreSQL clock
        const latestJobRows = await tx.$queryRaw<
          Array<{ id: string; ageSeconds: number }>
        >`
          SELECT
            "id",
            EXTRACT(EPOCH FROM (NOW() - "createdAt"))::double precision AS "ageSeconds"
          FROM "onboarding_generation_jobs"
          WHERE "projectId" = ${projectId}
            AND "userId" = ${targetUserId}
            AND "kind" = 'DAY7_READINESS'
          ORDER BY "createdAt" DESC
          LIMIT 1
        `;

        if (latestJobRows.length > 0) {
          const ageSeconds = Number(latestJobRows[0].ageSeconds);
          if (ageSeconds < READINESS_GENERATE_COOLDOWN_SECONDS) {
            const retryAfterSeconds = Math.max(
              1,
              Math.ceil(READINESS_GENERATE_COOLDOWN_SECONDS - ageSeconds)
            );
            return {
              ok: false as const,
              status: 429 as const,
              retryAfterSeconds,
              message: `Please wait ${retryAfterSeconds}s before refreshing this summary.`,
            };
          }
        }

        await cancelJobsFor(tx, projectId, targetUserId, OnboardingJobKind.DAY7_READINESS);

        const existing = await tx.onboardingReadinessReport.findUnique({
          where: {
            projectId_userId: { projectId, userId: targetUserId },
          },
          select: {
            id: true,
            version: true,
            memberJoinedAt: true,
          },
        });

        const resolvedLeadId = await resolveLead(tx, projectId, member);
        const windowStart = member.joinedAt;
        const windowEnd = new Date(member.joinedAt.getTime() + SEVEN_DAYS_MS);
        const isRejoin =
          existing && existing.memberJoinedAt.getTime() !== member.joinedAt.getTime();

        // Keep existing content visible while PENDING on same-join regeneration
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
                error: null,
                archivedAt: null,
                ...(isRejoin
                  ? {
                      joinerContent: null as any,
                      leadContent: null as any,
                      metricsSnapshot: null as any,
                      activityLevel: null,
                      coverageScore: null,
                      generatedAt: null,
                    }
                  : {}),
              },
              select: { status: true, version: true },
            })
          : await tx.onboardingReadinessReport.create({
              data: {
                projectId,
                userId: targetUserId,
                resolvedLeadId,
                memberJoinedAt: member.joinedAt,
                windowStart,
                windowEnd,
                status: OnboardingArtifactStatus.PENDING,
                version: 1,
              },
              select: { status: true, version: true },
            });

        await enqueueJob(tx, {
          projectId,
          userId: targetUserId,
          kind: OnboardingJobKind.DAY7_READINESS,
          version: report.version,
          memberJoinedAt: member.joinedAt,
          payload: { isManualPreview: true },
        });

        return { ok: true as const, status: report.status, version: report.version };
      },
      { maxWait: 10000, timeout: 30000 }
    );
  },

  /**
   * Lists onboarding members without any report content or opened items.
   * Admin: all onboarding members. Lead: only their mentees. Others: 403.
   */
  async getOnboardingTeam(
    projectId: string,
    requesterId: string
  ): Promise<{ members: OnboardingTeamRowDto[] }> {
    const [isAdmin, projectMembers, reports] = await Promise.all([
      isEffectiveProjectAdmin(projectId, requesterId),
      prisma.projectMember.findMany({
        where: { projectId, onboardingEnabled: true },
        select: {
          userId: true,
          joinedAt: true,
          leadId: true,
          user: {
            select: {
              name: true,
              username: true,
              avatarUrl: true,
            },
          },
        },
        orderBy: [{ joinedAt: 'desc' }],
      }),
      prisma.onboardingReadinessReport.findMany({
        where: {
          projectId,
          status: { not: OnboardingArtifactStatus.ARCHIVED },
        },
        select: {
          userId: true,
          memberJoinedAt: true,
          resolvedLeadId: true,
          status: true,
          activityLevel: true,
          coverageScore: true,
        },
      }),
    ]);

    const reportByUser = new Map(reports.map((r) => [r.userId, r]));

    const visibleMembers = isAdmin
      ? projectMembers
      : projectMembers.filter((m) => {
          const r = reportByUser.get(m.userId);
          return m.leadId === requesterId || r?.resolvedLeadId === requesterId;
        });

    if (!isAdmin && visibleMembers.length === 0) {
      throw createHttpError(
        'ForbiddenError',
        'Only project admins or onboarding leads can view the onboarding team'
      );
    }

    const nowMs = Date.now();
    const rows: OnboardingTeamRowDto[] = visibleMembers.map((m) => {
      const r = reportByUser.get(m.userId);
      const activeReport =
        r && r.memberJoinedAt.getTime() === m.joinedAt.getTime() ? r : null;
      const dayNumber = Math.max(
        1,
        Math.min(7, Math.floor((nowMs - m.joinedAt.getTime()) / (24 * 60 * 60 * 1000)) + 1)
      );
      return {
        userId: m.userId,
        displayName: m.user.name || m.user.username || 'Team member',
        username: m.user.username,
        avatarUrl: m.user.avatarUrl,
        joinedAt: m.joinedAt.toISOString(),
        dayNumber,
        status: activeReport ? activeReport.status : 'NOT_STARTED',
        activityLevel: activeReport?.activityLevel ?? null,
        coverageScore: activeReport?.coverageScore ?? null,
      };
    });

    return { members: rows };
  },
};
