import { Worker } from 'bullmq';
import { ContributionType, Prisma } from '@prisma/client';
import { prisma } from '../db/client.js';
import { isRedisEnabled, redis } from '../lib/redis.js';
import { contributionService } from '../services/contribution.service.js';
import { DEFAULT_WORKER_OPTIONS } from '../lib/workerOptions.js';

function extractStatusId(value: Prisma.JsonValue | null | undefined): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const statusId = (value as Record<string, unknown>).statusId;
  return typeof statusId === 'string' && statusId.length > 0 ? statusId : null;
}

function asJsonObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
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

    if (!activity || !activity.issue) {
      return;
    }

    const newValObj = asJsonObject(activity.newValue);
    const isAutoClosedByPr = newValObj?.autoClosedByPr === true;

    if (isAutoClosedByPr) {
      if (activity.action !== 'STATUS_UPDATED' && activity.action !== 'updated') {
        return;
      }
    } else if (activity.action !== 'updated') {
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

    const creditedUserId = isAutoClosedByPr
      ? typeof newValObj?.creditedUserId === 'string' && newValObj.creditedUserId.length > 0
        ? newValObj.creditedUserId
        : null
      : activity.actorId;

    if (!creditedUserId) {
      return;
    }

    await contributionService.record({
      userId: creditedUserId,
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

  if (eventType === 'pr.persisted') {
    const pullRequestId = payload?.pullRequestId;
    if (!pullRequestId || typeof pullRequestId !== 'string') {
      return;
    }

    const pr = await prisma.pullRequest.findUnique({
      where: { id: pullRequestId },
      select: {
        id: true,
        number: true,
        repositoryId: true,
        authorGithubId: true,
        additions: true,
        deletions: true,
        createdAt: true,
        merged: true,
        mergedAt: true,
        mergedBy: true,
      },
    });
    if (!pr) {
      return;
    }

    const matchedProjects = await prisma.project.findMany({
      where: { githubRepositoryId: pr.repositoryId },
      select: { id: true },
    });

    if (matchedProjects.length !== 1) {
      console.warn(
        `[ContributionWorker] Skipping pr.persisted ${pr.id}: expected 1 project for repositoryId=${pr.repositoryId}, found ${matchedProjects.length}`
      );
      return;
    }

    const projectId = matchedProjects[0].id;

    if (pr.authorGithubId) {
      const author = await prisma.user.findUnique({
        where: { githubId: pr.authorGithubId },
        select: { id: true },
      });
      if (author) {
        await contributionService.record({
          userId: author.id,
          projectId,
          type: ContributionType.PR_AUTHORED,
          sourceId: pr.id,
          occurredAt: pr.createdAt,
          metadata: {
            pullRequestId: pr.id,
            number: pr.number,
            additions: pr.additions,
            deletions: pr.deletions,
          },
        });
      }
    }

    if (pr.merged && pr.mergedAt && pr.mergedBy && pr.mergedBy.trim().length > 0) {
      const merger = await prisma.user.findFirst({
        where: {
          githubUsername: { equals: pr.mergedBy.trim(), mode: 'insensitive' },
          githubId: { not: null },
        },
        select: { id: true },
      });
      if (merger) {
        await contributionService.record({
          userId: merger.id,
          projectId,
          type: ContributionType.PR_MERGED,
          sourceId: pr.id,
          occurredAt: pr.mergedAt,
          metadata: {
            pullRequestId: pr.id,
            number: pr.number,
          },
        });
      }
    }
    return;
  }

  if (eventType === 'pr.linked_to_issue') {
    const pullRequestId = payload?.pullRequestId;
    const issueId = payload?.issueId;
    if (
      !pullRequestId ||
      typeof pullRequestId !== 'string' ||
      !issueId ||
      typeof issueId !== 'string'
    ) {
      return;
    }

    const link = await prisma.pullRequestIssue.findUnique({
      where: {
        pullRequestId_issueId: { pullRequestId, issueId },
      },
      select: {
        pullRequestId: true,
        issueId: true,
        linkedBy: true,
        pullRequest: {
          select: {
            id: true,
            number: true,
            authorGithubId: true,
            createdAt: true,
          },
        },
        issue: {
          select: {
            id: true,
            projectId: true,
          },
        },
      },
    });
    if (!link || !link.pullRequest || !link.issue || !link.pullRequest.authorGithubId) {
      return;
    }

    const prAuthor = await prisma.user.findUnique({
      where: { githubId: link.pullRequest.authorGithubId },
      select: { id: true },
    });
    if (!prAuthor) {
      return;
    }

    await contributionService.record({
      userId: prAuthor.id,
      projectId: link.issue.projectId,
      type: ContributionType.PR_LINKED,
      sourceId: `${link.pullRequestId}_${link.issueId}`,
      occurredAt: link.pullRequest.createdAt,
      metadata: {
        pullRequestId: link.pullRequestId,
        issueId: link.issueId,
        number: link.pullRequest.number,
        linkedBy: link.linkedBy,
      },
    });
    return;
  }

  if (eventType === 'module.owner_assigned') {
    const historyId = payload?.historyId;
    if (!historyId || typeof historyId !== 'string') {
      return;
    }

    const history = await prisma.moduleOwnershipHistory.findUnique({
      where: { id: historyId },
      select: {
        id: true,
        moduleId: true,
        newOwnerId: true,
        assignedAt: true,
        module: {
          select: {
            projectId: true,
          },
        },
      },
    });

    if (!history || !history.module || !history.newOwnerId) {
      return;
    }

    await contributionService.record({
      userId: history.newOwnerId,
      projectId: history.module.projectId,
      type: ContributionType.MODULE_OWNED,
      sourceId: history.id,
      occurredAt: history.assignedAt,
      metadata: {
        moduleId: history.moduleId,
        historyId: history.id,
      },
    });
    return;
  }
}

// Contribution workers intentionally do not call profileCacheService invalidation;
// new contribution counts and activity rely on the web fetch cache TTL (PROFILE_REVALIDATE_SECONDS).
export const contributionWorker =
  isRedisEnabled && redis
    ? new Worker(
        'pillar-contribution',
        async (job) => {
          console.log(`[ContributionWorker] Processing ${job.name}`);
          await processContributionJob(job.name, job.data);
        },
        { connection: redis as any, ...DEFAULT_WORKER_OPTIONS }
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
