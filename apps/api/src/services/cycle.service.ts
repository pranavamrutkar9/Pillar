import { NotificationType, Prisma, ProjectShowcasePolicy } from "@prisma/client";
import { prisma } from "../db/client.js";
import { emit as publishToQueue } from "../events/eventBus.js";
import { assertCycleAssignable, createBadRequestError } from "../lib/cycleGuard.js";
import { eventService } from "./event.service.js";
import { showcaseCacheService } from "./showcaseCache.service.js";

const COMPLETE_CYCLE_MAX_RETRIES = 3;
export const IN_TX_NOTIFICATION_CAP = 5000;
const noop = () => {};

export function shouldNotifyShowcaseFollowers(project: {
  showcasePolicy: ProjectShowcasePolicy;
  isShowcasePublic: boolean;
  showcaseSlug: string | null;
  showMilestones: boolean;
} | null | undefined): boolean {
  return (
    Boolean(project) &&
    project!.showcasePolicy === ProjectShowcasePolicy.PUBLIC_ALLOWED &&
    project!.isShowcasePublic === true &&
    typeof project!.showcaseSlug === "string" &&
    project!.showcaseSlug.length > 0 &&
    project!.showMilestones === true
  );
}

export function buildMilestoneNotificationMetadata(params: {
  showcaseSlug: string;
  title: string;
  shippedIssuesCount: number;
}): {
  showcaseSlug: string;
  title: string;
  shippedIssuesCount: number;
} {
  return {
    showcaseSlug: params.showcaseSlug,
    title: params.title,
    shippedIssuesCount: params.shippedIssuesCount,
  };
}

