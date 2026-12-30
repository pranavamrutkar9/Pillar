import { ProjectShowcasePolicy, ProjectSlugKind } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../db/client.js';
import { lockProjectRow } from '../lib/dbLocks.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireProjectViewer, requireProjectAdmin } from '../middleware/projectAuth.js';
import { projectService } from '../services/project.service.js';
import { eventService } from '../services/event.service.js';
import { showcaseCacheService } from '../services/showcaseCache.service.js';
import { updateTechStackSchema } from '../validators/profile.schema.js';
import { updateAiSettingsSchema } from '../validators/project.schema.js';
import {
  renameShowcaseSlugSchema,
  updateMilestoneVisibilitySchema,
  updateShowcaseSettingsSchema,
} from '../validators/showcase.schema.js';
import {
  MAX_SLUG_RENAMES_PER_WINDOW,
  normalizeProjectSlug,
  planProjectSlugRename,
  validateProjectSlug,
} from '../lib/projectSlug.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { errorResponse, successResponse } from '../lib/apiResponse.js';

const router = Router({ mergeParams: true });

const SLUG_RENAME_WINDOW_DAYS = 30;
const noop = () => {};

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

async function countRecentSlugRenames(
  db: Pick<typeof prisma, 'event'>,
  projectId: string
): Promise<number> {
  const windowStart = new Date(Date.now() - SLUG_RENAME_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return db.event.count({
    where: {
      projectId,
      eventType: 'project.slug_changed',
      createdAt: { gte: windowStart },
    },
  });
}

import { viewerAuth } from '../middleware/viewerAuth.js';

router.get('/:projectId', viewerAuth, requireProjectViewer, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const project = await projectService.getProjectById(projectId);
  
  if (!project) {
    throw Object.assign(new Error('Project not found'), { name: 'NotFoundError' });
  }

  return successResponse(res, project);
}));

router.get('/:projectId/pull-requests', viewerAuth, requireProjectViewer, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const prs = await projectService.getPullRequests(projectId);
  return successResponse(res, prs);
}));

router.put('/:projectId/github', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const data = req.body;
  const project = await projectService.updateGithubSettings(projectId, data);
  return successResponse(res, project);
}));

router.post('/:projectId/github/sync', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  await projectService.triggerGithubSync(projectId);
  return successResponse(res, { success: true });
}));

router.put('/:projectId/tech-stack', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const { techStack } = updateTechStackSchema.parse(req.body);
  const project = await projectService.updateTechStack(projectId, techStack);
  return successResponse(res, project);
}));

router.patch('/:projectId/ai-settings', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const { aiAssistEnabled } = updateAiSettingsSchema.parse(req.body);
  const project = await projectService.updateAiSettings(projectId, aiAssistEnabled);
  return successResponse(res, project);
}));

router.get('/:projectId/showcase-settings', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;

  const [project, redirects, recentRenameCount] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        showcasePolicy: true,
        showcaseSlug: true,
        isShowcasePublic: true,
        showcaseSummary: true,
        liveDemoUrl: true,
        showRepositoryLink: true,
        showTeam: true,
        showMilestones: true,
        showRoadmap: true,
      },
    }),
    prisma.projectSlug.findMany({
      where: { projectId, kind: ProjectSlugKind.REDIRECT },
      orderBy: { createdAt: 'desc' },
      select: { slug: true },
    }),
    countRecentSlugRenames(prisma, projectId),
  ]);

  if (!project) {
    throw Object.assign(new Error('Project not found'), { name: 'NotFoundError' });
  }

  return successResponse(res, {
    ...project,
    previousSlugs: redirects.map((r) => r.slug),
    slugChangesRemaining: Math.max(0, MAX_SLUG_RENAMES_PER_WINDOW - recentRenameCount),
  });
}));

