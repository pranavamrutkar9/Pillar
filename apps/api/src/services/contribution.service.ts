import { ContributionType, Prisma } from '@prisma/client';
import { prisma } from '../db/client.js';
import { toUtcMidnightDate } from '../lib/utcDate.js';

export interface RecordContributionInput {
  userId: string;
  projectId: string;
  type: ContributionType;
  sourceId: string;
  occurredAt: Date;
  metadata?: Prisma.InputJsonValue;
}

type SummaryCounterField =
  | 'issuesClosed'
  | 'adrsAuthored'
  | 'rfcsAuthored'
  | 'prsAuthored'
  | 'prsMerged'
  | 'prsLinked'
  | 'modulesOwned'
  | 'comments';

const TYPE_TO_SUMMARY_COLUMN: Record<ContributionType, SummaryCounterField> = {
  ISSUE_CLOSED: 'issuesClosed',
  ADR_AUTHORED: 'adrsAuthored',
  RFC_AUTHORED: 'rfcsAuthored',
  PR_AUTHORED: 'prsAuthored',
  PR_MERGED: 'prsMerged',
  PR_LINKED: 'prsLinked',
  MODULE_OWNED: 'modulesOwned',
  COMMENT_CREATED: 'comments',
};

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

async function runRecordTransaction(
  input: RecordContributionInput
): Promise<{ created: boolean }> {
  const { userId, projectId, type, sourceId, occurredAt, metadata } = input;
  const utcDate = toUtcMidnightDate(occurredAt);
  const column = TYPE_TO_SUMMARY_COLUMN[type];
  const countIncrement = type === ContributionType.MODULE_OWNED ? 0 : 1;

  return prisma.$transaction(async (tx) => {
    const insertResult = await tx.contribution.createMany({
      data: [
        {
          userId,
          projectId,
          type,
          sourceId,
          occurredAt,
          metadata,
        },
      ],
      skipDuplicates: true,
    });

    if (insertResult.count === 0) {
      return { created: false };
    }

    await tx.dailyContributionSummary.upsert({
      where: {
        userId_projectId_date: {
          userId,
          projectId,
          date: utcDate,
        },
      },
      create: {
        userId,
        projectId,
        date: utcDate,
        count: countIncrement,
        [column]: 1,
      },
      update: {
        ...(countIncrement > 0 ? { count: { increment: countIncrement } } : {}),
        [column]: { increment: 1 },
      },
    });

    return { created: true };
  }, { timeout: 15000 });
}

export const contributionService = {
  async record(input: RecordContributionInput): Promise<{ created: boolean }> {
    try {
      return await runRecordTransaction(input);
    } catch (err) {
      // Retry once if a concurrent first insert on daily_contribution_summaries raised P2002
      if (isUniqueViolation(err)) {
        return await runRecordTransaction(input);
      }
      throw err;
    }
  },
};
