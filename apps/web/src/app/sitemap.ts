import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/jsonLd';
import {
  isValidProjectSlugFormat,
  normalizeProjectSlug,
  RESERVED_PROJECT_SLUGS,
} from '@/lib/projectSlug';

export const dynamic = 'force-dynamic';

interface SitemapApiResponse {
  success?: boolean;
  data?: {
    projects?: Array<{
      showcaseSlug?: string;
      updatedAt?: string;
    }>;
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const apiUrl = (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '');
  const internalSecret = process.env.INTERNAL_API_SECRET;

  try {
    const res = await fetch(`${apiUrl}/api/showcase/projects/sitemap`, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(internalSecret ? { 'x-internal-secret': internalSecret } : {}),
      },
    });

    if (!res.ok) {
      return [];
    }

    const json = (await res.json()) as SitemapApiResponse;
    const projects = json?.data?.projects;
    if (!json?.success || !Array.isArray(projects) || projects.length === 0) {
      return [];
    }

    const entries: MetadataRoute.Sitemap = [];
    for (const item of projects) {
      if (!item || typeof item.showcaseSlug !== 'string') {
        continue;
      }
      const slug = normalizeProjectSlug(item.showcaseSlug);
      if (!isValidProjectSlugFormat(slug) || RESERVED_PROJECT_SLUGS.has(slug)) {
        continue;
      }

      const lastModified = item.updatedAt ? new Date(item.updatedAt) : undefined;
      entries.push({
        url: `${siteUrl}/projects/${encodeURIComponent(slug)}`,
        ...(lastModified && !Number.isNaN(lastModified.getTime()) ? { lastModified } : {}),
      });
    }

    return entries;
  } catch {
    return [];
  }
}
