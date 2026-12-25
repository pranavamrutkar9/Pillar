import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../lib/asyncHandler.js';
import { errorResponse, successResponse } from '../lib/apiResponse.js';
import { hasValidInternalSecret } from '../lib/internalSecret.js';
import { profileService } from '../services/profile.service.js';

const router = Router();

const profilesRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => hasValidInternalSecret(req),
  handler: (_req, res) => {
    return errorResponse(res, 'Too many requests, please try again later.', 429);
  },
});

router.use(profilesRateLimiter);

router.get(
  '/:username',
  asyncHandler(async (req, res) => {
    const username = req.params.username as string;
    const profile = await profileService.getPublicProfile(username);

    if (!profile) {
      throw Object.assign(new Error('Profile not found'), { name: 'NotFoundError' });
    }

    return successResponse(res, profile);
  })
);

router.get(
  '/:username/activity',
  asyncHandler(async (req, res) => {
    const username = req.params.username as string;
    let parsedYear: number | undefined;

    if (req.query.year !== undefined) {
      const rawYear = String(req.query.year).trim();
      if (!/^\d{4}$/.test(rawYear)) {
        return errorResponse(res, 'Invalid year query parameter', 400);
      }
      parsedYear = Number(rawYear);
    }

    const activity = await profileService.getPublicActivity(username, parsedYear);

    if (!activity) {
      throw Object.assign(new Error('Profile not found'), { name: 'NotFoundError' });
    }

    return successResponse(res, activity);
  })
);

export default router;
