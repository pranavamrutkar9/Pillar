import {
  AdrStatus,
  ContributionType,
  ProfileProjectVisibility,
  ProjectRole,
  ProjectShowcasePolicy,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import { toUtcDateKey } from '../lib/utcDate.js';
import {
  hasValidHandle,
  isValidHandleFormat,
  normalizeUsername,
  RESERVED_USERNAMES,
} from '../lib/username.js';
import { resolveEffectiveVisibility } from './profilePrivacy.service.js';
import {
  inferSkills,
  PublicSkillDto,
  SkillInferenceProjectInput,
} from './skillsInference.service.js';

export interface LoadedProfileMembership {
  role: ProjectRole;
  project: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    techStack: string[];
    repoLanguage?: string | null;
    showcasePolicy: ProjectShowcasePolicy;
    createdAt: Date;
  };
}

export interface LoadedProjectPrivacy {
  projectId: string;
  visibility: ProfileProjectVisibility;
  showRole: boolean;
  showIssues: boolean;
  showAdrs: boolean;
  showPullRequests: boolean;
  showModules: boolean;
  includeInHeatmap: boolean;
}

export interface LoadedContributionCount {
  projectId: string;
  type: ContributionType;
  count: number;
}

export interface LoadedOwnedModule {
  name: string;
  projectId: string;
}

export interface LoadedAuthoredAdr {
  title: string;
  status: AdrStatus;
  createdAt: Date;
  projectId: string;
}

export interface LoadedAuthoredRfc {
  title: string;
  status: string;
  createdAt: Date;
  projectId: string;
}

export interface LoadedDailySummary {
  projectId: string;
  date: Date;
  count: number;
}

export interface ProfileData {
  user: {
    username: string;
    name: string | null;
    avatarUrl: string | null;
  };
  memberships: LoadedProfileMembership[];
  privacySettings: LoadedProjectPrivacy[];
  contributionCounts: LoadedContributionCount[];
  ownedModules: LoadedOwnedModule[];
  adrs: LoadedAuthoredAdr[];
  rfcs: LoadedAuthoredRfc[];
  dailySummaries: LoadedDailySummary[];
}

export interface PublicProjectMetrics {
  issuesClosed?: number;
  adrsAuthored?: number;
  rfcsAuthored?: number;
  prsAuthored?: number;
  prsMerged?: number;
  prsLinked?: number;
  modulesOwned?: number;
}

export interface PublicProjectDto {
  visibility: 'PUBLIC' | 'ANONYMIZED';
  label: string;
  slug?: string;
  description?: string | null;
  role?: ProjectRole;
  techStack: string[];
  metrics: PublicProjectMetrics;
  ownedModules?: string[];
}

export interface PublicAdrDto {
  title: string;
  status: AdrStatus;
  createdAt: string;
  projectLabel: string;
}