router.patch('/:projectId/showcase-settings', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const actorId = req.user!.id;
  const body = updateShowcaseSettingsSchema.parse(req.body);

  let outcome:
    | { ok: false; status: number; message: string }
    | {
        ok: true;
        workspaceId: string;
        wasPublic: boolean;
        project: {
          id: string;
          showcasePolicy: ProjectShowcasePolicy;
          showcaseSlug: string | null;
          isShowcasePublic: boolean;
          showcaseSummary: string | null;
          liveDemoUrl: string | null;
          showRepositoryLink: boolean;
          showTeam: boolean;
          showMilestones: boolean;
          showRoadmap: boolean;
        };
      };

  try {
    outcome = await prisma.$transaction(async (tx) => {
      await lockProjectRow(tx, projectId);

      const existing = await tx.project.findUnique({
        where: { id: projectId },
        select: {
          id: true,
          workspaceId: true,
          showcasePolicy: true,
          showcaseSlug: true,
          isShowcasePublic: true,
        },
      });

      if (!existing) {
        throw Object.assign(new Error('Project not found'), { name: 'NotFoundError' });
      }

      const nextIsPublic = body.isShowcasePublic ?? existing.isShowcasePublic;

      if (nextIsPublic && existing.showcasePolicy !== ProjectShowcasePolicy.PUBLIC_ALLOWED) {
        return {
          ok: false as const,
          status: 400,
          message: 'Workspace showcase policy must be PUBLIC_ALLOWED to publish',
        };
      }

      let initialSlugToAssign: string | undefined;

      if (!existing.showcaseSlug) {
        if (body.showcaseSlug !== undefined && !nextIsPublic) {
          return {
            ok: false as const,
            status: 400,
            message: 'Showcase slug can only be claimed when publishing the showcase',
          };
        }

        if (nextIsPublic) {
          if (!body.showcaseSlug) {
            return {
              ok: false as const,
              status: 400,
              message: 'Showcase slug is required when publishing for the first time',
            };
          }

          const validation = validateProjectSlug(body.showcaseSlug);
          if (!validation.valid) {
            return {
              ok: false as const,
              status: 400,
              message: validation.error || 'Invalid showcase slug',
            };
          }

          const taken = await tx.projectSlug.findUnique({
            where: { slug: validation.normalized },
            select: { id: true },
          });
          if (taken) {
            return {
              ok: false as const,
              status: 409,
              message: 'Showcase slug is already taken',
            };
          }

          await tx.projectSlug.create({
            data: {
              projectId,
              slug: validation.normalized,
              kind: ProjectSlugKind.ACTIVE,
            },
          });
          initialSlugToAssign = validation.normalized;
        }
      } else if (
        body.showcaseSlug !== undefined &&
        normalizeProjectSlug(body.showcaseSlug) !== existing.showcaseSlug
      ) {
        return {
          ok: false as const,
          status: 400,
          message: 'Use PATCH /showcase-slug to rename an existing showcase slug',
        };
      }

      const updated = await tx.project.update({
        where: { id: projectId },
        data: {
          ...(body.isShowcasePublic !== undefined ? { isShowcasePublic: body.isShowcasePublic } : {}),
          ...(initialSlugToAssign !== undefined ? { showcaseSlug: initialSlugToAssign } : {}),
          ...(body.showcaseSummary !== undefined ? { showcaseSummary: body.showcaseSummary } : {}),
          ...(body.liveDemoUrl !== undefined ? { liveDemoUrl: body.liveDemoUrl } : {}),
          ...(body.showRepositoryLink !== undefined ? { showRepositoryLink: body.showRepositoryLink } : {}),
          ...(body.showTeam !== undefined ? { showTeam: body.showTeam } : {}),
          ...(body.showMilestones !== undefined ? { showMilestones: body.showMilestones } : {}),
          ...(body.showRoadmap !== undefined ? { showRoadmap: body.showRoadmap } : {}),
        },
        select: {
          id: true,
          showcasePolicy: true,
          showcaseSlug: true,
          isShowcasePublic: true,
          showcaseSummary: true,
          liveDemoUrl: true,
          showRepositoryLink: true,
          showTeam: true,
          showMilestones: true,
          showRoadmap: true,
        },
      });

      return {
        ok: true as const,
        workspaceId: existing.workspaceId,
        wasPublic: existing.isShowcasePublic,
        project: updated,
      };
    }, { maxWait: 10000, timeout: 25000 });
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return errorResponse(res, 'Showcase slug is already taken', 409);
    }
    throw err;
  }

  if (!outcome.ok) {
    return errorResponse(res, outcome.message, outcome.status);
  }

  const { wasPublic, workspaceId, project } = outcome;
  const publishedNow = !wasPublic && project.isShowcasePublic;
  const unpublishedNow = wasPublic && !project.isShowcasePublic;

  let cachePurged = true;
  if (unpublishedNow || project.isShowcasePublic || publishedNow) {
    cachePurged = await showcaseCacheService.invalidateProjectShowcases([projectId]);
  }

  try {
    if (publishedNow) {
      await eventService.emit(
        'project.showcase_published',
        { projectId, showcaseSlug: project.showcaseSlug },
        { workspaceId, projectId, actorId }
      );
    } else if (unpublishedNow) {
      await eventService.emit(
        'project.showcase_unpublished',
        { projectId, showcaseSlug: project.showcaseSlug },
        { workspaceId, projectId, actorId }
      );
    }
  } catch (err) {
    console.error('[project] Failed to emit showcase visibility event:', err);
  }

  return successResponse(res, { ...project, cachePurged });
}));

