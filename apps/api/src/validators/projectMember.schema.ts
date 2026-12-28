import { z } from 'zod';
import { ProjectRole } from '@prisma/client';

export const addProjectMemberSchema = z
  .object({
    userId: z.string().trim().min(1, 'userId is required'),
    role: z.nativeEnum(ProjectRole).optional(),
    assignedModuleId: z.string().trim().min(1).nullable().optional(),
    leadId: z.string().trim().min(1).nullable().optional(),
    onboardingEnabled: z.boolean().optional(),
  })
  .strict();

export const updateProjectMemberSchema = z
  .object({
    role: z.nativeEnum(ProjectRole).optional(),
    assignedModuleId: z.string().trim().min(1).nullable().optional(),
    leadId: z.string().trim().min(1).nullable().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.role !== undefined ||
      data.assignedModuleId !== undefined ||
      data.leadId !== undefined,
    { message: 'At least one field (role, assignedModuleId, leadId) must be provided' }
  );

export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;
export type UpdateProjectMemberInput = z.infer<typeof updateProjectMemberSchema>;
