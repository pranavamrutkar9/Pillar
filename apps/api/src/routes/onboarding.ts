import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireProjectMember } from '../middleware/projectAuth.js';
import { onboardingService } from '../services/onboarding/onboarding.service.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { successResponse } from '../lib/apiResponse.js';

const router = Router({ mergeParams: true });

// No viewerAuth anywhere on onboarding routes — share-link viewers are rejected.
router.use(requireAuth, requireProjectMember);

const userIdQuerySchema = z.object({
  userId: z.string().trim().min(1).optional(),
});

router.get(
  '/brief',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const callerId = req.user!.id;
    const { userId } = userIdQuerySchema.parse(req.query);
    const data = await onboardingService.getBrief(projectId, callerId, userId);
    return successResponse(res, data);
  })
);

router.post(
  '/brief/generate',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const callerId = req.user!.id;
    const { userId } = userIdQuerySchema.parse(req.query);
    const result = await onboardingService.generateBrief(projectId, callerId, userId);

    if (!result.ok) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: {
          message: result.message,
          retryAfterSeconds: result.retryAfterSeconds,
        },
      });
    }

    return successResponse(res, { brief: result.brief }, 202);
  })
);

router.post(
  '/brief/dismiss',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const callerId = req.user!.id;
    const result = await onboardingService.dismissBrief(projectId, callerId);
    return successResponse(res, result);
  })
);

router.post(
  '/issues/:issueId/claim',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const issueId = req.params.issueId as string;
    const callerId = req.user!.id;
    const result = await onboardingService.claimIssue(projectId, issueId, callerId);

    if (!result.ok) {
      return res.status(409).json({
        success: false,
        error: {
          message: result.message,
          code: result.code,
          reason: result.reason,
        },
      });
    }

    return successResponse(res, result);
  })
);

router.get(
  '/issues/:issueId/context',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const issueId = req.params.issueId as string;
    const viewerId = req.user!.id;
    const data = await onboardingService.getIssueContext(projectId, issueId, viewerId);
    return successResponse(res, data);
  })
);

router.post(
  '/issues/:issueId/context/gotchas',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const issueId = req.params.issueId as string;
    const viewerId = req.user!.id;
    const result = await onboardingService.refreshIssueGotchas(
      projectId,
      issueId,
      viewerId
    );

    if (!result.ok) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: {
          message: result.message,
          retryAfterSeconds: result.retryAfterSeconds,
        },
      });
    }

    return successResponse(res, {
      state: result.state,
      items: result.items,
      evidencePreview: result.evidencePreview,
      generatedAt: result.generatedAt,
      usedFallback: result.usedFallback,
      evidenceHash: result.evidenceHash,
    });
  })
);

export default router;
