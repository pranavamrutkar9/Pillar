import { cache } from 'react';

export type SkillTier = 'STRONG_EVIDENCE' | 'DEMONSTRATED' | 'EMERGING';
export type SkillSource = 'DECLARED' | 'REPOSITORY';

export interface PublicSkillDto {
  name: string;
  tier: SkillTier;
  sources: SkillSource[];
  evidence: {
    projectCount: number;
    contributionCount: number;
    ownsModule: boolean;
    architecturalWork: boolean;
  };
  publicProjects: string[];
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
  role?: 'ADMIN' | 'MEMBER' | 'VIEWER';
  techStack: string[];
  metrics: PublicProjectMetrics;
  ownedModules?: string[];
}

export interface PublicAdrDto {
  title: string;
  status: string;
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

export type ProfileFetchResult =
  | { kind: 'ok'; data: PublicProfileDto }
  | { kind: 'private'; username: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'notFound' };

export type ActivityFetchResult =
  | { kind: 'ok'; data: PublicActivityDto }
  | { kind: 'private'; username: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'notFound' };

const DEFAULT_PROFILE_REVALIDATE_SECONDS = 60;

function getProfileRevalidateSeconds(): number {
  const raw = process.env.PROFILE_REVALIDATE_SECONDS;
  if (!raw) {
    return DEFAULT_PROFILE_REVALIDATE_SECONDS;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_PROFILE_REVALIDATE_SECONDS;
  }
  return parsed;
}

async function fetchProfileEndpoint<T extends { status: string }>(
  path: string,
  handle: string
): Promise<
  | { kind: 'ok'; data: T }
  | { kind: 'private'; username: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'notFound' }
> {
  const apiUrl = (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '');
  const internalSecret = process.env.INTERNAL_API_SECRET;
  const normalizedHandle = handle.trim().toLowerCase();

  const res = await fetch(`${apiUrl}${path}`, {
    next: {
      revalidate: getProfileRevalidateSeconds(),
      tags: [`profile:${normalizedHandle}`],
    },
    headers: {
      Accept: 'application/json',
      ...(internalSecret ? { 'x-internal-secret': internalSecret } : {}),
    },
  });

  if (res.status === 404) {
    return { kind: 'notFound' };
  }

  if (!res.ok) {
    throw new Error(`Failed to fetch profile endpoint ${path}: HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    success?: boolean;
    data?: (T & { username?: string }) | PrivateProfileDto | RedirectProfileDto;
  };

  if (!json?.success || !json.data) {
    throw new Error(`Invalid response payload from ${path}`);
  }

  if (json.data.status === 'PRIVATE') {
    return {
      kind: 'private',
      username: (json.data as PrivateProfileDto).username,
    };
  }

  if (json.data.status === 'REDIRECT') {
    return {
      kind: 'redirect',
      to: (json.data as RedirectProfileDto).username,
    };
  }

  return { kind: 'ok', data: json.data as T };
}

export const getProfile = cache(async (username: string): Promise<ProfileFetchResult> => {
  return fetchProfileEndpoint<PublicProfileDto>(
    `/api/profiles/${encodeURIComponent(username)}`,
    username
  );
});

export const getActivity = cache(
  async (username: string, year?: number): Promise<ActivityFetchResult> => {
    const query = year !== undefined ? `?year=${encodeURIComponent(String(year))}` : '';
    return fetchProfileEndpoint<PublicActivityDto>(
      `/api/profiles/${encodeURIComponent(username)}/activity${query}`,
      username
    );
  }
);
