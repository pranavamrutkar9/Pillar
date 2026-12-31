import { AdrStatus, OnboardingEntityType, Priority, RfcStatus } from '@prisma/client';
import { prisma } from '../../../db/client.js';
import {
  analyzeOnboardingActivity,
  PRACTICED_EVENT_TYPES,
  type ActivityAnalysisResult,
} from '../evidence/activityAnalyzer.js';
import {
  evaluateOnboardingReadiness,
  type ReadinessEvaluationResult,
} from '../evidence/readinessRules.js';
import {
  buildAdrHref,
  buildIssueHref,
  buildRfcHref,
} from '../hydration/aiOutputHydrator.js';
import {
  rankOwnershipIssue,
  type RankedOwnershipIssue,
} from '../ranking/ownershipIssueRanking.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_GAPS_PER_TYPE = 5;
const MAX_HIGHLIGHTS_PER_TYPE = 10;

export interface ReadinessGapItem {
  id: string;
  type: 'MODULE' | 'ADR' | 'RFC';
  title: string;
  href: string;
}

export interface ReadinessHighlightItem {
  entityId: string;
  entityType: OnboardingEntityType;
  title: string;
  href: string;
  viewDate: string;
}

export interface ReadinessContext {
  project: {
    id: string;
    workspaceId: string;
    name: string;
    aiAssistEnabled: boolean;
  };
  member: {
    userId: string;
    joinedAt: Date;
    assignedModuleId: string | null;
    leadId: string | null;
  };
  windowStart: Date;
  windowEnd: Date;
  elapsedDays: number;
  isManualPreview: boolean;
  analysis: ActivityAnalysisResult;
  evaluation: ReadinessEvaluationResult;
  gaps: {
    modules: ReadinessGapItem[];
    adrs: ReadinessGapItem[];
    rfcs: ReadinessGapItem[];
  };
  exploredHighlights: {
    modules: ReadinessHighlightItem[];
    adrs: ReadinessHighlightItem[];
    rfcs: ReadinessHighlightItem[];
    issues: ReadinessHighlightItem[];
  };
  suggestedOwnershipIssue: (RankedOwnershipIssue & { href: string }) | null;
}

function buildModuleHref(projectId: string, moduleId: string): string {
  return `/projects/${encodeURIComponent(projectId)}/modules/${encodeURIComponent(moduleId)}`;
}

/**
 * Read-only, project-scoped builder for Day 7 onboarding activity summaries.
 * Strictly separates opened-item highlights (joiner only) from aggregate gaps and counts.
 */