router.patch('/:projectId/showcase-slug', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const actorId = req.user!.id;
  const { slug } = renameShowcaseSlugSchema.parse(req.body);

  let outcome:
    | { ok: false; status: number; message: string }
    | {
        ok: true;
        kind: 'noop' | 'caseOnly' | 'rename';
        showcaseSlug: string;
        previousSlugs: string[];
        slugChangesRemaining: number;
      };

  try {
    outcome = await prisma.$transaction(async (tx) => {
      await lockProjectRow(tx, projectId);

      const [existing, ownRedirects, recentRenameCount] = await Promise.all([
        tx.project.findUnique({
          where: { id: projectId },
          select: {
            id: true,
            workspaceId: true,
            showcaseSlug: true,
          },
        }),
        tx.projectSlug.findMany({
          where: { projectId, kind: ProjectSlugKind.REDIRECT },
          orderBy: { createdAt: 'desc' },
          select: { id: true, slug: true },
        }),
        countRecentSlugRenames(tx, projectId),
      ]);

      if (!existing) {
        throw Object.assign(new Error('Project not found'), { name: 'NotFoundError' });
      }

      if (!existing.showcaseSlug) {
        return {
          ok: false as const,
          status: 400,
          message: 'Claim an initial slug when publishing before renaming',
        };
      }

      const plan = planProjectSlugRename(
        existing.showcaseSlug,
        slug,
        ownRedirects,
        recentRenameCount
      );

      if (!plan.ok) {
        return {
          ok: false as const,
          status: plan.status,
          message: plan.error,
        };
      }

      if (plan.kind === 'noop' || plan.kind === 'caseOnly') {
        return {
          ok: true as const,
          kind: plan.kind,
          showcaseSlug: existing.showcaseSlug,
          previousSlugs: ownRedirects.map((r) => r.slug),
          slugChangesRemaining: Math.max(0, MAX_SLUG_RENAMES_PER_WINDOW - recentRenameCount),
        };
      }

      const conflictingSlug = await tx.projectSlug.findUnique({
        where: { slug: plan.normalized },
        select: { id: true, projectId: true },
      });

      if (conflictingSlug && conflictingSlug.projectId !== projectId) {
        return {
          ok: false as const,
          status: 409,
          message: 'Showcase slug is already taken',
        };
      }

      await tx.projectSlug.updateMany({
        where: { projectId, kind: ProjectSlugKind.ACTIVE },
        data: { kind: ProjectSlugKind.REDIRECT },
      });

      if (plan.reclaimRedirectId) {
        await tx.projectSlug.update({
          where: { id: plan.reclaimRedirectId },
          data: { kind: ProjectSlugKind.ACTIVE },
        });
      } else {
        await tx.projectSlug.create({
          data: {
            projectId,
            slug: plan.normalized,
            kind: ProjectSlugKind.ACTIVE,
          },
        });
      }

      await tx.event.create({
        data: {
          eventType: 'project.slug_changed',
          actorId,
          workspaceId: existing.workspaceId,
          projectId,
          payload: {
            from: existing.showcaseSlug,
            to: plan.normalized,
          },
        },
      });

      const updatedProject = await tx.project.update({
        where: { id: projectId },
        data: { showcaseSlug: plan.normalized },
        select: { showcaseSlug: true },
      });

      const updatedRedirects = await tx.projectSlug.findMany({
        where: { projectId, kind: ProjectSlugKind.REDIRECT },
        orderBy: { createdAt: 'desc' },
        select: { slug: true },
      });

      return {
        ok: true as const,
        kind: 'rename' as const,
        showcaseSlug: updatedProject.showcaseSlug!,
        previousSlugs: updatedRedirects.map((r) => r.slug),
        slugChangesRemaining: Math.max(
          0,
          MAX_SLUG_RENAMES_PER_WINDOW - (recentRenameCount + 1)
        ),
      };
    }, { maxWait: 10000, timeout: 25000 });
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return errorResponse(res, 'Showcase slug is already taken', 409);
    }
    throw err;
  }

  if (!outcome.ok) {
    return errorResponse(res, outcome.message, outcome.status);
  }

  let cachePurged = true;
  if (outcome.kind === 'rename') {
    cachePurged = await showcaseCacheService.invalidateProjectShowcases([projectId]);
  }

  return successResponse(res, {
    showcaseSlug: outcome.showcaseSlug,
    previousSlugs: outcome.previousSlugs,
    slugChangesRemaining: outcome.slugChangesRemaining,
    cachePurged,
  });
}));

router.get('/:projectId/milestones', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;

  const milestones = await prisma.projectMilestone.findMany({
    where: { projectId },
    orderBy: [{ shippedAt: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      title: true,
      shippedAt: true,
      shippedIssuesCount: true,
      isHidden: true,
    },
  });

  return successResponse(res, milestones);
}));

router.patch('/:projectId/milestones/:milestoneId', requireAuth, requireProjectAdmin, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const milestoneId = req.params.milestoneId as string;
  const { isHidden } = updateMilestoneVisibilitySchema.parse(req.body);

  const existing = await prisma.projectMilestone.findUnique({
    where: { id: milestoneId },
    select: { id: true, projectId: true, isHidden: true },
  });

  if (!existing || existing.projectId !== projectId) {
    throw Object.assign(new Error('Milestone not found'), { name: 'NotFoundError' });
  }

  const updated = await prisma.projectMilestone.update({
    where: { id: milestoneId },
    data: { isHidden },
    select: {
      id: true,
      title: true,
      shippedIssuesCount: true,
      shippedAt: true,
      isHidden: true,
    },
  });

  let cachePurged = true;
  if (isHidden && !existing.isHidden) {
    cachePurged = await showcaseCacheService.invalidateProjectShowcases([projectId]);
  } else if (existing.isHidden !== isHidden) {
    void showcaseCacheService.invalidateProjectShowcases([projectId]).catch(noop);
  }

  return successResponse(res, { ...updated, cachePurged });
}));

export default router;