function isRetryableTxError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const record = err as { code?: unknown; message?: unknown; meta?: { code?: unknown } };
  if (
    record.code === "P2034" ||
    record.code === "40P01" ||
    record.code === "40001" ||
    record.meta?.code === "40P01" ||
    record.meta?.code === "40001"
  ) {
    return true;
  }
  if (typeof record.message === "string") {
    const msg = record.message.toLowerCase();
    return msg.includes("40p01") || msg.includes("deadlock detected");
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const cycleService = {
  async getCyclesByProject(projectId: string) {
    return prisma.cycle.findMany({
      where: { projectId },
      include: {
        issues: {
          select: {
            id: true,
            statusId: true,
            estimate: true,
            status: {
              select: {
                id: true,
                isDone: true,
                name: true,
              },
            },
          },
        },
        _count: {
          select: { issues: true },
        },
      },
      orderBy: { startsAt: "asc" },
    });
  },

  async getCycleById(cycleId: string, projectId: string) {
    const cycle = await prisma.cycle.findUnique({
      where: { id: cycleId },
      include: {
        issues: {
          include: {
            assignee: { select: { id: true, username: true, avatarUrl: true } },
            status: true,
          },
        },
      },
    });

    if (!cycle || cycle.projectId !== projectId) {
      throw new Error("Cycle not found");
    }

    return cycle;
  },

  async createCycle(
    projectId: string,
    actorId: string,
    data: { name: string; description?: string; startsAt: Date; endsAt: Date; issueIds?: string[] }
  ) {
    if (data.startsAt >= data.endsAt) {
      throw new Error("Cycle start date must be before end date");
    }

    const createdCycle = await prisma.$transaction(async (tx) => {
      const cycle = await tx.cycle.create({
        data: {
          projectId,
          name: data.name,
          description: data.description,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          status: "PLANNED",
        },
      });

      if (data.issueIds && data.issueIds.length > 0) {
        await assertCycleAssignable(tx, cycle.id, projectId);
        await tx.issue.updateMany({
          where: {
            id: { in: data.issueIds },
            projectId,
          },
          data: {
            cycleId: cycle.id,
          },
        });
      }

      return tx.cycle.findUnique({
        where: { id: cycle.id },
        include: {
          issues: {
            select: {
              id: true,
              statusId: true,
              estimate: true,
              status: {
                select: {
                  id: true,
                  isDone: true,
                  name: true,
                },
              },
            },
          },
          _count: {
            select: { issues: true },
          },
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    await eventService.emit("cycle.created", { cycle: createdCycle }, { projectId, actorId });

    return createdCycle;
  },

  async updateCycle(
    cycleId: string,
    projectId: string,
    actorId: string,
    data: { name?: string; description?: string; startsAt?: Date; endsAt?: Date }
  ) {
    const existing = await prisma.cycle.findUnique({ where: { id: cycleId } });
    if (!existing || existing.projectId !== projectId) throw new Error("Cycle not found");

    const startsAt = data.startsAt ?? existing.startsAt;
    const endsAt = data.endsAt ?? existing.endsAt;

    if (startsAt >= endsAt) {
      throw new Error("Cycle start date must be before end date");
    }

    const cycle = await prisma.cycle.update({
      where: { id: cycleId },
      data: {
        name: data.name,
        description: data.description,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
      },
    });

    await eventService.emit("cycle.updated", { cycle }, { projectId, actorId });
    return cycle;
  },

  async deleteCycle(cycleId: string, projectId: string, actorId: string) {
    const existing = await prisma.cycle.findUnique({ where: { id: cycleId } });
    if (!existing || existing.projectId !== projectId) throw new Error("Cycle not found");

    await prisma.cycle.delete({ where: { id: cycleId } });
    await eventService.emit("cycle.deleted", { cycleId }, { projectId, actorId });
  },

  async startCycle(cycleId: string, projectId: string, actorId: string) {
    const startedCycle = await prisma.$transaction(async (tx) => {
      const cycle = await tx.cycle.findUnique({ where: { id: cycleId } });
      if (!cycle || cycle.projectId !== projectId) throw new Error("Cycle not found");

      if (cycle.status !== "PLANNED") {
        throw new Error("Only PLANNED cycles can be started");
      }

      // Ensure no other active cycle exists for this project
      const activeCycle = await tx.cycle.findFirst({
        where: { projectId, status: "ACTIVE" },
      });

      if (activeCycle) {
        throw new Error("Another cycle is already ACTIVE for this project");
      }

      return tx.cycle.update({
        where: { id: cycleId },
        data: { status: "ACTIVE" },
      });
    });

    await eventService.emit("cycle.started", { cycle: startedCycle }, { projectId, actorId });
    return startedCycle;
  },

  async completeCycle(cycleId: string, projectId: string, actorId: string) {
    let txResult:
      | {
          alreadyCompleted: true;
          cycle: any;
          milestone: any;
        }
      | {
          alreadyCompleted: false;
          cycle: any;
          milestone: any;
          postCommitEvents: Array<{ eventType: string; payload: Record<string, unknown> }>;
        }
      | undefined;

    for (let attempt = 1; attempt <= COMPLETE_CYCLE_MAX_RETRIES; attempt++) {
      try {
        txResult = await prisma.$transaction(
          async (tx) => {
            const lockedRows = await tx.$queryRaw<
              Array<{
                id: string;
                projectId: string;
                name: string;
                description: string | null;
                startsAt: Date;
                endsAt: Date;
                status: string;
                completedAt: Date | null;
                createdAt: Date;
                updatedAt: Date;
                workspaceId: string;
                showcasePolicy: ProjectShowcasePolicy;
                isShowcasePublic: boolean;
                showcaseSlug: string | null;
                showMilestones: boolean;
              }>
            >`
              SELECT
                c.id,
                c."projectId",
                c.name,
                c.description,
                c."startsAt",
                c."endsAt",
                c.status::text AS status,
                c."completedAt",
                c."createdAt",
                c."updatedAt",
                p."workspaceId",
                p."showcasePolicy"::text AS "showcasePolicy",
                p."isShowcasePublic",
                p."showcaseSlug",
                p."showMilestones"
              FROM cycles c
              JOIN projects p ON p.id = c."projectId"
              WHERE c.id = ${cycleId}
              FOR UPDATE OF c
            `;

            const existing = lockedRows[0];
            if (!existing || existing.projectId !== projectId) {
              throw Object.assign(new Error("Cycle not found"), { name: "NotFoundError" });
            }

            if (existing.status === "COMPLETED") {
              const milestone = await tx.projectMilestone.findUnique({
                where: { cycleId },
              });
              const cycleOnly = {
                id: existing.id,
                projectId: existing.projectId,
                name: existing.name,
                description: existing.description,
                startsAt: existing.startsAt,
                endsAt: existing.endsAt,
                status: existing.status,
                completedAt: existing.completedAt,
                createdAt: existing.createdAt,
                updatedAt: existing.updatedAt,
              };
              return {
                alreadyCompleted: true as const,
                cycle: cycleOnly,
                milestone: milestone ?? null,
              };
            }

            if (existing.status !== "ACTIVE") {
              throw createBadRequestError("Only ACTIVE cycles can be completed");
            }

            const cycleIssues = await tx.issue.findMany({
              where: { cycleId },
              select: {
                id: true,
                estimate: true,
                status: {
                  select: { isDone: true },
                },
              },
            });

            let shippedIssuesCount = 0;
            const unfinishedIssues: Array<{ id: string; estimate: number | null }> = [];
            for (const issue of cycleIssues) {
              if (issue.status?.isDone) {
                shippedIssuesCount++;
              } else {
                unfinishedIssues.push({ id: issue.id, estimate: issue.estimate });
              }
            }

            let targetCycleId: string | null = null;
            if (unfinishedIssues.length > 0) {
              const nextCycle = await tx.cycle.findFirst({
                where: {
                  projectId,
                  id: { not: cycleId },
                  status: { in: ["ACTIVE", "PLANNED"] },
                },
                orderBy: { startsAt: "asc" },
                select: { id: true },
              });

              if (nextCycle) {
                await assertCycleAssignable(tx, nextCycle.id, projectId);
                targetCycleId = nextCycle.id;
              }

              await tx.issue.updateMany({
                where: {
                  id: { in: unfinishedIssues.map((i) => i.id) },
                  cycleId,
                },
                data: {
                  cycleId: targetCycleId,
                },
              });
            }

            const now = new Date();
            const completedCycle = await tx.cycle.update({
              where: { id: cycleId },
              data: {
                status: "COMPLETED",
                completedAt: now,
              },
            });

            const milestone = await tx.projectMilestone.create({
              data: {
                projectId,
                cycleId,
                title: existing.name,
                shippedIssuesCount,
                shippedAt: now,
              },
            });

            const canNotify = shouldNotifyShowcaseFollowers({
              showcasePolicy: existing.showcasePolicy,
              isShowcasePublic: existing.isShowcasePublic,
              showcaseSlug: existing.showcaseSlug,
              showMilestones: existing.showMilestones,
            });
            let inTxRecipientIds: string[] = [];
            let hasOverflow = false;

            if (canNotify && existing.showcaseSlug) {
              const followers = await tx.projectFollow.findMany({
                where: {
                  projectId,
                  userId: { not: actorId },
                },
                orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
                take: IN_TX_NOTIFICATION_CAP + 1,
                select: { userId: true },
              });

              if (followers.length > IN_TX_NOTIFICATION_CAP) {
                hasOverflow = true;
                inTxRecipientIds = followers.slice(0, IN_TX_NOTIFICATION_CAP).map((f) => f.userId);
              } else {
                inTxRecipientIds = followers.map((f) => f.userId);
              }

              if (inTxRecipientIds.length > 0) {
                const metadata = buildMilestoneNotificationMetadata({
                  showcaseSlug: existing.showcaseSlug,
                  title: milestone.title,
                  shippedIssuesCount: milestone.shippedIssuesCount,
                });
                const sourceId = `milestone:${milestone.id}`;
                const title = `${milestone.title} shipped`;
                const body = `${milestone.title} shipped (${milestone.shippedIssuesCount} ${
                  milestone.shippedIssuesCount === 1 ? "issue" : "issues"
                })`;

                await tx.notification.createMany({
                  data: inTxRecipientIds.map((userId) => ({
                    userId,
                    actorId: null,
                    type: NotificationType.PROJECT_MILESTONE_SHIPPED,
                    sourceId,
                    title,
                    body,
                    metadata: metadata as Prisma.InputJsonValue,
                  })),
                  skipDuplicates: true,
                });
              }
            }

            const workspaceId = existing.workspaceId ?? null;
            const eventRows: Array<{
              eventType: string;
              workspaceId: string | null;
              projectId: string;
              actorId: string;
              payload: Prisma.InputJsonValue;
            }> = [
              {
                eventType: "cycle.completed",
                workspaceId,
                projectId,
                actorId,
                payload: { cycleId, projectId },
              },
              {
                eventType: "milestone.shipped",
                workspaceId,
                projectId,
                actorId,
                payload: {
                  milestoneId: milestone.id,
                  cycleId,
                  title: milestone.title,
                  shippedIssuesCount: milestone.shippedIssuesCount,
                  showcaseSlug: existing.showcaseSlug ?? null,
                },
              },
            ];

            for (const issue of unfinishedIssues) {
              eventRows.push({
                eventType: "issue.carried_forward",
                workspaceId,
                projectId,
                actorId,
                payload: {
                  issueId: issue.id,
                  oldCycleId: cycleId,
                  cycleId: targetCycleId,
                  estimate: issue.estimate,
                },
              });
              eventRows.push({
                eventType: "issue.removed_from_cycle",
                workspaceId,
                projectId,
                actorId,
                payload: {
                  issueId: issue.id,
                  cycleId,
                  estimate: issue.estimate,
                },
              });
              if (targetCycleId) {
                eventRows.push({
                  eventType: "issue.added_to_cycle",
                  workspaceId,
                  projectId,
                  actorId,
                  payload: {
                    issueId: issue.id,
                    cycleId: targetCycleId,
                    estimate: issue.estimate,
                  },
                });
              }
            }

            if (hasOverflow) {
              eventRows.push({
                eventType: "milestone.fanout_notifications",
                workspaceId,
                projectId,
                actorId,
                payload: { milestoneId: milestone.id },
              });
            }

            await tx.event.createMany({ data: eventRows });

            const postCommitEvents: Array<{
              eventType: string;
              payload: Record<string, unknown>;
            }> = eventRows.map((row) => ({
              eventType: row.eventType,
              payload: {
                ...(row.payload as Record<string, unknown>),
                ...(row.eventType === "milestone.shipped"
                  ? {
                      notifyFollowers: canNotify,
                      recipientIds: inTxRecipientIds,
                    }
                  : {}),
                workspaceId,
                projectId,
                actorId,
              },
            }));

            return {
              alreadyCompleted: false as const,
              cycle: completedCycle,
              milestone,
              postCommitEvents,
            };
          },
          { maxWait: 10000, timeout: 20000 }
        );
        break;
      } catch (err) {
        if (isRetryableTxError(err) && attempt < COMPLETE_CYCLE_MAX_RETRIES) {
          await sleep(25 * attempt);
          continue;
        }
        throw err;
      }
    }

    if (!txResult) {
      throw new Error("Failed to complete cycle");
    }

    if (txResult.alreadyCompleted) {
      return {
        ...txResult.cycle,
        cycle: txResult.cycle,
        milestone: txResult.milestone,
        alreadyCompleted: true,
      };
    }

    for (const evt of txResult.postCommitEvents) {
      const published = await publishToQueue(evt.eventType, evt.payload).catch(() => false);
      if (!published) {
        console.warn(`[CycleService] Failed to publish ${evt.eventType} to queue`);
      }
    }

    void showcaseCacheService.invalidateProjectShowcases([projectId]).catch(noop);

    return {
      ...txResult.cycle,
      cycle: txResult.cycle,
      milestone: txResult.milestone,
      alreadyCompleted: false,
    };
  },
};
