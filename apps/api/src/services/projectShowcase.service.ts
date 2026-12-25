import {
  CycleStatus,
  ProfileProjectVisibility,
  ProjectRole,
  ProjectShowcasePolicy,
  ProjectSlugKind,
  ProjectStatus,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import {
  isValidProjectSlugFormat,
  normalizeProjectSlug,
  RESERVED_PROJECT_SLUGS,
} from '../lib/projectSlug.js';
import { hasValidHandle } from '../lib/username.js';
import { resolveEffectiveVisibility } from './profilePrivacy.service.js';

export interface LoadedShowcaseMember {
  role: ProjectRole;
  user: {
    id: string;
    username: string | null;
    name: string | null;
    avatarUrl: string | null;
    isProfilePublic: boolean;
  };
}

export interface LoadedShowcaseMemberPrivacy {
  userId: string;
  visibility: ProfileProjectVisibility;
  showRole: boolean;
}

export interface LoadedShowcaseCycle {
  name: string;
  status: CycleStatus;
  startsAt: Date;
  endsAt: Date;
  totalIssues: number;
  completedIssues: number;
}

export interface LoadedShowcaseMilestone {
  title: string;
  shippedIssuesCount: number;
  shippedAt: Date;
  isHidden: boolean;
}

export interface ShowcaseData {
  project: {
    name: string;
    showcaseSlug: string | null;
    showcaseSummary: string | null;
    status: ProjectStatus;
    showcasePolicy: ProjectShowcasePolicy;
    isShowcasePublic: boolean;
    liveDemoUrl: string | null;
    showRepositoryLink: boolean;
    showTeam: boolean;
    showMilestones: boolean;
    showRoadmap: boolean;
    techStack: string[];
  };
  repo: {
    fullName: string;
    visibility: string | null;
  } | null;
  members: LoadedShowcaseMember[];
  memberPrivacies: LoadedShowcaseMemberPrivacy[];
  cycles: LoadedShowcaseCycle[];
  milestones: LoadedShowcaseMilestone[];
  followerCount: number;
}

export interface PublicShowcaseOverview {
  name: string;
  slug: string;
  summary?: string;
  status: ProjectStatus;
  liveDemoUrl: string | null;
  repositoryUrl: string | null;
}

export interface PublicShowcaseMember {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role?: ProjectRole;
}

export interface PublicShowcaseRoadmapCycle {
  name: string;
  status: CycleStatus;
  startsAt: string;
  endsAt: string;
  totalIssues: number;
  completedIssues: number;
}

export interface PublicShowcaseMilestone {
  title: string;
  shippedIssuesCount: number;
  shippedAt: string;
}

export interface PublicProjectShowcaseDto {
  status: 'PUBLIC';
  overview: PublicShowcaseOverview;
  techStack: string[];
  team: {
    visible: boolean;
    members: PublicShowcaseMember[];
    hiddenMemberCount: number;
  };
  roadmap: {
    visible: boolean;
    cycles: PublicShowcaseRoadmapCycle[];
  };
  milestones: {
    visible: boolean;
    items: PublicShowcaseMilestone[];
  };
  followerCount: number;
}

export interface RedirectShowcaseDto {
  status: 'REDIRECT';
  slug: string;
}

export interface PublicShowcaseSitemapEntry {
  showcaseSlug: string;
  updatedAt: string;
}

export function isProjectShowcaseAccessible(project: {
  showcasePolicy: ProjectShowcasePolicy;
  isShowcasePublic: boolean;
  showcaseSlug: string | null;
}): project is {
  showcasePolicy: ProjectShowcasePolicy;
  isShowcasePublic: boolean;
  showcaseSlug: string;
} {
  return (
    project.showcasePolicy === ProjectShowcasePolicy.PUBLIC_ALLOWED &&
    project.isShowcasePublic === true &&
    typeof project.showcaseSlug === 'string' &&
    project.showcaseSlug.length > 0
  );
}

export async function loadShowcaseData(projectId: string): Promise<ShowcaseData | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      showcaseSlug: true,
      showcaseSummary: true,
      status: true,
      showcasePolicy: true,
      isShowcasePublic: true,
      liveDemoUrl: true,
      showRepositoryLink: true,
      showTeam: true,
      showMilestones: true,
      showRoadmap: true,
      techStack: true,
      githubRepositoryId: true,
    },
  });

  if (!project) {
    return null;
  }

  const [repo, members, memberPrivacies, rawCycles, milestones, followerCount] =
    await Promise.all([
      project.githubRepositoryId
        ? prisma.githubRepository.findUnique({
            where: { id: project.githubRepositoryId },
            select: {
              fullName: true,
              visibility: true,
            },
          })
        : Promise.resolve(null),
      prisma.projectMember.findMany({
        where: { projectId },
        orderBy: { joinedAt: 'asc' },
        select: {
          role: true,
          user: {
            select: {
              id: true,
              username: true,
              name: true,
              avatarUrl: true,
              isProfilePublic: true,
            },
          },
        },
      }),
      prisma.userProjectPrivacy.findMany({
        where: { projectId },
        select: {
          userId: true,
          visibility: true,
          showRole: true,
        },
      }),
      prisma.cycle.findMany({
        where: {
          projectId,
          status: { in: [CycleStatus.ACTIVE, CycleStatus.PLANNED] },
        },
        orderBy: { startsAt: 'asc' },
        select: {
          name: true,
          status: true,
          startsAt: true,
          endsAt: true,
          issues: {
            select: {
              status: {
                select: {
                  isDone: true,
                },
              },
            },
          },
        },
      }),
      prisma.projectMilestone.findMany({
        where: {
          projectId,
          isHidden: false,
        },
        orderBy: [{ shippedAt: 'desc' }, { createdAt: 'desc' }],
        select: {
          title: true,
          shippedIssuesCount: true,
          shippedAt: true,
          isHidden: true,
        },
      }),
      prisma.projectFollow.count({
        where: { projectId },
      }),
    ]);

  const cycles: LoadedShowcaseCycle[] = rawCycles.map((c) => {
    let completedIssues = 0;
    for (const issue of c.issues) {
      if (issue.status?.isDone) {
        completedIssues++;
      }
    }
    return {
      name: c.name,
      status: c.status,
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      totalIssues: c.issues.length,
      completedIssues,
    };
  });

  return {
    project: {
      name: project.name,
      showcaseSlug: project.showcaseSlug,
      showcaseSummary: project.showcaseSummary,
      status: project.status,
      showcasePolicy: project.showcasePolicy,
      isShowcasePublic: project.isShowcasePublic,
      liveDemoUrl: project.liveDemoUrl,
      showRepositoryLink: project.showRepositoryLink,
      showTeam: project.showTeam,
      showMilestones: project.showMilestones,
      showRoadmap: project.showRoadmap,
      techStack: project.techStack,
    },
    repo,
    members,
    memberPrivacies,
    cycles,
    milestones,
    followerCount,
  };
}