export interface PublicProfileDto {
  status: 'PUBLIC';
  user: {
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  totals: {
    issuesClosed: number;
    adrsAuthored: number;
    rfcsAuthored: number;
    prsAuthored: number;
    prsMerged: number;
    prsLinked: number;
    modulesOwned: number;
  };
  projects: PublicProjectDto[];
  adrs: PublicAdrDto[];
  skills: PublicSkillDto[];
}

export interface PrivateProfileDto {
  status: 'PRIVATE';
  username: string;
}

export interface RedirectProfileDto {
  status: 'REDIRECT';
  username: string;
}

export interface PublicActivityDto {
  status: 'PUBLIC';
  year: number | 'rolling';
  days: Array<{ date: string; count: number }>;
  total: number;
}

const DEFAULT_PRIVACY: Omit<LoadedProjectPrivacy, 'projectId'> = {
  visibility: ProfileProjectVisibility.PRIVATE,
  showRole: false,
  showIssues: false,
  showAdrs: false,
  showPullRequests: false,
  showModules: false,
  includeInHeatmap: false,
};

function resolveEligibleProjects(data: ProfileData) {
  const privacyByProjectId = new Map<string, LoadedProjectPrivacy>();
  for (const pref of data.privacySettings) {
    privacyByProjectId.set(pref.projectId, pref);
  }

  const sortedMemberships = [...data.memberships].sort((a, b) => {
    const timeDiff = a.project.createdAt.getTime() - b.project.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.project.id.localeCompare(b.project.id);
  });

  const eligible: Array<{
    membership: LoadedProfileMembership;
    privacy: Omit<LoadedProjectPrivacy, 'projectId'>;
    effectiveVisibility: 'PUBLIC' | 'ANONYMIZED';
  }> = [];

  for (const membership of sortedMemberships) {
    const pref = privacyByProjectId.get(membership.project.id);
    const effective = resolveEffectiveVisibility(
      membership.project.showcasePolicy,
      pref?.visibility
    );
    if (effective === ProfileProjectVisibility.PRIVATE) {
      continue;
    }
    eligible.push({
      membership,
      privacy: pref ?? DEFAULT_PRIVACY,
      effectiveVisibility: effective,
    });
  }

  return eligible;
}

export async function loadProfileData(userId: string): Promise<ProfileData> {
  const [
    user,
    memberships,
    privacySettings,
    groupedContribs,
    ownedModules,
    adrs,
    rfcs,
    dailySummaries,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        username: true,
        name: true,
        avatarUrl: true,
      },
    }),
    prisma.projectMember.findMany({
      where: { userId },
      select: {
        role: true,
        project: {
          select: {
            id: true,
            name: true,
            slug: true,
            description: true,
            techStack: true,
            githubRepositoryId: true,
            showcasePolicy: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.userProjectPrivacy.findMany({
      where: { userId },
      select: {
        projectId: true,
        visibility: true,
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: true,
      },
    }),
    prisma.contribution.groupBy({
      by: ['projectId', 'type'],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.module.findMany({
      where: { ownerId: userId },
      select: {
        name: true,
        projectId: true,
      },
      orderBy: { name: 'asc' },
    }),
    prisma.adr.findMany({
      where: { authorId: userId },
      select: {
        title: true,
        status: true,
        createdAt: true,
        projectId: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.rfc.findMany({
      where: { authorId: userId },
      select: {
        title: true,
        status: true,
        createdAt: true,
        projectId: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.dailyContributionSummary.findMany({
      where: { userId },
      select: {
        projectId: true,
        date: true,
        count: true,
      },
      orderBy: { date: 'asc' },
    }),
  ]);

  const repoIds = Array.from(
    new Set(
      memberships
        .map((m) => m.project.githubRepositoryId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );
  const repos =
    repoIds.length > 0
      ? await prisma.githubRepository.findMany({
          where: { id: { in: repoIds } },
          select: { id: true, language: true },
        })
      : [];
  const repoLanguageById = new Map(repos.map((r) => [r.id, r.language ?? null]));

  return {
    user: {
      username: user.username ?? '',
      name: user.name,
      avatarUrl: user.avatarUrl,
    },
    memberships: memberships.map((m) => ({
      role: m.role,
      project: {
        id: m.project.id,
        name: m.project.name,
        slug: m.project.slug,
        description: m.project.description,
        techStack: m.project.techStack,
        repoLanguage: m.project.githubRepositoryId
          ? (repoLanguageById.get(m.project.githubRepositoryId) ?? null)
          : null,
        showcasePolicy: m.project.showcasePolicy,
        createdAt: m.project.createdAt,
      },
    })),
    privacySettings,
    contributionCounts: groupedContribs.map((row) => ({
      projectId: row.projectId,
      type: row.type,
      count: row._count._all,
    })),
    ownedModules,
    adrs,
    rfcs,
    dailySummaries,
  };
}

export function buildPublicProfile(data: ProfileData): PublicProfileDto {
  const eligible = resolveEligibleProjects(data);

  const countsByProject = new Map<string, Partial<Record<ContributionType, number>>>();
  for (const row of data.contributionCounts) {
    const projectMap = countsByProject.get(row.projectId) ?? {};
    projectMap[row.type] = row.count;
    countsByProject.set(row.projectId, projectMap);
  }

  const modulesByProject = new Map<string, string[]>();
  for (const mod of data.ownedModules) {
    const list = modulesByProject.get(mod.projectId) ?? [];
    list.push(mod.name);
    modulesByProject.set(mod.projectId, list);
  }

  const totals = {
    issuesClosed: 0,
    adrsAuthored: 0,
    rfcsAuthored: 0,
    prsAuthored: 0,
    prsMerged: 0,
    prsLinked: 0,
    modulesOwned: 0,
  };

  const publicAdrProjectLabels = new Map<string, string>();
  const projects: PublicProjectDto[] = [];
  const skillInputs: SkillInferenceProjectInput[] = [];
  let anonymizedIndex = 0;

  for (const { membership, privacy, effectiveVisibility } of eligible) {
    const { project } = membership;
    const rawCounts = countsByProject.get(project.id) ?? {};
    const projectModules = modulesByProject.get(project.id) ?? [];

    const metrics: PublicProjectMetrics = {};

    if (privacy.showIssues) {
      const issuesClosed = rawCounts.ISSUE_CLOSED ?? 0;
      metrics.issuesClosed = issuesClosed;
      totals.issuesClosed += issuesClosed;
    }

    if (privacy.showAdrs) {
      const adrsAuthored = rawCounts.ADR_AUTHORED ?? 0;
      const rfcsAuthored = rawCounts.RFC_AUTHORED ?? 0;
      metrics.adrsAuthored = adrsAuthored;
      metrics.rfcsAuthored = rfcsAuthored;
      totals.adrsAuthored += adrsAuthored;
      totals.rfcsAuthored += rfcsAuthored;
    }

    if (privacy.showPullRequests) {
      const prsAuthored = rawCounts.PR_AUTHORED ?? 0;
      const prsMerged = rawCounts.PR_MERGED ?? 0;
      const prsLinked = rawCounts.PR_LINKED ?? 0;
      metrics.prsAuthored = prsAuthored;
      metrics.prsMerged = prsMerged;
      metrics.prsLinked = prsLinked;
      totals.prsAuthored += prsAuthored;
      totals.prsMerged += prsMerged;
      totals.prsLinked += prsLinked;
    }

    if (privacy.showModules) {
      const modulesOwned = projectModules.length;
      metrics.modulesOwned = modulesOwned;
      totals.modulesOwned += modulesOwned;
    }

    let projectLabel: string;
    let projectVisibility: 'PUBLIC' | 'ANONYMIZED';

    if (effectiveVisibility === ProfileProjectVisibility.PUBLIC) {
      if (privacy.showAdrs) {
        publicAdrProjectLabels.set(project.id, project.name);
      }
      projectVisibility = 'PUBLIC';
      projectLabel = project.name;
      const dto: PublicProjectDto = {
        visibility: 'PUBLIC',
        label: project.name,
        slug: project.slug,
        description: project.description,
        techStack: [...project.techStack],
        metrics,
      };
      if (privacy.showRole) {
        dto.role = membership.role;
      }
      if (privacy.showModules) {
        dto.ownedModules = [...projectModules];
      }
      projects.push(dto);
    } else {
      anonymizedIndex += 1;
      projectVisibility = 'ANONYMIZED';
      projectLabel = `Confidential project #${anonymizedIndex}`;
      projects.push({
        visibility: 'ANONYMIZED',
        label: projectLabel,
        techStack: [...project.techStack],
        metrics,
      });
    }

    skillInputs.push({
      visibility: projectVisibility,
      label: projectLabel,
      techStack: project.techStack,
      repoLanguage: project.repoLanguage ?? null,
      permittedCounts: {
        issuesClosed: metrics.issuesClosed,
        adrsAuthored: metrics.adrsAuthored,
        rfcsAuthored: metrics.rfcsAuthored,
        prsAuthored: metrics.prsAuthored,
        prsMerged: metrics.prsMerged,
      },
      ownsModule: privacy.showModules && projectModules.length > 0,
    });
  }

  const adrs: PublicAdrDto[] = data.adrs
    .filter((adr) => publicAdrProjectLabels.has(adr.projectId))
    .map((adr) => ({
      title: adr.title,
      status: adr.status,
      createdAt: adr.createdAt.toISOString(),
      projectLabel: publicAdrProjectLabels.get(adr.projectId)!,
    }));

  const skills = inferSkills(skillInputs);

  return {
    status: 'PUBLIC',
    user: {
      username: data.user.username,
      displayName: data.user.name ?? data.user.username,
      avatarUrl: data.user.avatarUrl,
    },
    totals,
    projects,
    adrs,
    skills,
  };
}

export function buildPublicActivity(
  data: ProfileData,
  year?: number,
  now: Date = new Date()
): PublicActivityDto {
  const eligible = resolveEligibleProjects(data);
  const heatmapProjectIds = new Set(
    eligible
      .filter(({ privacy }) => privacy.includeInHeatmap)
      .map(({ membership }) => membership.project.id)
  );

  const currentYear = now.getUTCFullYear();
  let resolvedYear: number | 'rolling' = 'rolling';
  let startKey: string;
  let endKey: string;

  if (year !== undefined) {
    const clamped = Math.min(Math.max(Math.trunc(year), 2024), currentYear);
    resolvedYear = clamped;
    startKey = `${clamped}-01-01`;
    endKey = `${clamped}-12-31`;
  } else {
    endKey = toUtcDateKey(now);
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 364)
    );
    startKey = toUtcDateKey(start);
  }

  const countsByDay = new Map<string, number>();
  let total = 0;

  for (const row of data.dailySummaries) {
    if (!heatmapProjectIds.has(row.projectId)) {
      continue;
    }
    const dateKey = toUtcDateKey(row.date);
    if (dateKey < startKey || dateKey > endKey) {
      continue;
    }
    if (row.count <= 0) {
      continue;
    }
    countsByDay.set(dateKey, (countsByDay.get(dateKey) ?? 0) + row.count);
    total += row.count;
  }

  const days = Array.from(countsByDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  return {
    status: 'PUBLIC',
    year: resolvedYear,
    days,
    total,
  };
}

type TargetResolution =
  | { kind: 'notFound' }
  | { kind: 'private'; username: string }
  | { kind: 'redirect'; username: string }
  | { kind: 'public'; userId: string };

async function resolvePublicTargetUser(handle: string): Promise<TargetResolution> {
  const normalized = normalizeUsername(handle);
  if (!isValidHandleFormat(normalized) || RESERVED_USERNAMES.has(normalized)) {
    return { kind: 'notFound' };
  }

  const user = await prisma.user.findFirst({
    where: {
      username: { equals: normalized, mode: 'insensitive' },
    },
    select: {
      id: true,
      username: true,
      isProfilePublic: true,
    },
  });

  if (user) {
    if (!user.username) {
      return { kind: 'notFound' };
    }
    if (!user.isProfilePublic) {
      return { kind: 'private', username: user.username };
    }
    return { kind: 'public', userId: user.id };
  }

  const redirect = await prisma.usernameRedirect.findFirst({
    where: {
      previousUsername: { equals: normalized, mode: 'insensitive' },
    },
    select: {
      user: {
        select: {
          username: true,
          isProfilePublic: true,
        },
      },
    },
  });

  const target = redirect?.user;
  if (!target || !target.isProfilePublic || !hasValidHandle(target.username) || !target.username) {
    return { kind: 'notFound' };
  }

  return { kind: 'redirect', username: target.username };
}

export const profileService = {
  loadProfileData,
  buildPublicProfile,
  buildPublicActivity,

  async getPublicProfile(
    handle: string
  ): Promise<PublicProfileDto | PrivateProfileDto | RedirectProfileDto | null> {
    const resolved = await resolvePublicTargetUser(handle);
    if (resolved.kind === 'notFound') {
      return null;
    }
    if (resolved.kind === 'private') {
      return { status: 'PRIVATE', username: resolved.username };
    }
    if (resolved.kind === 'redirect') {
      return { status: 'REDIRECT', username: resolved.username };
    }

    const data = await loadProfileData(resolved.userId);
    return buildPublicProfile(data);
  },

  async getPublicActivity(
    handle: string,
    year?: number
  ): Promise<PublicActivityDto | PrivateProfileDto | RedirectProfileDto | null> {
    const resolved = await resolvePublicTargetUser(handle);
    if (resolved.kind === 'notFound') {
      return null;
    }
    if (resolved.kind === 'private') {
      return { status: 'PRIVATE', username: resolved.username };
    }
    if (resolved.kind === 'redirect') {
      return { status: 'REDIRECT', username: resolved.username };
    }

    const data = await loadProfileData(resolved.userId);
    return buildPublicActivity(data, year);
  },
};
