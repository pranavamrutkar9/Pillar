import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.js';
import { viewerAuth } from '../middleware/viewerAuth.js';
import { requireProjectMember, requireProjectViewer } from '../middleware/projectAuth.js';
import { moduleService } from '../services/module.service.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { errorResponse, successResponse } from '../lib/apiResponse.js';

const createModuleSchema = z.object({
  name: z.string().trim().min(1, 'Module name is required').max(120, 'Module name is too long'),
  description: z.string().trim().max(2000, 'Description is too long').optional().nullable(),
});

const updateModuleSchema = z.object({
  name: z.string().trim().min(1, 'Module name is required').max(120, 'Module name is too long').optional(),
  description: z.string().trim().max(2000, 'Description is too long').optional().nullable(),
});

const router = Router({ mergeParams: true });

router.get('/', viewerAuth, requireProjectViewer, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const modules = await moduleService.getModulesByProject(projectId);
  return successResponse(res, modules);
}));

router.post('/', requireAuth, requireProjectMember, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const actorId = req.user!.id;
  const parsed = createModuleSchema.safeParse(req.body);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join(', ');
    return errorResponse(res, message, 400);
  }
  const module = await moduleService.createModule(projectId, actorId, {
    name: parsed.data.name,
    description: parsed.data.description || undefined,
  });
  return successResponse(res, module, 201);
}));

router.get('/:moduleId', viewerAuth, requireProjectViewer, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const moduleId = req.params.moduleId as string;
  const module = await moduleService.getModuleById(moduleId, projectId);
  return successResponse(res, module);
}));

router.patch('/:moduleId', requireAuth, requireProjectMember, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const moduleId = req.params.moduleId as string;
  const actorId = req.user!.id;
  const parsed = updateModuleSchema.safeParse(req.body);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join(', ');
    return errorResponse(res, message, 400);
  }
  const module = await moduleService.updateModule(moduleId, projectId, actorId, {
    name: parsed.data.name,
    description: parsed.data.description === undefined ? undefined : (parsed.data.description || null),
  });
  return successResponse(res, module);
}));

router.delete('/:moduleId', requireAuth, requireProjectMember, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const moduleId = req.params.moduleId as string;
  const actorId = req.user!.id;
  await moduleService.deleteModule(moduleId, projectId, actorId);
  return successResponse(res, { success: true });
}));

router.get('/:moduleId/progress', viewerAuth, requireProjectViewer, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const moduleId = req.params.moduleId as string;
  const progress = await moduleService.getModuleProgress(moduleId, projectId);
  return successResponse(res, progress);
}));

export default router;
