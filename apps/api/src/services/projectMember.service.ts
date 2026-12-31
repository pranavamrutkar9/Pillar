import {
  NotificationType,
  OnboardingArtifactStatus,
  OnboardingJobKind,
  Prisma,
  ProjectRole,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import { lockProjectRow } from '../lib/dbLocks.js';
import { eventService } from './event.service.js';
import { cancelJobsFor, enqueueJob } from './onboarding/dispatch/generationQueue.js';
import { resolveLead } from './onboarding/readinessScheduler.js';
import type {
  AddProjectMemberInput,
  UpdateProjectMemberInput,
} from '../validators/projectMember.schema.js';

export const PROJECT_MEMBER_EVENTS = {
  JOINED: 'project.member_joined',
  UPDATED: 'project.member_updated',
  REMOVED: 'project.member_removed',
} as const;

export type ProjectMemberEventType =
  (typeof PROJECT_MEMBER_EVENTS)[keyof typeof PROJECT_MEMBER_EVENTS];

const MAX_TX_ATTEMPTS = 3;

const memberSelect = {
  id: true,
  projectId: true,
  userId: true,
  role: true,
  joinedAt: true,
  assignedModuleId: true,
  leadId: true,
  onboardingEnabled: true,
  user: {
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      avatarUrl: true,
    },
  },
  assignedModule: {
    select: {
      id: true,
      name: true,
    },
  },
  lead: {
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      avatarUrl: true,
    },
  },
} satisfies Prisma.ProjectMemberSelect;

function createHttpError(name: string, message: string): Error {
  return Object.assign(new Error(message), { name });
}

function isRetryableTxError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const record = err as { code?: unknown; message?: unknown; meta?: { code?: unknown } };
  if (
    record.code === 'P2034' ||
    record.code === '40P01' ||
    record.code === '40001' ||
    record.meta?.code === '40P01' ||
    record.meta?.code === '40001'
  ) {
    return true;
  }
  if (typeof record.message === 'string') {
    const msg = record.message.toLowerCase();
    return msg.includes('40p01') || msg.includes('deadlock detected');
  }
  return false;
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithTxRetry<T>(fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (true) {
    attempt++;
    try {
      return await fn();
    } catch (err) {
      if (isRetryableTxError(err) && attempt < MAX_TX_ATTEMPTS) {
        await sleep(50 * attempt);
        continue;
      }
      throw err;
    }
  }
}

async function validateAssignedModule(
  tx: Prisma.TransactionClient,
  projectId: string,
  assignedModuleId: string
): Promise<void> {
  const mod = await tx.module.findUnique({
    where: { id: assignedModuleId },
    select: { id: true, projectId: true },
  });
  if (!mod || mod.projectId !== projectId) {
    throw createHttpError(
      'BadRequestError',
      'assignedModuleId must belong to this project'
    );
  }
}

async function validateLead(
  tx: Prisma.TransactionClient,
  projectId: string,
  workspaceId: string,
  memberUserId: string,
  leadId: string
): Promise<void> {
  if (leadId === memberUserId) {
    throw createHttpError('BadRequestError', 'A member cannot be their own lead');
  }

  const [leadProjectMember, leadWorkspaceMember] = await Promise.all([
    tx.projectMember.findUnique({
      where: {
        projectId_userId: { projectId, userId: leadId },
      },
      select: { id: true },
    }),
    tx.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId, userId: leadId },
      },
      select: { role: true },
    }),
  ]);

  const isEligibleLead =
    Boolean(leadProjectMember) || leadWorkspaceMember?.role === WorkspaceRole.ADMIN;

  if (!isEligibleLead) {
    throw createHttpError(
      'BadRequestError',
      'leadId must be an existing project member or a workspace admin'
    );
  }
}

async function emitMemberEventSafely(
  eventType: ProjectMemberEventType,
  payload: Record<string, unknown>,
  metadata: { workspaceId: string; projectId: string; actorId: string }
): Promise<void> {
  try {
    await eventService.emit(eventType, payload, metadata);
  } catch (err) {
    console.error(`[projectMemberService] Failed to emit ${eventType}:`, err);
  }
}