export async function buildReadinessContext(
  projectId: string,
  userId: string,
  options: { now?: Date; isManualPreview?: boolean } = {}
): Promise<ReadinessContext> {
  const now = options.now ?? new Date();
  const isManualPreview = options.isManualPreview ?? false;

  const [project, member, brief] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        aiAssistEnabled: true,
      },
    }),
    prisma.projectMember.findUnique({
      where: {
        projectId_userId: { projectId, userId },
      },
      select: {
        userId: true,
        joinedAt: true,
        assignedModuleId: true,
        leadId: true,
      },
    }),
    prisma.onboardingBrief.findUnique({
      where: {
        projectId_userId: { projectId, userId },
      },
      select: {
        content: true,
      },
    }),
  ]);

  if (!project) {
    throw Object.assign(new Error('Project not found'), { name: 'NotFoundError' });
  }
  if (!member) {
    throw Object.assign(new Error('Project member not found'), { name: 'NotFoundError' });
  }

  const windowStart = member.joinedAt;
  const fullWindowEnd = new Date(member.joinedAt.getTime() + SEVEN_DAYS_MS);
  const windowEnd = now.getTime() < fullWindowEnd.getTime() ? now : fullWindowEnd;
  const elapsedDays = Math.max(
    0,
    (now.getTime() - member.joinedAt.getTime()) / (24 * 60 * 60 * 1000)
  );

  const [
    explorationEvents,
    practiceEvents,
    contributions,
    modules,
    acceptedAdrs,
    activeRfcs,
    openIssues,
  ] = await Promise.all([
    prisma.onboardingExplorationEvent.findMany({
      where: {
        projectId,
        userId,
        lastAt: { gte: windowStart, lte: windowEnd },
      },
      select: {
        entityType: true,
        entityId: true,
        viewDate: true,
        lastAt: true,
      },
      orderBy: { lastAt: 'desc' },
    }),
    prisma.event.findMany({
      where: {
        projectId,
        actorId: userId,
        eventType: { in: [...PRACTICED_EVENT_TYPES] },
        createdAt: { gte: windowStart, lte: windowEnd },
      },
      select: {
        eventType: true,
        actorId: true,
        projectId: true,
        createdAt: true,
        payload: true,
      },
    }),
    prisma.contribution.findMany({
      where: {
        projectId,
        userId,
        occurredAt: { gte: windowStart, lte: windowEnd },
      },
      select: {
        userId: true,
        projectId: true,
        type: true,
        sourceId: true,
        occurredAt: true,
      },
    }),
    prisma.module.findMany({
      where: { projectId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.adr.findMany({
      where: {
        projectId,
        status: AdrStatus.ACCEPTED,
        supersededById: null,
      },
      select: { id: true, title: true },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.rfc.findMany({
      where: {
        projectId,
        status: { in: [RfcStatus.DRAFT, RfcStatus.IN_REVIEW] },
      },
      select: { id: true, title: true },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.issue.findMany({
      where: {
        projectId,
        status: { isDone: false },
      },
      select: {
        id: true,
        sequenceId: true,
        title: true,
        priority: true,
        estimate: true,
        assigneeId: true,
        moduleId: true,
        status: { select: { isDone: true } },
        module: { select: { name: true } },
        relations: {
          where: { relationType: 'BLOCKED_BY' },
          select: {
            relatedIssue: {
              select: { status: { select: { isDone: true } } },
            },
          },
        },
      },
      orderBy: { sequenceId: 'asc' },
    }),
  ]);

  const issueModuleById: Record<string, string | null> = {};
  for (const iss of openIssues) {
    issueModuleById[iss.id] = iss.moduleId;
  }

  const analysis = analyzeOnboardingActivity({
    userId,
    projectId,
    windowStart,
    windowEnd,
    explorationEvents,
    practiceEvents,
    contributions,
    baseline: {
      moduleIds: modules.map((m) => m.id),
      acceptedAdrIds: acceptedAdrs.map((a) => a.id),
      activeRfcIds: activeRfcs.map((r) => r.id),
      openIssueIds: openIssues.map((i) => i.id),
      issueModuleById,
    },
  });

  const evaluation = evaluateOnboardingReadiness({
    analysis,
    isManualPreview,
    elapsedDays,
  });

  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const adrById = new Map(acceptedAdrs.map((a) => [a.id, a]));
  const rfcById = new Map(activeRfcs.map((r) => [r.id, r]));
  const issueById = new Map(openIssues.map((i) => [i.id, i]));

  // Gaps (server-built hrefs, capped at 5 per type)
  const gaps = {
    modules: analysis.dimensions.modules.gapIds
      .slice(0, MAX_GAPS_PER_TYPE)
      .map((id) => ({
        id,
        type: 'MODULE' as const,
        title: moduleById.get(id)?.name ?? 'Module',
        href: buildModuleHref(projectId, id),
      })),
    adrs: analysis.dimensions.adrs.gapIds
      .slice(0, MAX_GAPS_PER_TYPE)
      .map((id) => ({
        id,
        type: 'ADR' as const,
        title: adrById.get(id)?.title ?? 'ADR',
        href: buildAdrHref(projectId, id),
      })),
    rfcs: analysis.dimensions.rfcs.gapIds
      .slice(0, MAX_GAPS_PER_TYPE)
      .map((id) => ({
        id,
        type: 'RFC' as const,
        title: rfcById.get(id)?.title ?? 'RFC',
        href: buildRfcHref(projectId, id),
      })),
  };

  // Joiner-only opened highlights (titles resolved from DB, cap 10 per type)
  const exploredHighlights: ReadinessContext['exploredHighlights'] = {
    modules: [],
    adrs: [],
    rfcs: [],
    issues: [],
  };

  for (const item of analysis.viewedItems) {
    if (
      item.entityType === OnboardingEntityType.MODULE &&
      exploredHighlights.modules.length < MAX_HIGHLIGHTS_PER_TYPE
    ) {
      const mod = moduleById.get(item.entityId);
      if (mod) {
        exploredHighlights.modules.push({
          entityId: mod.id,
          entityType: OnboardingEntityType.MODULE,
          title: mod.name,
          href: buildModuleHref(projectId, mod.id),
          viewDate: item.viewDate,
        });
      }
    } else if (
      item.entityType === OnboardingEntityType.ADR &&
      exploredHighlights.adrs.length < MAX_HIGHLIGHTS_PER_TYPE
    ) {
      const adr = adrById.get(item.entityId);
      if (adr) {
        exploredHighlights.adrs.push({
          entityId: adr.id,
          entityType: OnboardingEntityType.ADR,
          title: adr.title,
          href: buildAdrHref(projectId, adr.id),
          viewDate: item.viewDate,
        });
      }
    } else if (
      item.entityType === OnboardingEntityType.RFC &&
      exploredHighlights.rfcs.length < MAX_HIGHLIGHTS_PER_TYPE
    ) {
      const rfc = rfcById.get(item.entityId);
      if (rfc) {
        exploredHighlights.rfcs.push({
          entityId: rfc.id,
          entityType: OnboardingEntityType.RFC,
          title: rfc.title,
          href: buildRfcHref(projectId, rfc.id),
          viewDate: item.viewDate,
        });
      }
    } else if (
      item.entityType === OnboardingEntityType.ISSUE &&
      exploredHighlights.issues.length < MAX_HIGHLIGHTS_PER_TYPE
    ) {
      const iss = issueById.get(item.entityId);
      if (iss) {
        exploredHighlights.issues.push({
          entityId: iss.id,
          entityType: OnboardingEntityType.ISSUE,
          title: `#${iss.sequenceId} ${iss.title}`,
          href: buildIssueHref(projectId, iss.sequenceId),
          viewDate: item.viewDate,
        });
      }
    }
  }

  // Exclude starter issues from Day 0 brief when suggesting first ownership issue
  const starterIssueIds = new Set<string>();
  if (
    brief?.content &&
    typeof brief.content === 'object' &&
    Array.isArray((brief.content as { starterIssues?: unknown }).starterIssues)
  ) {
    for (const s of (brief.content as { starterIssues: Array<{ issueId?: unknown }> }).starterIssues) {
      if (typeof s?.issueId === 'string') starterIssueIds.add(s.issueId);
    }
  }

  const ownershipCandidate = rankOwnershipIssue(
    openIssues.map((iss) => ({
      id: iss.id,
      sequenceId: iss.sequenceId,
      title: iss.title,
      priority: iss.priority as Priority,
      estimate: iss.estimate,
      moduleId: iss.moduleId,
      moduleName: iss.module?.name ?? null,
      isDone: iss.status.isDone,
      assigneeId: iss.assigneeId,
      openBlockedByCount: iss.relations.filter((r) => !r.relatedIssue.status.isDone).length,
    })),
    member.assignedModuleId,
    starterIssueIds
  );

  const suggestedOwnershipIssue = ownershipCandidate
    ? {
        ...ownershipCandidate,
        href: buildIssueHref(projectId, ownershipCandidate.sequenceId),
      }
    : null;

  return {
    project,
    member,
    windowStart,
    windowEnd,
    elapsedDays,
    isManualPreview,
    analysis,
    evaluation,
    gaps,
    exploredHighlights,
    suggestedOwnershipIssue,
  };
}
