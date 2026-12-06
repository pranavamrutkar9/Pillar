import { ProfileProjectVisibility, ProjectShowcasePolicy } from '@prisma/client';
import { z } from 'zod';

const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;
const TECH_STACK_ITEM_REGEX = /^[A-Za-z0-9][A-Za-z0-9 .+#_-]*$/;

export const httpsAvatarUrlSchema = z
  .string()
  .trim()
  .max(500, 'Avatar URL must be at most 500 characters')
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Avatar URL must be a valid https:// URL')
  .nullable();

export const updateUserMeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name must be between 1 and 60 characters')
      .max(60, 'Name must be between 1 and 60 characters')
      .refine((val) => !CONTROL_CHARS_REGEX.test(val), 'Name cannot contain control characters')
      .optional(),
    avatarUrl: httpsAvatarUrlSchema.optional(),
  })
  .strict();

export const claimHandleSchema = z
  .object({
    username: z.string().min(1, 'Username is required'),
  })
  .strict();

export const updateProfileVisibilitySchema = z
  .object({
    isProfilePublic: z.boolean(),
  })
  .strict();

export const upsertProjectPrivacySchema = z
  .object({
    visibility: z.nativeEnum(ProfileProjectVisibility),
    showRole: z.boolean(),
    showIssues: z.boolean(),
    showAdrs: z.boolean(),
    showPullRequests: z.boolean(),
    showModules: z.boolean(),
    includeInHeatmap: z.boolean(),
  })
  .strict();

export const updateShowcasePolicySchema = z
  .object({
    showcasePolicy: z.nativeEnum(ProjectShowcasePolicy),
  })
  .strict();

export const techStackItemSchema = z
  .string()
  .trim()
  .min(1, 'Tech stack item cannot be empty')
  .max(30, 'Tech stack item must be at most 30 characters')
  .regex(
    TECH_STACK_ITEM_REGEX,
    'Tech stack item must start with an alphanumeric character and contain only letters, digits, spaces, or .+#_-'
  );

export const updateTechStackSchema = z
  .object({
    techStack: z
      .array(techStackItemSchema)
      .max(15, 'Tech stack can have at most 15 items')
      .transform((items) => {
        const seen = new Set<string>();
        const deduped: string[] = [];
        for (const item of items) {
          const key = item.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            deduped.push(item);
          }
        }
        return deduped;
      }),
  })
  .strict();

export const assignModuleOwnerSchema = z
  .object({
    ownerId: z.string().min(1).nullable(),
  })
  .strict();
