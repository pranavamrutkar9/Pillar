import { Worker } from 'bullmq';
import { ContributionType, Prisma } from '@prisma/client';
import { prisma } from '../db/client.js';
import { isRedisEnabled, redis } from '../lib/redis.js';
import { contributionService } from '../services/contribution.service.js';

function extractStatusId(value: Prisma.JsonValue | null | undefined): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const statusId = (value as Record<string, unknown>).statusId;
  return typeof statusId === 'string' && statusId.length > 0 ? statusId : null;
}

export async function processContributionJob(eventType: string, payload: any): Promise<void> {
  if (eventType === 'issue.updated' || eventType === 'issue.moved') {
    const activityId = payload?.activityId;
    if (!activityId || typeof activityId !== 'string') {
      return;
    }

    const activity = await prisma.issueActivity.findUnique({
      where: { id: activityId },
      include: {
        issue: {
          select: {
            id: true,
            projectId: true,
            sequenceId: true,
          },
        },
      },
    });

    if (!activity || activity.action !== 'updated' || !activity.issue) {
      return;
    }

    const newStatusId = extractStatusId(activity.newValue);
    if (!newStatusId) {
      return;
    }

    const oldStatusId = extractStatusId(activity.oldValue);
    const statusIds = oldStatusId ? [newStatusId, oldStatusId] : [newStatusId];

    const statuses = await prisma.issueStatus.findMany({
      where: { id: { in: statusIds } },
      select: { id: true, isDone: true },
    });
    const statusMap = new Map(statuses.map((s) => [s.id, s.isDone]));

    const newIsDone = statusMap.get(newStatusId) === true;
    const oldIsDone = oldStatusId ? statusMap.get(oldStatusId) === true : false;

    if (!newIsDone || oldIsDone) {
      return;
    }

    await contributionService.record({
      userId: activity.actorId,
      projectId: activity.issue.projectId,
      type: ContributionType.ISSUE_CLOSED,
      sourceId: activity.issue.id,
      occurredAt: activity.createdAt,
      metadata: {
        issueId: activity.issue.id,
        activityId: activity.id,
        sequenceId: activity.issue.sequenceId,
      },
    });
    return;
  }

  if (eventType === 'adr.created') {
    const adrId = payload?.adrId;
    if (!adrId || typeof adrId !== 'string') {
      return;
    }

    const adr = await prisma.adr.findUnique({
      where: { id: adrId },
      select: { id: true, authorId: true, projectId: true, createdAt: true },
    });
    if (!adr) {
      return;
    }

    await contributionService.record({
      userId: adr.authorId,
      projectId: adr.projectId,
      type: ContributionType.ADR_AUTHORED,
      sourceId: adr.id,
      occurredAt: adr.createdAt,
      metadata: { adrId: adr.id },
    });
    return;
  }

  if (eventType === 'rfc.created') {
    const rfcId = payload?.rfcId;
    if (!rfcId || typeof rfcId !== 'string') {
      return;
    }

    const rfc = await prisma.rfc.findUnique({
      where: { id: rfcId },
      select: { id: true, authorId: true, projectId: true, createdAt: true },
    });
    if (!rfc) {
      return;
    }

    await contributionService.record({
      userId: rfc.authorId,
      projectId: rfc.projectId,
      type: ContributionType.RFC_AUTHORED,
      sourceId: rfc.id,
      occurredAt: rfc.createdAt,
      metadata: { rfcId: rfc.id },
    });
    return;
  }

  if (eventType === 'issue.commented') {
    const commentId = payload?.commentId || payload?.comment?.id;
    if (!commentId || typeof commentId !== 'string') {
      return;
    }

    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        issueId: true,
        authorId: true,
        createdAt: true,
        issue: { select: { projectId: true } },
      },
    });
    if (!comment || !comment.issue) {
      return;
    }

    await contributionService.record({
      userId: comment.authorId,
      projectId: comment.issue.projectId,
      type: ContributionType.COMMENT_CREATED,
      sourceId: comment.id,
      occurredAt: comment.createdAt,
      metadata: {
        issueId: comment.issueId,
        commentId: comment.id,
      },
    });
    return;
  }
}

export const contributionWorker =
  isRedisEnabled && redis
    ? new Worker(
        'pillar-contribution',
        async (job) => {
          console.log(`[ContributionWorker] Processing ${job.name}`);
          await processContributionJob(job.name, job.data);
        },
        { connection: redis as any }
      )
    : null;

if (contributionWorker) {
  contributionWorker.on('error', (err: any) => {
    if (
      err.code === 'ECONNRESET' ||
      err.code === 'ECONNABORTED' ||
      (err.message &&
        (err.message.includes('ECONNRESET') || err.message.includes('ECONNABORTED')))
    ) {
      return;
    }
    console.error('[ContributionWorker Error]', err);
  });
}
