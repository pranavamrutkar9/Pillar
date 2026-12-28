import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import {
  requireProjectAdmin,
  requireProjectMember,
} from '../middleware/projectAuth.js';
import { projectMemberService } from '../services/projectMember.service.js';
import {
  addProjectMemberSchema,
  updateProjectMemberSchema,
} from '../validators/projectMember.schema.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { successResponse } from '../lib/apiResponse.js';

const router = Router({ mergeParams: true });

router.get(
  '/',
  requireAuth,
  requireProjectMember,
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const members = await projectMemberService.listMembers(projectId);
    return successResponse(res, members);
  })
);

router.post(
  '/',
  requireAuth,
  requireProjectAdmin,
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const actorId = req.user!.id;
    const input = addProjectMemberSchema.parse(req.body);
    const member = await projectMemberService.addMember(projectId, actorId, input);
    return successResponse(res, member, 201);
  })
);

router.patch(
  '/:userId',
  requireAuth,
  requireProjectAdmin,
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const userId = req.params.userId as string;
    const actorId = req.user!.id;
    const input = updateProjectMemberSchema.parse(req.body);
    const member = await projectMemberService.updateMember(
      projectId,
      userId,
      actorId,
      input
    );
    return successResponse(res, member);
  })
);

router.delete(
  '/:userId',
  requireAuth,
  requireProjectAdmin,
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const userId = req.params.userId as string;
    const actorId = req.user!.id;
    const result = await projectMemberService.removeMember(
      projectId,
      userId,
      actorId
    );
    return successResponse(res, result);
  })
);

export default router;
