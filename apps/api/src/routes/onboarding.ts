import { Router } from 'express';
import { z } from 'zod';
import { OnboardingEntityType } from '@prisma/client';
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

const telemetryBodySchema = z
  .object({
    entityType: z.nativeEnum(OnboardingEntityType),
    entityId: z.string().trim().min(1).max(120),
  })
  .strict();

// In-memory rate limit: 60 telemetry events/min per user (single-instance).
// Periodically evicts expired buckets so inactive users do not accumulate indefinitely.
const TELEMETRY_WINDOW_MS = 60_000;
const TELEMETRY_MAX_PER_MIN = 60;
const TELEMETRY_PRUNE_INTERVAL_MS = 5 * 60_000;
const TELEMETRY_PRUNE_SIZE_THRESHOLD = 500;
const telemetryRateBuckets = new Map<string, { count: number; windowStart: number }>();
let lastTelemetryPruneAt = 0;

export function pruneTelemetryRateBuckets(now: number = Date.now()): number {
  let removed = 0;
  for (const [key, bucket] of telemetryRateBuckets.entries()) {
    if (now - bucket.windowStart >= TELEMETRY_WINDOW_MS) {
      telemetryRateBuckets.delete(key);
      removed += 1;
    }
  }
  lastTelemetryPruneAt = now;
  return removed;
}

function checkTelemetryRateLimit(userId: string): boolean {
  const now = Date.now();
  if (
    telemetryRateBuckets.size > TELEMETRY_PRUNE_SIZE_THRESHOLD ||
    now - lastTelemetryPruneAt >= TELEMETRY_PRUNE_INTERVAL_MS
  ) {
    pruneTelemetryRateBuckets(now);
  }
  const bucket = telemetryRateBuckets.get(userId);
  if (!bucket || now - bucket.windowStart >= TELEMETRY_WINDOW_MS) {
    telemetryRateBuckets.set(userId, { count: 1, windowStart: now });
    return true;
  }
  if (bucket.count >= TELEMETRY_MAX_PER_MIN) {
    return false;
  }
  bucket.count += 1;
  return true;
}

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

router.post(
  '/telemetry',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const userId = req.user!.id;

    if (!checkTelemetryRateLimit(userId)) {
      return res.status(429).json({
        success: false,
        error: { message: 'Telemetry rate limit exceeded.' },
      });
    }

    const { entityType, entityId } = telemetryBodySchema.parse(req.body);
    await onboardingService.recordTelemetry(projectId, userId, entityType, entityId);
    return res.status(204).end();
  })
);

router.get(
  '/readiness',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const callerId = req.user!.id;
    const { userId } = userIdQuerySchema.parse(req.query);
    const data = await onboardingService.getReadiness(projectId, callerId, userId);
    return successResponse(res, data);
  })
);

router.post(
  '/readiness/generate',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const callerId = req.user!.id;
    const { userId } = userIdQuerySchema.parse(req.query);
    const result = await onboardingService.generateReadiness(projectId, callerId, userId);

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

    return successResponse(
      res,
      { status: result.status, version: result.version },
      202
    );
  })
);

router.get(
  '/team',
  asyncHandler(async (req, res) => {
    const projectId = req.params.projectId as string;
    const callerId = req.user!.id;
    const data = await onboardingService.getOnboardingTeam(projectId, callerId);
    return successResponse(res, data);
  })
);

export default router;
