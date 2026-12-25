import { prisma } from '../db/client.js';
import { env } from '../config/env.js';
import { isValidProjectSlugFormat, normalizeProjectSlug } from '../lib/projectSlug.js';

const REVALIDATE_TIMEOUT_MS = 2000;
const RETRY_DELAYS_MS = [500, 1500] as const;
const MAX_BATCH_SIZE = 100;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeSlugsForInvalidation(
  slugs: Iterable<string | null | undefined>
): string[] {
  const unique = new Set<string>();
  for (const raw of slugs) {
    if (typeof raw !== 'string') {
      continue;
    }
    const normalized = normalizeProjectSlug(raw);
    if (isValidProjectSlugFormat(normalized)) {
      unique.add(normalized);
    }
  }
  return Array.from(unique);
}

async function sendShowcaseRevalidateBatch(
  endpoint: string,
  secret: string,
  batch: string[]
): Promise<{ ok: true } | { ok: false; detail: string }> {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-revalidate-secret': secret,
      },
      body: JSON.stringify({ usernames: [], projectSlugs: batch }),
      signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
    });

    if (res.ok) {
      return { ok: true };
    }
    return { ok: false, detail: `HTTP ${res.status}` };
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.name : 'UnknownError';
    return { ok: false, detail: reason };
  }
}

export const showcaseCacheService = {
  /**
   * Immediately purges cached public project showcase fetches on the Next.js server.
   * Retries at 500ms and 1500ms on non-2xx or timeout/network error.
   * Never throws; returns true only if every non-empty batch succeeded.
   */
  async invalidateSlugs(slugs: Iterable<string | null | undefined>): Promise<boolean> {
    try {
      const uniqueSlugs = normalizeSlugsForInvalidation(slugs);
      if (uniqueSlugs.length === 0) {
        return true;
      }

      const secret =
        process.env.INTERNAL_API_SECRET !== undefined
          ? process.env.INTERNAL_API_SECRET
          : env.INTERNAL_API_SECRET;
      if (!secret) {
        console.warn('[showcaseCache] Skipping invalidation: INTERNAL_API_SECRET is not set');
        return false;
      }

      const frontendUrl = (
        process.env.FRONTEND_URL !== undefined
          ? process.env.FRONTEND_URL
          : env.FRONTEND_URL || 'http://localhost:3000'
      ).replace(/\/+$/, '');
      const endpoint = `${frontendUrl}/api/revalidate/profile`;

      let allSucceeded = true;

      for (let i = 0; i < uniqueSlugs.length; i += MAX_BATCH_SIZE) {
        const batch = uniqueSlugs.slice(i, i + MAX_BATCH_SIZE);
        let attempt = await sendShowcaseRevalidateBatch(endpoint, secret, batch);
        for (const delayMs of RETRY_DELAYS_MS) {
          if (attempt.ok) break;
          await sleep(delayMs);
          attempt = await sendShowcaseRevalidateBatch(endpoint, secret, batch);
        }
        if (!attempt.ok) {
          allSucceeded = false;
          console.warn(`[showcaseCache] Revalidate request failed (${attempt.detail})`);
        }
      }

      return allSucceeded;
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.name : 'UnknownError';
      console.warn(`[showcaseCache] Revalidate request failed (${reason})`);
      return false;
    }
  },

  async invalidateProjectShowcases(
    projectIds: Iterable<string | null | undefined>
  ): Promise<boolean> {
    try {
      const uniqueIds = Array.from(
        new Set(
          Array.from(projectIds).filter((id): id is string => typeof id === 'string' && id.length > 0)
        )
      );
      if (uniqueIds.length === 0) {
        return true;
      }

      const [projects, slugRows] = await Promise.all([
        prisma.project.findMany({
          where: { id: { in: uniqueIds } },
          select: { showcaseSlug: true },
        }),
        prisma.projectSlug.findMany({
          where: { projectId: { in: uniqueIds } },
          select: { slug: true },
        }),
      ]);

      return await this.invalidateSlugs([
        ...projects.map((p) => p.showcaseSlug),
        ...slugRows.map((s) => s.slug),
      ]);
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.name : 'UnknownError';
      console.warn(`[showcaseCache] Failed to resolve projects for invalidation (${reason})`);
      return false;
    }
  },

  async invalidateUserProjectShowcases(userId: string): Promise<boolean> {
    try {
      if (!userId) {
        return true;
      }

      const memberships = await prisma.projectMember.findMany({
        where: { userId },
        select: { projectId: true },
      });

      if (memberships.length === 0) {
        return true;
      }

      return await this.invalidateProjectShowcases(memberships.map((m) => m.projectId));
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.name : 'UnknownError';
      console.warn(
        `[showcaseCache] Failed to resolve user projects for invalidation (${reason})`
      );
      return false;
    }
  },
};
