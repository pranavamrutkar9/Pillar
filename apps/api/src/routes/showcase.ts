import { ProjectSlugKind } from '@prisma/client';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../db/client.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { errorResponse, successResponse } from '../lib/apiResponse.js';
import { hasValidInternalSecret } from '../lib/internalSecret.js';
import {
  isValidProjectSlugFormat,
  normalizeProjectSlug,
  RESERVED_PROJECT_SLUGS,
} from '../lib/projectSlug.js';
import { requireAuth } from '../middleware/requireAuth.js';
import {
  isProjectShowcaseAccessible,
  projectShowcaseService,
} from '../services/projectShowcase.service.js';

const router = Router();

const showcaseReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => hasValidInternalSecret(req),
  handler: (_req, res) => {
    return errorResponse(res, 'Too many requests, please try again later.', 429);
  },
});

const followMutationLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || 'anonymous',
  validate: { keyGeneratorIpFallback: false },
  handler: (_req, res) => {
    return errorResponse(res, 'Too many follow requests, please try again later.', 429);
  },
});

async function resolveActivePublicProjectId(rawSlug: string): Promise<string | null> {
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

  if (
    !entry ||
    entry.kind !== ProjectSlugKind.ACTIVE ||
    !entry.project ||
    !isProjectShowcaseAccessible(entry.project)
  ) {
    return null;
  }

  return entry.projectId;
}

router.get(
  '/projects/sitemap',
  showcaseReadLimiter,
  asyncHandler(async (req, res) => {
    if (!hasValidInternalSecret(req)) {
      return errorResponse(res, 'Unauthorized', 401);
    }

    const projects = await projectShowcaseService.getPublicShowcaseSlugs();
    return successResponse(res, { projects });
  })
);

router.get(
  '/projects/:slug',
  showcaseReadLimiter,
  asyncHandler(async (req, res) => {
    const slug = req.params.slug as string;
    const showcase = await projectShowcaseService.getPublicShowcase(slug);

    if (!showcase) {
      throw Object.assign(new Error('Project showcase not found'), { name: 'NotFoundError' });
    }

    return successResponse(res, showcase);
  })
);

router.get(
  '/projects/:slug/follow',
  showcaseReadLimiter,
  requireAuth,
  asyncHandler(async (req, res) => {
    const slug = req.params.slug as string;
    const userId = req.user!.id;

    const projectId = await resolveActivePublicProjectId(slug);
    if (!projectId) {
      throw Object.assign(new Error('Project showcase not found'), { name: 'NotFoundError' });
    }

    const [follow, followerCount] = await Promise.all([
      prisma.projectFollow.findUnique({
        where: { projectId_userId: { projectId, userId } },
        select: { id: true },
      }),
      prisma.projectFollow.count({ where: { projectId } }),
    ]);

    return successResponse(res, {
      isFollowing: Boolean(follow),
      followerCount,
    });
  })
);

router.post(
  '/projects/:slug/follow',
  requireAuth,
  followMutationLimiter,
  asyncHandler(async (req, res) => {
    const slug = req.params.slug as string;
    const userId = req.user!.id;

    const projectId = await resolveActivePublicProjectId(slug);
    if (!projectId) {
      throw Object.assign(new Error('Project showcase not found'), { name: 'NotFoundError' });
    }

    await prisma.projectFollow.createMany({
      data: [{ projectId, userId }],
      skipDuplicates: true,
    });

    const followerCount = await prisma.projectFollow.count({ where: { projectId } });

    return successResponse(res, {
      isFollowing: true,
      followerCount,
    });
  })
);

router.delete(
  '/projects/:slug/follow',
  requireAuth,
  followMutationLimiter,
  asyncHandler(async (req, res) => {
    const slug = req.params.slug as string;
    const userId = req.user!.id;

    const projectId = await resolveActivePublicProjectId(slug);
    if (!projectId) {
      throw Object.assign(new Error('Project showcase not found'), { name: 'NotFoundError' });
    }

    await prisma.projectFollow.deleteMany({
      where: { projectId, userId },
    });

    const followerCount = await prisma.projectFollow.count({ where: { projectId } });

    return successResponse(res, {
      isFollowing: false,
      followerCount,
    });
  })
);

export default router;
