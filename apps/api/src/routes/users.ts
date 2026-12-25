import { ProfileProjectVisibility } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../db/client.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { errorResponse, successResponse } from '../lib/apiResponse.js';
import {
  hasValidHandle,
  MAX_HANDLE_RENAMES_PER_WINDOW,
  planRename,
  validateUsername,
} from '../lib/username.js';
import {
  allowedVisibilitiesForPolicy,
  resolveEffectiveVisibility,
} from '../services/profilePrivacy.service.js';
import {
  claimHandleSchema,
  updateProfileVisibilitySchema,
  updateUserMeSchema,
  upsertProjectPrivacySchema,
} from '../validators/profile.schema.js';
import { profileCacheService } from '../services/profileCache.service.js';
import { showcaseCacheService } from '../services/showcaseCache.service.js';

const router = Router();
const noop = () => {};

const USER_ME_SELECT = {
  id: true,
  email: true,
  name: true,
  username: true,
  avatarUrl: true,
  githubUsername: true,
  isProfilePublic: true,
  createdAt: true,
  usernameRedirects: {
    select: {
      previousUsername: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' as const },
  },
  _count: {
    select: {
      workspaceMembers: true,
      projectMembers: true,
      issuesAssigned: true,
      issuesCreated: true,
      comments: true,
    },
  },
} as const;

const DEFAULT_PRIVACY_SETTINGS = {
  visibility: ProfileProjectVisibility.PRIVATE,
  showRole: false,
  showIssues: false,
  showAdrs: false,
  showPullRequests: false,
  showModules: false,
  includeInHeatmap: false,
};

const RENAME_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

async function countRecentRenames(
  db: Pick<typeof prisma, 'event'>,
  userId: string
): Promise<number> {
  const windowStart = new Date(Date.now() - RENAME_WINDOW_MS);
  return db.event.count({
    where: {
      actorId: userId,
      eventType: 'user.handle_changed',
      createdAt: { gte: windowStart },
    },
  });
}

function formatUserMe<
  T extends {
    username: string | null;
    usernameRedirects?: Array<{ previousUsername: string; createdAt: Date }>;
  },
>(user: T, recentRenameCount: number) {
  const { usernameRedirects = [], ...rest } = user;

  return {
    ...rest,
    hasValidHandle: hasValidHandle(user.username),
    handleChangesRemaining: Math.max(0, MAX_HANDLE_RENAMES_PER_WINDOW - recentRenameCount),
    previousHandles: usernameRedirects.map((r) => r.previousUsername),
  };
}

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const [user, recentRenameCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: USER_ME_SELECT,
    }),
    countRecentRenames(prisma, userId),
  ]);

  if (!user) {
    throw Object.assign(new Error('User not found'), { name: 'NotFoundError' });
  }

  return successResponse(res, formatUserMe(user, recentRenameCount));
}));

router.patch('/me', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const parsed = updateUserMeSchema.parse(req.body);

  const dataToUpdate: { name?: string; avatarUrl?: string | null } = {};
  if (parsed.name !== undefined) dataToUpdate.name = parsed.name;
  if (parsed.avatarUrl !== undefined) dataToUpdate.avatarUrl = parsed.avatarUrl;

  if (Object.keys(dataToUpdate).length === 0) {
    const [user, recentRenameCount] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: USER_ME_SELECT,
      }),
      countRecentRenames(prisma, userId),
    ]);
    return successResponse(res, formatUserMe(user, recentRenameCount));
  }

  const existing = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { name: true, avatarUrl: true },
  });

  const [user, recentRenameCount] = await Promise.all([
    prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
      select: USER_ME_SELECT,
    }),
    countRecentRenames(prisma, userId),
  ]);

  if (existing.name !== user.name || existing.avatarUrl !== user.avatarUrl) {
    void profileCacheService.invalidateHandles([user.username]).catch(noop);
    void showcaseCacheService.invalidateUserProjectShowcases(userId).catch(noop);
  }

  return successResponse(res, formatUserMe(user, recentRenameCount));
}));

