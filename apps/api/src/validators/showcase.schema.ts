import { z } from 'zod';

const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;

export const httpsLiveDemoUrlSchema = z.preprocess(
  (val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed.length === 0 ? null : trimmed;
    }
    return val;
  },
  z
    .string()
    .max(500, 'Live demo URL must be at most 500 characters')
    .refine((val) => {
      try {
        const parsed = new URL(val);
        return (
          parsed.protocol === 'https:' &&
          parsed.username === '' &&
          parsed.password === '' &&
          Boolean(parsed.hostname)
        );
      } catch {
        return false;
      }
    }, 'Live demo URL must be a valid https:// URL without credentials')
    .nullable()
);

export const showcaseSummarySchema = z.preprocess(
  (val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed.length === 0 ? null : trimmed;
    }
    return val;
  },
  z
    .string()
    .max(500, 'Showcase summary must be at most 500 characters')
    .refine((val) => !CONTROL_CHARS_REGEX.test(val), 'Showcase summary cannot contain control characters')
    .nullable()
);

export const updateShowcaseSettingsSchema = z
  .object({
    isShowcasePublic: z.boolean().optional(),
    showcaseSlug: z.string().trim().min(1, 'Showcase slug cannot be empty').optional(),
    showcaseSummary: showcaseSummarySchema.optional(),
    liveDemoUrl: httpsLiveDemoUrlSchema.optional(),
    showRepositoryLink: z.boolean().optional(),
    showTeam: z.boolean().optional(),
    showMilestones: z.boolean().optional(),
    showRoadmap: z.boolean().optional(),
  })
  .strict();

export const renameShowcaseSlugSchema = z
  .object({
    slug: z.string().min(1, 'Slug is required'),
  })
  .strict();

export const updateMilestoneVisibilitySchema = z
  .object({
    isHidden: z.boolean(),
  })
  .strict();
