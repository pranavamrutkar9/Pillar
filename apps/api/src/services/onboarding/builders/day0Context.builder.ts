import { AdrStatus, Priority, PullRequestState } from '@prisma/client';
import { prisma } from '../../../db/client.js';
import { extractTiptapText } from '../evidence/tiptapText.js';
import { buildAdrHref, buildIssueHref, validateExternalHttpsUrl } from '../hydration/aiOutputHydrator.js';
import { rankDecisions, type RankedDecision } from '../ranking/decisionRanking.js';
import { rankContributors, type RankedContributor } from '../ranking/contributorRanking.js';
import { rankStarterIssues, type RankedStarterIssue } from '../ranking/starterIssueRanking.js';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const CURRENT_STATE_LIST_CAP = 5;

export interface Day0BriefCurrentStateIssueItem {
  issueId: string;
  sequenceId: number;
  title: string;
  priority: Priority;
  href: string;
  detail: string;
}

export interface Day0BriefFailingPrItem {
  prId: string;
  number: number;
  title: string;
  url: string | null;
}

export interface Day0BriefContent {
  schemaVersion: 1;
  projectOverview: {
    name: string;
    description: string | null;
    techStack: string[];
    showcaseSummary: string | null;
    summary: string | null;
    whyItExists: string[];
  };
  topDecisions: Array<{
    adrId: string;
    title: string;
    status: AdrStatus;
    href: string;
    relevanceReason: string;
    impactSummary: string;
  }>;
  whoToTalkTo: Array<{
    userId: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
    role: string;
    reasons: string[];
    suggestedTopic: string;
  }>;
  currentState: {
    healthSummary: string | null;
    blocked: Day0BriefCurrentStateIssueItem[];
    urgentBugs: Day0BriefCurrentStateIssueItem[];
    stale: Day0BriefCurrentStateIssueItem[];
    failingPRs: Day0BriefFailingPrItem[];
  };
  starterIssues: Array<{
    issueId: string;
    sequenceId: number;
    title: string;
    priority: Priority;
    estimate: number | null;
    moduleName: string | null;
    href: string;
    whySafe: string;
    whatYouWillLearn: string;
  }>;
}

export interface Day0Context {
  project: {
    id: string;
    workspaceId: string;
    name: string;
    description: string | null;
    techStack: string[];
    showcaseSummary: string | null;
    aiAssistEnabled: boolean;
  };
  assignedModule: {
    id: string;
    name: string;
    description: string | null;
    ownerId: string | null;
  } | null;
  topDecisions: RankedDecision[];
  whoToTalkTo: RankedContributor[];
  currentState: {
    blocked: Day0BriefCurrentStateIssueItem[];
    urgentBugs: Day0BriefCurrentStateIssueItem[];
    stale: Day0BriefCurrentStateIssueItem[];
    failingPRs: Day0BriefFailingPrItem[];
    counts: {
      blocked: number;
      urgentBugs: number;
      stale: number;
      failingPRs: number;
      openIssues: number;
    };
  };
  starterIssues: RankedStarterIssue[];
  hasSubstantiveEvidence: boolean;
}

function isBugLike(labels: Array<{ label: { name: string } }>): boolean {
  return labels.some(({ label }) => {
    const lower = label.name.toLowerCase();
    return (
      lower.includes('bug') ||
      lower.includes('incident') ||
      lower.includes('hotfix') ||
      lower.includes('regression') ||
      lower.includes('p0')
    );
  });
}

/**
 * Read-only, project-scoped context loader for Day 0 Brief generation.
 * Never opens a transaction and never reads data from other projects.
 * Internal to project/workspace members; NOT subject to public-profile visibility.
 */
