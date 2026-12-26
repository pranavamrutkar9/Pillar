import { Worker, Queue } from 'bullmq';
import { NotificationType, Prisma, ProjectShowcasePolicy } from '@prisma/client';
import { redis } from '../lib/redis.js';
import { DEFAULT_WORKER_OPTIONS } from '../lib/workerOptions.js';
import { notificationService } from '../services/notification.service.js';
import {
  buildMilestoneNotificationMetadata,
  shouldNotifyShowcaseFollowers,
} from '../services/cycle.service.js';
import { prisma } from '../db/client.js';
import { Emitter } from '@socket.io/redis-emitter';

export const emailQueue = new Queue('pillar-email', { connection: redis as any });
const io = new Emitter(redis as any);

export const notificationWorker = new Worker('pillar-notification', async (job) => {
  const eventType = job.name;
  const payload = job.data;

  try {
    if (eventType === 'issue.moved' || (eventType === 'issue.updated' && payload.changes?.statusId)) {
      const issue = await prisma.issue.findUnique({ where: { id: payload.issueId } });
      if (issue && issue.assigneeId && issue.assigneeId !== payload.actorId) {
        const notif = await notificationService.createNotification({
          userId: issue.assigneeId,
          actorId: payload.actorId,
          type: 'STATUS_CHANGED',
          title: 'Issue Status Changed',
          body: `Issue ${issue.title} status was changed.`,
          metadata: { issueId: issue.id, projectId: issue.projectId },
        });
        io.to(`user:${issue.assigneeId}`).emit('notification.created', notif);

        if (issue.priority === 'URGENT') {
          await emailQueue.add('email.send', {
            toUserId: issue.assigneeId,
            subject: `URGENT: Status changed for ${issue.title}`,
            text: `The status of ${issue.title} has been updated.`,
          });
        }
      }
    } 
    
    if (eventType === 'issue.commented') {
      const issue = await prisma.issue.findUnique({ where: { id: payload.issueId } });
      if (issue && payload.mentionedUserIds) {
        for (const userId of payload.mentionedUserIds) {
          if (userId !== payload.actorId) {
            const notif = await notificationService.createNotification({
              userId,
              actorId: payload.actorId,
              type: 'COMMENT_MENTION',
              title: 'You were mentioned',
              body: `You were mentioned in a comment on ${issue.title}`,
              metadata: { issueId: issue.id, commentId: payload.comment?.id, projectId: issue.projectId },
            });
            io.to(`user:${userId}`).emit('notification.created', notif);

            await emailQueue.add('email.send', {
              toUserId: userId,
              subject: `You were mentioned in ${issue.title}`,
              text: `You were mentioned in a comment on ${issue.title}.`,
            });
          }
        }
      }
    } 
    
    if ((eventType === 'issue.created' && payload.issue?.assigneeId) || (eventType === 'issue.updated' && payload.changes?.assigneeId !== undefined)) {
       const issueId = eventType === 'issue.created' ? payload.issue.id : payload.issueId;
       const issue = await prisma.issue.findUnique({ where: { id: issueId } });
       if (issue && issue.assigneeId && issue.assigneeId !== payload.actorId) {
          // If it's updated and assignee didn't change (but was passed), don't notify unless it really changed? 
          // Actually, if assigneeId is in changes, it means it changed to this new assigneeId.
          // Wait, if it changed to null, issue.assigneeId is null, so it won't trigger. Correct!
          const notif = await notificationService.createNotification({
            userId: issue.assigneeId,
            actorId: payload.actorId,
            type: 'ISSUE_ASSIGNED',
            title: 'Issue Assigned',
            body: `You were assigned to ${issue.title}`,
            metadata: { issueId: issue.id, projectId: issue.projectId },
          });
          io.to(`user:${issue.assigneeId}`).emit('notification.created', notif);

          await emailQueue.add('email.send', {
            toUserId: issue.assigneeId,
            subject: `You were assigned to ${issue.title}`,
            text: `You have been assigned to ${issue.title}.`,
          });
       }
    }

    if (eventType === 'milestone.shipped') {
      if (
        payload.notifyFollowers &&
        payload.showcaseSlug &&
        payload.title !== undefined &&
        Array.isArray(payload.recipientIds) &&
        payload.recipientIds.length > 0
      ) {
        const count = Number(payload.shippedIssuesCount ?? 0);
        const metadata = buildMilestoneNotificationMetadata({
          showcaseSlug: payload.showcaseSlug,
          title: payload.title,
          shippedIssuesCount: count,
        });
        const notifPayload = {
          type: NotificationType.PROJECT_MILESTONE_SHIPPED,
          title: `${payload.title} shipped`,
          body: `${payload.title} shipped (${count} ${count === 1 ? 'issue' : 'issues'})`,
          metadata,
        };
        for (const userId of payload.recipientIds) {
          io.to(`user:${userId}`).emit('notification.created', notifPayload);
        }
      }
    }

    if (eventType === 'milestone.fanout_notifications' && payload.milestoneId) {
      const milestone = await prisma.projectMilestone.findUnique({
        where: { id: payload.milestoneId },
        select: {
          id: true,
          projectId: true,
          title: true,
          shippedIssuesCount: true,
          shippedAt: true,
          project: {
            select: {
              showcasePolicy: true,
              isShowcasePublic: true,
              showcaseSlug: true,
              showMilestones: true,
            },
          },
        },
      });

      if (!milestone || !shouldNotifyShowcaseFollowers(milestone.project) || !milestone.project.showcaseSlug) {
        return;
      }

      const actorId = typeof payload.actorId === 'string' ? payload.actorId : undefined;
      const sourceId = `milestone:${milestone.id}`;
      const metadata = buildMilestoneNotificationMetadata({
        showcaseSlug: milestone.project.showcaseSlug,
        title: milestone.title,
        shippedIssuesCount: milestone.shippedIssuesCount,
      });
      const title = `${milestone.title} shipped`;
      const body = `${milestone.title} shipped (${milestone.shippedIssuesCount} ${
        milestone.shippedIssuesCount === 1 ? 'issue' : 'issues'
      })`;

      const BATCH_SIZE = 1000;
      let cursorUserId: string | undefined;

      while (true) {
        const batch = await prisma.projectFollow.findMany({
          where: {
            projectId: milestone.projectId,
            createdAt: { lte: milestone.shippedAt },
            ...(actorId ? { userId: { not: actorId } } : {}),
            ...(cursorUserId ? { userId: { gt: cursorUserId } } : {}),
          },
          orderBy: { userId: 'asc' },
          take: BATCH_SIZE,
          select: { userId: true },
        });

        if (batch.length === 0) break;

        const batchUserIds = batch.map((f) => f.userId);
        cursorUserId = batchUserIds[batchUserIds.length - 1];

        const existingRows = await prisma.notification.findMany({
          where: {
            type: NotificationType.PROJECT_MILESTONE_SHIPPED,
            sourceId,
            userId: { in: batchUserIds },
          },
          select: { userId: true },
        });
        const alreadyNotified = new Set(existingRows.map((r) => r.userId));
        const missingUserIds = batchUserIds.filter((uid) => !alreadyNotified.has(uid));

        if (missingUserIds.length > 0) {
          await prisma.notification.createMany({
            data: missingUserIds.map((userId) => ({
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

          for (const userId of missingUserIds) {
            io.to(`user:${userId}`).emit('notification.created', {
              type: NotificationType.PROJECT_MILESTONE_SHIPPED,
              title,
              body,
              metadata,
            });
          }
        }

        if (batch.length < BATCH_SIZE) break;
      }
    }
  } catch (error) {
    console.error(`[NotificationWorker] Failed to process ${eventType}:`, error);
  }
}, { connection: redis as any, ...DEFAULT_WORKER_OPTIONS });

notificationWorker.on('error', (err: any) => {
  if (err.code === 'ECONNRESET' || err.code === 'ECONNABORTED' || (err.message && (err.message.includes('ECONNRESET') || err.message.includes('ECONNABORTED')))) return;
  console.error('[NotificationWorker Error]', err);
});
