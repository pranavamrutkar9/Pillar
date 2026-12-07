import { prisma } from '../db/client.js';
import { env } from '../config/env.js';
import { isValidHandleFormat, normalizeUsername } from '../lib/username.js';

const REVALIDATE_TIMEOUT_MS = 2000;
const MAX_BATCH_SIZE = 100;

export function normalizeHandlesForInvalidation(
  names: Iterable<string | null | undefined>
): string[] {
  const unique = new Set<string>();
  for (const raw of names) {
    if (typeof raw !== 'string') {
      continue;
    }
    const normalized = normalizeUsername(raw);
    if (isValidHandleFormat(normalized)) {
      unique.add(normalized);
    }
  }
  return Array.from(unique);
}

export const profileCacheService = {
  /**
   * Immediately purges cached public profile & activity fetches on the Next.js server.
   * Never throws; failures are logged as a single warning without payload or secret.
   */
  async invalidateHandles(names: Iterable<string | null | undefined>): Promise<void> {
    try {
      const handles = normalizeHandlesForInvalidation(names);
      if (handles.length === 0) {
        return;
      }

      const secret =
        process.env.INTERNAL_API_SECRET !== undefined
          ? process.env.INTERNAL_API_SECRET
          : env.INTERNAL_API_SECRET;
      if (!secret) {
        console.warn('[profileCache] Skipping invalidation: INTERNAL_API_SECRET is not set');
        return;
      }

      const frontendUrl = (
        process.env.FRONTEND_URL !== undefined
          ? process.env.FRONTEND_URL
          : env.FRONTEND_URL || 'http://localhost:3000'
      ).replace(/\/+$/, '');
      const endpoint = `${frontendUrl}/api/revalidate/profile`;

      for (let i = 0; i < handles.length; i += MAX_BATCH_SIZE) {
        const batch = handles.slice(i, i + MAX_BATCH_SIZE);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-revalidate-secret': secret,
          },
          body: JSON.stringify({ usernames: batch }),
          signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
        });

        if (!res.ok) {
          console.warn(`[profileCache] Revalidate request failed with HTTP ${res.status}`);
        }
      }
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.name : 'UnknownError';
      console.warn(`[profileCache] Revalidate request failed (${reason})`);
    }
  },

  async invalidateUsers(userIds: Iterable<string | null | undefined>): Promise<void> {
    try {
      const uniqueIds = Array.from(
        new Set(
          Array.from(userIds).filter((id): id is string => typeof id === 'string' && id.length > 0)
        )
      );
      if (uniqueIds.length === 0) {
        return;
      }

      const users = await prisma.user.findMany({
        where: { id: { in: uniqueIds } },
        select: { username: true },
      });

      await this.invalidateHandles(users.map((u) => u.username));
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.name : 'UnknownError';
      console.warn(`[profileCache] Failed to resolve users for invalidation (${reason})`);
    }
  },

  async invalidateProjectMembers(projectId: string): Promise<void> {
    try {
      if (!projectId) {
        return;
      }

      const members = await prisma.projectMember.findMany({
        where: { projectId },
        select: {
          user: {
            select: { username: true },
          },
        },
      });

      await this.invalidateHandles(members.map((m) => m.user.username));
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.name : 'UnknownError';
      console.warn(`[profileCache] Failed to resolve project members for invalidation (${reason})`);
    }
  },
};