export function buildPublicShowcase(data: ShowcaseData): PublicProjectShowcaseDto | null {
  const { project } = data;
  if (!isProjectShowcaseAccessible(project)) {
    return null;
  }

  const trimmedSummary = project.showcaseSummary?.trim();
  const isRepoPublic = data.repo?.visibility?.trim().toLowerCase() === 'public';
  const repositoryUrl =
    project.showRepositoryLink && isRepoPublic && data.repo?.fullName
      ? `https://github.com/${data.repo.fullName}`
      : null;

  const liveDemoUrl =
    typeof project.liveDemoUrl === 'string' && project.liveDemoUrl.startsWith('https://')
      ? project.liveDemoUrl
      : null;

  const overview: PublicShowcaseOverview = {
    name: project.name,
    slug: project.showcaseSlug,
    ...(trimmedSummary ? { summary: trimmedSummary } : {}),
    status: project.status,
    liveDemoUrl,
    repositoryUrl,
  };

  let teamMembers: PublicShowcaseMember[] = [];
  let hiddenMemberCount = 0;

  if (project.showTeam) {
    const privacyByUserId = new Map(data.memberPrivacies.map((p) => [p.userId, p]));

    for (const member of data.members) {
      const pref = privacyByUserId.get(member.user.id);
      const effective = resolveEffectiveVisibility(project.showcasePolicy, pref?.visibility);
      const username = member.user.username;

      if (
        effective === ProfileProjectVisibility.PUBLIC &&
        member.user.isProfilePublic &&
        hasValidHandle(username) &&
        username
      ) {
        const displayName = member.user.name?.trim() || username;
        teamMembers.push({
          username,
          displayName,
          avatarUrl: member.user.avatarUrl,
          ...(pref?.showRole ? { role: member.role } : {}),
        });
      } else {
        hiddenMemberCount++;
      }
    }
  }

  const roadmapCycles: PublicShowcaseRoadmapCycle[] = project.showRoadmap
    ? data.cycles.map((c) => ({
        name: c.name,
        status: c.status,
        startsAt: c.startsAt.toISOString(),
        endsAt: c.endsAt.toISOString(),
        totalIssues: c.totalIssues,
        completedIssues: c.completedIssues,
      }))
    : [];

  const milestoneItems: PublicShowcaseMilestone[] = project.showMilestones
    ? data.milestones
        .filter((m) => !m.isHidden)
        .map((m) => ({
          title: m.title,
          shippedIssuesCount: m.shippedIssuesCount,
          shippedAt: m.shippedAt.toISOString(),
        }))
    : [];

  return {
    status: 'PUBLIC',
    overview,
    techStack: [...project.techStack],
    team: {
      visible: project.showTeam,
      members: teamMembers,
      hiddenMemberCount,
    },
    roadmap: {
      visible: project.showRoadmap,
      cycles: roadmapCycles,
    },
    milestones: {
      visible: project.showMilestones,
      items: milestoneItems,
    },
    followerCount: data.followerCount,
  };
}