export async function buildDay0Context(
  projectId: string,
  joinerUserId: string,
  assignedModuleId: string | null,
  now: Date = new Date()
): Promise<Day0Context> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      description: true,
      techStack: true,
      showcaseSummary: true,
      aiAssistEnabled: true,
      githubRepositoryId: true,
    },
  });

  if (!project) {
    throw Object.assign(new Error('Project not found'), { name: 'NotFoundError' });
  }

  const ninetyDaysAgo = new Date(now.getTime() - NINETY_DAYS_MS);
  const fourteenDaysAgo = new Date(now.getTime() - FOURTEEN_DAYS_MS);

  const [
    assignedModule,
    adrs,
    contributions,
    projectMembers,
    workspaceMembers,
    openIssues,
    failingPrRows,
  ] = await Promise.all([
    assignedModuleId
      ? prisma.module.findFirst({
          where: { id: assignedModuleId, projectId },
          select: { id: true, name: true, description: true, ownerId: true },
        })
      : Promise.resolve(null),
    prisma.adr.findMany({
      where: {
        projectId,
        status: AdrStatus.ACCEPTED,
        supersededById: null,
      },
      select: {
        id: true,
        title: true,
        status: true,
        context: true,
        decision: true,
        consequences: true,
        updatedAt: true,
        modules: {
          select: { moduleId: true },
        },
        issues: {
          select: {
            issue: {
              select: {
                status: {
                  select: { isDone: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.contribution.groupBy({
      by: ['userId'],
      where: {
        projectId,
        occurredAt: { gte: ninetyDaysAgo },
      },
      _count: { _all: true },
    }),
    prisma.projectMember.findMany({
      where: { projectId },
      select: {
        userId: true,
        role: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            avatarUrl: true,
          },
        },
      },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId: project.workspaceId },
      select: {
        userId: true,
        role: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            avatarUrl: true,
          },
        },
      },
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
        description: true,
        priority: true,
        estimate: true,
        assigneeId: true,
        moduleId: true,
        updatedAt: true,
        status: { select: { isDone: true } },
        module: { select: { name: true } },
        labels: { select: { label: { select: { name: true } } } },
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
      orderBy: [{ sequenceId: 'asc' }],
    }),
    project.githubRepositoryId
      ? prisma.pullRequest.findMany({
          where: {
            repositoryId: project.githubRepositoryId,
            ciState: 'FAILURE',
            state: {
              in: [
                PullRequestState.OPEN,
                PullRequestState.READY_FOR_REVIEW,
                PullRequestState.DRAFT,
              ],
            },
          },
          select: {
            id: true,
            number: true,
            title: true,
            url: true,
          },
          orderBy: { updatedAt: 'desc' },
          take: CURRENT_STATE_LIST_CAP,
        })
      : Promise.resolve([]),
  ]);

  // Rank accepted ADRs
  const decisionCandidates = adrs.map((adr) => ({
    id: adr.id,
    title: adr.title,
    status: adr.status,
    context: adr.context,
    decision: adr.decision,
    consequences: adr.consequences,
    updatedAt: adr.updatedAt,
    linkedToAssignedModule: Boolean(
      assignedModule && adr.modules.some((m) => m.moduleId === assignedModule.id)
    ),
    linkedOpenIssueCount: adr.issues.filter((i) => !i.issue.status.isDone).length,
  }));
  const topDecisions = rankDecisions(decisionCandidates, now, 5);

  // Merge eligible project/workspace members for contributor ranking
  const contributionCountByUser = new Map(
    contributions.map((row) => [row.userId, row._count._all])
  );
  const memberMap = new Map<
    string,
    {
      userId: string;
      displayName: string;
      username: string | null;
      avatarUrl: string | null;
      role: string;
      isProjectMember: boolean;
      isWorkspaceMember: boolean;
    }
  >();

  for (const pm of projectMembers) {
    memberMap.set(pm.userId, {
      userId: pm.userId,
      displayName: pm.user.name || pm.user.username || 'Team member',
      username: pm.user.username,
      avatarUrl: pm.user.avatarUrl,
      role: pm.role,
      isProjectMember: true,
      isWorkspaceMember: false,
    });
  }
  for (const wm of workspaceMembers) {
    const existing = memberMap.get(wm.userId);
    if (existing) {
      existing.isWorkspaceMember = true;
    } else {
      memberMap.set(wm.userId, {
        userId: wm.userId,
        displayName: wm.user.name || wm.user.username || 'Team member',
        username: wm.user.username,
        avatarUrl: wm.user.avatarUrl,
        role: wm.role,
        isProjectMember: false,
        isWorkspaceMember: true,
      });
    }
  }

  const contributorCandidates = Array.from(memberMap.values()).map((m) => ({
    ...m,
    ownsAssignedModule: Boolean(assignedModule?.ownerId === m.userId),
    recentContributionCount: contributionCountByUser.get(m.userId) ?? 0,
  }));
  const whoToTalkTo = rankContributors(contributorCandidates, joinerUserId, 4);

  // Classify open issues for currentState and starter ranking
  const enrichedIssues = openIssues.map((issue) => ({
    id: issue.id,
    sequenceId: issue.sequenceId,
    title: issue.title,
    descriptionText: extractTiptapText(issue.description, { maxChars: 600 }),
    priority: issue.priority,
    estimate: issue.estimate,
    moduleId: issue.moduleId,
    moduleName: issue.module?.name ?? null,
    isDone: issue.status.isDone,
    assigneeId: issue.assigneeId,
    updatedAt: issue.updatedAt,
    isBug: isBugLike(issue.labels),
    openBlockedByCount: issue.relations.filter((r) => !r.relatedIssue.status.isDone).length,
  }));

  const blockedAll = enrichedIssues.filter((i) => i.openBlockedByCount > 0);
  const urgentBugsAll = enrichedIssues
    .filter((i) => i.priority === Priority.URGENT || i.priority === Priority.HIGH)
    .sort((a, b) => {
      if (a.isBug !== b.isBug) return a.isBug ? -1 : 1;
      if (a.priority !== b.priority) {
        return a.priority === Priority.URGENT ? -1 : 1;
      }
      return a.sequenceId - b.sequenceId;
    });
  const staleAll = enrichedIssues
    .filter((i) => i.updatedAt.getTime() < fourteenDaysAgo.getTime())
    .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime());

  const starterIssues = rankStarterIssues(enrichedIssues, assignedModule?.id ?? null, 3);

  const blocked = blockedAll.slice(0, CURRENT_STATE_LIST_CAP).map((i) => ({
    issueId: i.id,
    sequenceId: i.sequenceId,
    title: i.title,
    priority: i.priority,
    href: buildIssueHref(projectId, i.sequenceId),
    detail:
      i.openBlockedByCount === 1
        ? 'Blocked by 1 open issue'
        : `Blocked by ${i.openBlockedByCount} open issues`,
  }));

  const urgentBugs = urgentBugsAll.slice(0, CURRENT_STATE_LIST_CAP).map((i) => ({
    issueId: i.id,
    sequenceId: i.sequenceId,
    title: i.title,
    priority: i.priority,
    href: buildIssueHref(projectId, i.sequenceId),
    detail: i.isBug ? `${i.priority} bug` : `${i.priority} priority`,
  }));

  const stale = staleAll.slice(0, CURRENT_STATE_LIST_CAP).map((i) => {
    const days = Math.max(
      14,
      Math.floor((now.getTime() - i.updatedAt.getTime()) / (24 * 60 * 60 * 1000))
    );
    return {
      issueId: i.id,
      sequenceId: i.sequenceId,
      title: i.title,
      priority: i.priority,
      href: buildIssueHref(projectId, i.sequenceId),
      detail: `No updates for ${days} days`,
    };
  });

  const failingPRs = failingPrRows.slice(0, CURRENT_STATE_LIST_CAP).map((pr) => ({
    prId: pr.id,
    number: pr.number,
    title: pr.title,
    url: validateExternalHttpsUrl(pr.url),
  }));

  const hasSubstantiveEvidence =
    topDecisions.length > 0 ||
    whoToTalkTo.length > 0 ||
    starterIssues.length > 0 ||
    blocked.length > 0 ||
    urgentBugs.length > 0 ||
    stale.length > 0 ||
    failingPRs.length > 0 ||
    Boolean(project.description?.trim()) ||
    Boolean(project.showcaseSummary?.trim());

  return {
    project: {
      id: project.id,
      workspaceId: project.workspaceId,
      name: project.name,
      description: project.description,
      techStack: project.techStack,
      showcaseSummary: project.showcaseSummary,
      aiAssistEnabled: project.aiAssistEnabled,
    },
    assignedModule,
    topDecisions,
    whoToTalkTo,
    currentState: {
      blocked,
      urgentBugs,
      stale,
      failingPRs,
      counts: {
        blocked: blockedAll.length,
        urgentBugs: urgentBugsAll.length,
        stale: staleAll.length,
        failingPRs: failingPRs.length,
        openIssues: enrichedIssues.length,
      },
    },
    starterIssues,
    hasSubstantiveEvidence,
  };
}

export { buildAdrHref };
