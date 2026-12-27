import { cache } from 'react';
import {
  isValidProjectSlugFormat,
  normalizeProjectSlug,
  RESERVED_PROJECT_SLUGS,
} from './projectSlug';

if (typeof window !== 'undefined') {
  throw new Error('showcaseApi must only be imported on the server.');
}

export interface PublicShowcaseOverview {
  name: string;
  slug: string;
  summary?: string;
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  liveDemoUrl: string | null;
  repositoryUrl: string | null;
}

export interface PublicShowcaseMember {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role?: 'ADMIN' | 'MEMBER' | 'VIEWER';
}

export interface PublicShowcaseRoadmapCycle {
  name: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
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

export type ShowcaseFetchResult =
  | { kind: 'ok'; data: PublicProjectShowcaseDto }
  | { kind: 'redirect'; to: string }
  | { kind: 'notFound' };

const DEFAULT_SHOWCASE_REVALIDATE_SECONDS = 60;

function getShowcaseRevalidateSeconds(): number {
  const raw = process.env.PROFILE_REVALIDATE_SECONDS;
  if (!raw) {
    return DEFAULT_SHOWCASE_REVALIDATE_SECONDS;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_SHOWCASE_REVALIDATE_SECONDS;
  }
  return parsed;
}

export const getPublicShowcase = cache(
  async (rawSlug: string): Promise<ShowcaseFetchResult> => {
    const slug = normalizeProjectSlug(rawSlug);
    if (!isValidProjectSlugFormat(slug) || RESERVED_PROJECT_SLUGS.has(slug)) {
      return { kind: 'notFound' };
    }

    const apiUrl = (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '');
    const internalSecret = process.env.INTERNAL_API_SECRET;
    const path = `/api/showcase/projects/${encodeURIComponent(slug)}`;

    const res = await fetch(`${apiUrl}${path}`, {
      next: {
        revalidate: getShowcaseRevalidateSeconds(),
        tags: [`showcase:${slug}`],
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
      throw new Error(`Failed to fetch showcase ${path}: HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      success?: boolean;
      data?: PublicProjectShowcaseDto | RedirectShowcaseDto;
    };

    if (!json?.success || !json.data) {
      throw new Error(`Invalid response payload from ${path}`);
    }

    if (json.data.status === 'REDIRECT') {
      return {
        kind: 'redirect',
        to: json.data.slug,
      };
    }

    return {
      kind: 'ok',
      data: json.data,
    };
  }
);