export const projectMemberService = {
  async listMembers(projectId: string) {
    return prisma.projectMember.findMany({
      where: { projectId },
      select: memberSelect,
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
  },

  async addMember(projectId: string, actorId: string, input: AddProjectMemberInput) {
    const result = await runWithTxRetry(async () => {
      try {
        return await prisma.$transaction(
          async (tx) => {
            await lockProjectRow(tx, projectId);

            const project = await tx.project.findUnique({
              where: { id: projectId },
              select: { id: true, workspaceId: true },
            });
            if (!project) {
              throw createHttpError('NotFoundError', 'Project not found');
            }

            const [workspaceMember, existing] = await Promise.all([
              tx.workspaceMember.findUnique({
                where: {
                  workspaceId_userId: {
                    workspaceId: project.workspaceId,
                    userId: input.userId,
                  },
                },
                select: { id: true },
              }),
              tx.projectMember.findUnique({
                where: {
                  projectId_userId: { projectId, userId: input.userId },
                },
                select: { id: true },
              }),
            ]);
            if (!workspaceMember) {
              throw createHttpError(
                'BadRequestError',
                'User must be a member of the project workspace'
              );
            }
            if (existing) {
              throw createHttpError(
                'ConflictError',
                'User is already a member of this project'
              );
            }

            await Promise.all([
              input.assignedModuleId !== undefined && input.assignedModuleId !== null
                ? validateAssignedModule(tx, projectId, input.assignedModuleId)
                : Promise.resolve(),
              input.leadId !== undefined && input.leadId !== null
                ? validateLead(
                    tx,
                    projectId,
                    project.workspaceId,
                    input.userId,
                    input.leadId
                  )
                : Promise.resolve(),
            ]);

            const member = await tx.projectMember.create({
              data: {
                projectId,
                userId: input.userId,
                role: input.role ?? ProjectRole.MEMBER,
                assignedModuleId: input.assignedModuleId ?? null,
                leadId: input.leadId ?? null,
                onboardingEnabled: input.onboardingEnabled ?? true,
              },
              select: memberSelect,
            });

            if (member.onboardingEnabled) {
              const existingBrief = await tx.onboardingBrief.findUnique({
                where: {
                  projectId_userId: { projectId, userId: member.userId },
                },
                select: { id: true, version: true },
              });

              const brief = existingBrief
                ? await tx.onboardingBrief.update({
                    where: { id: existingBrief.id },
                    data: {
                      assignedModuleId: member.assignedModuleId,
                      memberJoinedAt: member.joinedAt,
                      status: OnboardingArtifactStatus.PENDING,
                      content: Prisma.JsonNull,
                      sourceSnapshot: Prisma.JsonNull,
                      error: null,
                      version: existingBrief.version + 1,
                      generationModel: null,
                      usedFallback: false,
                      dismissedAt: null,
                      archivedAt: null,
                      generatedAt: null,
                    },
                    select: { id: true, version: true },
                  })
                : await tx.onboardingBrief.create({
                    data: {
                      projectId,
                      userId: member.userId,
                      assignedModuleId: member.assignedModuleId,
                      memberJoinedAt: member.joinedAt,
                      status: OnboardingArtifactStatus.PENDING,
                      version: 1,
                    },
                    select: { id: true, version: true },
                  });

              await enqueueJob(tx, {
                projectId,
                userId: member.userId,
                kind: OnboardingJobKind.DAY0_BRIEF,
                version: brief.version,
                memberJoinedAt: member.joinedAt,
              });
            }

            return { member, workspaceId: project.workspaceId };
          },
          { maxWait: 10000, timeout: 30000 }
        );
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw createHttpError(
            'ConflictError',
            'User is already a member of this project'
          );
        }
        throw err;
      }
    });

    await emitMemberEventSafely(
      PROJECT_MEMBER_EVENTS.JOINED,
      {
        projectId,
        userId: result.member.userId,
        role: result.member.role,
        assignedModuleId: result.member.assignedModuleId,
        leadId: result.member.leadId,
        onboardingEnabled: result.member.onboardingEnabled,
      },
      { workspaceId: result.workspaceId, projectId, actorId }
    );

    return result.member;
  },

  async updateMember(
    projectId: string,
    targetUserId: string,
    actorId: string,
    input: UpdateProjectMemberInput
  ) {
    const result = await runWithTxRetry(async () =>
      prisma.$transaction(
        async (tx) => {
          await lockProjectRow(tx, projectId);

          const project = await tx.project.findUnique({
            where: { id: projectId },
            select: { id: true, workspaceId: true },
          });
          if (!project) {
            throw createHttpError('NotFoundError', 'Project not found');
          }

          const existing = await tx.projectMember.findUnique({
            where: {
              projectId_userId: { projectId, userId: targetUserId },
            },
            select: {
              id: true,
              role: true,
              assignedModuleId: true,
              leadId: true,
            },
          });
          if (!existing) {
            throw createHttpError('NotFoundError', 'Project member not found');
          }

          if (
            input.assignedModuleId !== undefined &&
            input.assignedModuleId !== null &&
            input.assignedModuleId !== existing.assignedModuleId
          ) {
            await validateAssignedModule(tx, projectId, input.assignedModuleId);
          }

          if (
            input.leadId !== undefined &&
            input.leadId !== null &&
            input.leadId !== existing.leadId
          ) {
            await validateLead(
              tx,
              projectId,
              project.workspaceId,
              targetUserId,
              input.leadId
            );
          }

          const member = await tx.projectMember.update({
            where: {
              projectId_userId: { projectId, userId: targetUserId },
            },
            data: {
              ...(input.role !== undefined ? { role: input.role } : {}),
              ...(input.assignedModuleId !== undefined
                ? { assignedModuleId: input.assignedModuleId }
                : {}),
              ...(input.leadId !== undefined ? { leadId: input.leadId } : {}),
            },
            select: memberSelect,
          });

          if (
            input.assignedModuleId !== undefined &&
            input.assignedModuleId !== existing.assignedModuleId
          ) {
            await tx.onboardingBrief.updateMany({
              where: {
                projectId,
                userId: targetUserId,
                status: { not: OnboardingArtifactStatus.ARCHIVED },
              },
              data: {
                assignedModuleId: member.assignedModuleId,
              },
            });
          }

          // When leadId changes and a READY readiness report exists, re-resolve and notify only the new lead (no regeneration)
          if (input.leadId !== undefined && input.leadId !== existing.leadId) {
            const readyReport = await tx.onboardingReadinessReport.findUnique({
              where: {
                projectId_userId: { projectId, userId: targetUserId },
              },
              select: {
                id: true,
                version: true,
                status: true,
                resolvedLeadId: true,
              },
            });

            if (readyReport && readyReport.status === OnboardingArtifactStatus.READY) {
              const newResolvedLeadId = await resolveLead(tx, projectId, {
                userId: targetUserId,
                leadId: member.leadId,
              });

              await tx.onboardingReadinessReport.update({
                where: { id: readyReport.id },
                data: { resolvedLeadId: newResolvedLeadId },
              });

              if (
                newResolvedLeadId &&
                newResolvedLeadId !== targetUserId &&
                newResolvedLeadId !== readyReport.resolvedLeadId
              ) {
                await tx.notification.createMany({
                  data: [
                    {
                      userId: newResolvedLeadId,
                      actorId: null,
                      type: NotificationType.ONBOARDING_READINESS_READY,
                      sourceId: `onboarding:day7:${projectId}:${targetUserId}:v${readyReport.version}:lead:${newResolvedLeadId}`,
                      title: 'A Day 7 onboarding summary is ready for review',
                      body: 'A teammate has a new Day 7 onboarding summary available.',
                      metadata: {
                        projectId,
                        tab: 'readiness',
                        userId: targetUserId,
                      } as Prisma.InputJsonValue,
                    },
                  ],
                  skipDuplicates: true,
                });
              }
            }
          }

          return { member, workspaceId: project.workspaceId, previous: existing };
        },
        { maxWait: 10000, timeout: 20000 }
      )
    );

    await emitMemberEventSafely(
      PROJECT_MEMBER_EVENTS.UPDATED,
      {
        projectId,
        userId: result.member.userId,
        previous: {
          role: result.previous.role,
          assignedModuleId: result.previous.assignedModuleId,
          leadId: result.previous.leadId,
        },
        changes: {
          ...(input.role !== undefined ? { role: result.member.role } : {}),
          ...(input.assignedModuleId !== undefined
            ? { assignedModuleId: result.member.assignedModuleId }
            : {}),
          ...(input.leadId !== undefined ? { leadId: result.member.leadId } : {}),
        },
      },
      { workspaceId: result.workspaceId, projectId, actorId }
    );

    return result.member;
  },

  async removeMember(projectId: string, targetUserId: string, actorId: string) {
    const result = await runWithTxRetry(async () =>
      prisma.$transaction(
        async (tx) => {
          await lockProjectRow(tx, projectId);

          const project = await tx.project.findUnique({
            where: { id: projectId },
            select: { id: true, workspaceId: true },
          });
          if (!project) {
            throw createHttpError('NotFoundError', 'Project not found');
          }

          const existing = await tx.projectMember.findUnique({
            where: {
              projectId_userId: { projectId, userId: targetUserId },
            },
            select: { id: true, role: true },
          });
          if (!existing) {
            throw createHttpError('NotFoundError', 'Project member not found');
          }

          await tx.projectMember.delete({
            where: {
              projectId_userId: { projectId, userId: targetUserId },
            },
          });

          const targetWorkspaceMember = await tx.workspaceMember.findUnique({
            where: {
              workspaceId_userId: {
                workspaceId: project.workspaceId,
                userId: targetUserId,
              },
            },
            select: { role: true },
          });

          if (targetWorkspaceMember?.role !== WorkspaceRole.ADMIN) {
            await tx.projectMember.updateMany({
              where: {
                projectId,
                leadId: targetUserId,
              },
              data: {
                leadId: null,
              },
            });
          }

          await cancelJobsFor(tx, projectId, targetUserId);

          await tx.onboardingBrief.updateMany({
            where: {
              projectId,
              userId: targetUserId,
              status: { not: OnboardingArtifactStatus.ARCHIVED },
            },
            data: {
              status: OnboardingArtifactStatus.ARCHIVED,
              archivedAt: new Date(),
            },
          });

          await tx.onboardingReadinessReport.updateMany({
            where: {
              projectId,
              userId: targetUserId,
              status: { not: OnboardingArtifactStatus.ARCHIVED },
            },
            data: {
              status: OnboardingArtifactStatus.ARCHIVED,
              archivedAt: new Date(),
            },
          });

          return { workspaceId: project.workspaceId, removedRole: existing.role };
        },
        { maxWait: 10000, timeout: 20000 }
      )
    );

    await emitMemberEventSafely(
      PROJECT_MEMBER_EVENTS.REMOVED,
      {
        projectId,
        userId: targetUserId,
        role: result.removedRole,
      },
      { workspaceId: result.workspaceId, projectId, actorId }
    );

    return { projectId, userId: targetUserId, removed: true };
  },
};