export const projectShowcaseService = {
  loadShowcaseData,
  buildPublicShowcase,

  async getPublicShowcase(
    rawSlug: string
  ): Promise<PublicProjectShowcaseDto | RedirectShowcaseDto | null> {
    const slug = normalizeProjectSlug(rawSlug);
    if (!isValidProjectSlugFormat(slug) || RESERVED_PROJECT_SLUGS.has(slug)) {
      return null;
    }

    const entry = await prisma.projectSlug.findUnique({
      where: { slug },
      select: {
        kind: true,
        projectId: true,
        project: {
          select: {
            showcasePolicy: true,
            isShowcasePublic: true,
            showcaseSlug: true,
          },
        },
      },
    });

    if (!entry || !entry.project || !isProjectShowcaseAccessible(entry.project)) {
      return null;
    }

    if (entry.kind === ProjectSlugKind.REDIRECT) {
      return {
        status: 'REDIRECT',
        slug: entry.project.showcaseSlug,
      };
    }

    const data = await loadShowcaseData(entry.projectId);
    if (!data) {
      return null;
    }

    return buildPublicShowcase(data);
  },

  async getPublicShowcaseSlugs(): Promise<PublicShowcaseSitemapEntry[]> {
    const projects = await prisma.project.findMany({
      where: {
        showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
        isShowcasePublic: true,
        showcaseSlug: { not: null },
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        showcaseSlug: true,
        updatedAt: true,
      },
    });

    return projects
      .filter((p): p is { showcaseSlug: string; updatedAt: Date } => Boolean(p.showcaseSlug))
      .map((p) => ({
        showcaseSlug: p.showcaseSlug,
        updatedAt: p.updatedAt.toISOString(),
      }));
  },
};