router.post('/me/handle', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { username } = claimHandleSchema.parse(req.body);

  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true },
  });
  if (!currentUser) {
    throw Object.assign(new Error('User not found'), { name: 'NotFoundError' });
  }

  if (hasValidHandle(currentUser.username)) {
    return errorResponse(res, 'Handle already claimed', 409);
  }

  const validation = validateUsername(username);
  if (!validation.valid) {
    return errorResponse(res, validation.error || 'Invalid username', 400);
  }

  const normalized = validation.normalized;

  const [existingUser, existingRedirect] = await Promise.all([
    prisma.user.findFirst({
      where: {
        username: { equals: normalized, mode: 'insensitive' },
        NOT: { id: userId },
      },
      select: { id: true },
    }),
    prisma.usernameRedirect.findFirst({
      where: {
        previousUsername: { equals: normalized, mode: 'insensitive' },
      },
      select: { id: true },
    }),
  ]);

  if (existingUser || existingRedirect) {
    return errorResponse(res, 'Handle is already taken', 409);
  }

  try {
    const [updated, recentRenameCount] = await Promise.all([
      prisma.user.update({
        where: { id: userId },
        data: { username: normalized },
        select: USER_ME_SELECT,
      }),
      countRecentRenames(prisma, userId),
    ]);
    void profileCacheService
    .invalidateHandles([
      updated.username,
      ...updated.usernameRedirects.map((r) => r.previousUsername),
    ])
    .catch(noop);
    void showcaseCacheService.invalidateUserProjectShowcases(userId).catch(noop);
    return successResponse(res, formatUserMe(updated, recentRenameCount));
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return errorResponse(res, 'Handle is already taken', 409);
    }
    throw err;
  }
}));

router.patch('/me/handle', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { username } = claimHandleSchema.parse(req.body);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const [currentUser, recentRenameCount] = await Promise.all([
        tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            username: true,
            usernameRedirects: {
              select: { id: true, previousUsername: true },
            },
          },
        }),
        countRecentRenames(tx, userId),
      ]);

      if (!currentUser) {
        throw Object.assign(new Error('User not found'), { name: 'NotFoundError' });
      }

      if (!hasValidHandle(currentUser.username) || !currentUser.username) {
        return {
          ok: false as const,
          status: 400,
          message: 'Claim your initial handle before renaming',
        };
      }

      const ownRedirects = currentUser.usernameRedirects;

      const plan = planRename(currentUser.username, username, ownRedirects, recentRenameCount);
      if (!plan.ok) {
        return {
          ok: false as const,
          status: plan.status,
          message: plan.error,
        };
      }

      if (plan.kind === 'noop') {
        const current = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: USER_ME_SELECT,
        });
        return {
          ok: true as const,
          kind: 'noop' as const,
          oldHandle: currentUser.username,
          recentRenameCount,
          previousHandles: current.usernameRedirects.map((r) => r.previousUsername),
          user: current,
        };
      }

      const [existingUser, existingOtherRedirect] = await Promise.all([
        tx.user.findFirst({
          where: {
            username: { equals: plan.normalized, mode: 'insensitive' },
            NOT: { id: userId },
          },
          select: { id: true },
        }),
        tx.usernameRedirect.findFirst({
          where: {
            previousUsername: { equals: plan.normalized, mode: 'insensitive' },
            NOT: { userId },
          },
          select: { id: true },
        }),
      ]);

      if (existingUser || existingOtherRedirect) {
        return {
          ok: false as const,
          status: 409,
          message: 'Handle is already taken',
        };
      }

      if (plan.deleteRedirectId) {
        await tx.usernameRedirect.delete({
          where: { id: plan.deleteRedirectId },
        });
      }

      if (plan.createRedirectFor) {
        await tx.usernameRedirect.create({
          data: {
            userId,
            previousUsername: plan.createRedirectFor,
          },
        });
      }

      if (plan.kind === 'rename') {
        await tx.event.create({
          data: {
            eventType: 'user.handle_changed',
            actorId: userId,
            workspaceId: null,
            projectId: null,
            payload: {
              from: currentUser.username,
              to: plan.normalized,
            },
          },
        });
      }

      const updated = await tx.user.update({
        where: { id: userId },
        data: { username: plan.normalized },
        select: USER_ME_SELECT,
      });

      const nextRecentRenameCount =
        plan.kind === 'rename' ? recentRenameCount + 1 : recentRenameCount;

      return {
        ok: true as const,
        kind: plan.kind,
        oldHandle: currentUser.username,
        recentRenameCount: nextRecentRenameCount,
        previousHandles: updated.usernameRedirects.map((r) => r.previousUsername),
        user: updated,
      };
    }, { maxWait: 15000, timeout: 45000 });

    if (!outcome.ok) {
      return errorResponse(res, outcome.message, outcome.status);
    }

    if (outcome.kind !== 'noop') {
      void profileCacheService
        .invalidateHandles([
          outcome.oldHandle,
          outcome.user.username,
          ...outcome.previousHandles,
        ])
        .catch(noop);
      void showcaseCacheService.invalidateUserProjectShowcases(userId).catch(noop);
    }

    return successResponse(res, formatUserMe(outcome.user, outcome.recentRenameCount));
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return errorResponse(res, 'Handle is already taken', 409);
    }
    throw err;
  }
}));

router.patch('/me/profile-visibility', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { isProfilePublic } = updateProfileVisibilitySchema.parse(req.body);

  if (isProfilePublic) {
    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    if (!currentUser) {
      throw Object.assign(new Error('User not found'), { name: 'NotFoundError' });
    }
    if (!hasValidHandle(currentUser.username)) {
      return errorResponse(res, 'Claim a valid handle before making your profile public', 400);
    }
  }

  const [updated, recentRenameCount] = await Promise.all([
    prisma.user.update({
      where: { id: userId },
      data: { isProfilePublic },
      select: USER_ME_SELECT,
    }),
    countRecentRenames(prisma, userId),
  ]);

  void profileCacheService
    .invalidateHandles([
      updated.username,
      ...updated.usernameRedirects.map((r) => r.previousUsername),
    ])
    .catch(noop);

  if (!isProfilePublic) {
    await showcaseCacheService.invalidateUserProjectShowcases(userId);
  } else {
    void showcaseCacheService.invalidateUserProjectShowcases(userId).catch(noop);
  }

  return successResponse(res, formatUserMe(updated, recentRenameCount));
}));

router.get('/me/privacy', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const [memberships, workspaceMemberships, savedRows] = await Promise.all([
    prisma.projectMember.findMany({
      where: { userId },
      select: {
        role: true,
        project: {
          select: {
            id: true,
            workspaceId: true,
            name: true,
            slug: true,
            showcasePolicy: true,
            createdAt: true,
          },
        },
      },
      orderBy: { project: { createdAt: 'asc' } },
    }),
    prisma.workspaceMember.findMany({
      where: { userId },
      select: {
        workspaceId: true,
        role: true,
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
  ]);

  const savedByProjectId = new Map(savedRows.map((row) => [row.projectId, row]));
  const workspaceRoleById = new Map(
    workspaceMemberships.map((wm) => [wm.workspaceId, wm.role])
  );

  const items = memberships.map(({ role: projectRole, project }) => {
    const saved = savedByProjectId.get(project.id) ?? DEFAULT_PRIVACY_SETTINGS;
    const workspaceRole = workspaceRoleById.get(project.workspaceId);
    const isWorkspaceAdmin = workspaceRole === 'ADMIN';
    const isProjectAdmin = projectRole === 'ADMIN' || isWorkspaceAdmin;
    return {
      projectId: project.id,
      workspaceId: project.workspaceId,
      isWorkspaceAdmin,
      isProjectAdmin,
      name: project.name,
      slug: project.slug,
      showcasePolicy: project.showcasePolicy,
      visibility: saved.visibility,
      showRole: saved.showRole,
      showIssues: saved.showIssues,
      showAdrs: saved.showAdrs,
      showPullRequests: saved.showPullRequests,
      showModules: saved.showModules,
      includeInHeatmap: saved.includeInHeatmap,
      effectiveVisibility: resolveEffectiveVisibility(project.showcasePolicy, saved.visibility),
      allowedVisibilities: allowedVisibilitiesForPolicy(project.showcasePolicy),
    };
  });

  return successResponse(res, items);
}));

router.put('/me/privacy/:projectId', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const projectId = req.params.projectId as string;
  const body = upsertProjectPrivacySchema.parse(req.body);

  const membership = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: { projectId, userId },
    },
    select: {
      project: {
        select: {
          id: true,
          showcasePolicy: true,
        },
      },
    },
  });

  if (!membership) {
    throw Object.assign(new Error('Project not found'), { name: 'NotFoundError' });
  }

  const allowed = allowedVisibilitiesForPolicy(membership.project.showcasePolicy);
  if (!allowed.includes(body.visibility)) {
    return errorResponse(
      res,
      `Visibility ${body.visibility} is not allowed under showcase policy ${membership.project.showcasePolicy}`,
      400
    );
  }

  const upserted = await prisma.userProjectPrivacy.upsert({
    where: {
      userId_projectId: { userId, projectId },
    },
    create: {
      userId,
      projectId,
      ...body,
    },
    update: {
      ...body,
    },
  });

  void profileCacheService.invalidateUsers([userId]).catch(noop);
  if (body.visibility !== ProfileProjectVisibility.PUBLIC || !body.showRole) {
    await showcaseCacheService.invalidateProjectShowcases([projectId]);
  } else {
    void showcaseCacheService.invalidateProjectShowcases([projectId]).catch(noop);
  }

  return successResponse(res, upserted);
}));

export default router;
