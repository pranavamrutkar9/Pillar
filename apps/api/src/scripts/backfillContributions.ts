import 'dotenv/config';
import { ContributionType, Prisma, PrismaClient } from '@prisma/client';
import { toUtcDateKey, toUtcMidnightDate } from '../lib/utcDate.js';

interface StagedContribution {
  userId: string;
  projectId: string;
  type: ContributionType;
  sourceId: string;
  occurredAt: Date;
  metadata: Prisma.InputJsonValue;
}

interface TypeStats {
  candidates: number;
  skipped: Record<string, number>;
  inserted: number;
  alreadyExists: number;
}

interface GroupedSummaryRow {
  userId: string;
  projectId: string;
  utcDate: Date;
  issuesClosed: number;
  adrsAuthored: number;
  rfcsAuthored: number;
  prsAuthored: number;
  prsMerged: number;
  prsLinked: number;
  modulesOwned: number;
  comments: number;
  count: number;
}

const ALL_TYPES: ContributionType[] = [
  ContributionType.ADR_AUTHORED,
  ContributionType.RFC_AUTHORED,
  ContributionType.COMMENT_CREATED,
  ContributionType.ISSUE_CLOSED,
  ContributionType.PR_AUTHORED,
  ContributionType.PR_MERGED,
  ContributionType.PR_LINKED,
  ContributionType.MODULE_OWNED,
];

const BATCH_SIZE = 500;

function createEmptyStats(): Record<ContributionType, TypeStats> {
  const stats = {} as Record<ContributionType, TypeStats>;
  for (const t of ALL_TYPES) {
    stats[t] = { candidates: 0, skipped: {}, inserted: 0, alreadyExists: 0 };
  }
  return stats;
}

function addSkip(stat: TypeStats, reason: string): void {
  stat.skipped[reason] = (stat.skipped[reason] ?? 0) + 1;
}

function extractStatusId(newValue: Prisma.JsonValue | null): string | null {
  if (!newValue || typeof newValue !== 'object' || Array.isArray(newValue)) {
    return null;
  }
  const statusId = (newValue as Record<string, unknown>).statusId;
  return typeof statusId === 'string' && statusId.length > 0 ? statusId : null;
}

async function main() {
  const args = process.argv.slice(2);
  const applyMode = args.includes('--apply');
  const dryRunMode = !applyMode;

  if (args.includes('--apply') && args.includes('--dry-run')) {
    console.error('Error: Specify either --dry-run or --apply, not both.');
    process.exit(1);
  }

  const prisma = new PrismaClient();

  try {
    console.log(
      `\n=== Historical Contribution Backfill (${dryRunMode ? 'DRY-RUN (zero DB writes)' : 'APPLY'}) ===\n`
    );

    const [users, doneStatuses, linkedProjects] = await Promise.all([
      prisma.user.findMany({
        select: { id: true, githubId: true, githubUsername: true },
      }),
      prisma.issueStatus.findMany({
        where: { isDone: true },
        select: { id: true },
      }),
      prisma.project.findMany({
        where: { githubRepositoryId: { not: null } },
        select: { id: true, githubRepositoryId: true },
      }),
    ]);

    const validUserIds = new Set<string>();
    const userIdByGithubId = new Map<string, string>();
    const userByLowerGithubUsername = new Map<
      string,
      { id: string; githubId: string | null }
    >();

    for (const u of users) {
      validUserIds.add(u.id);
      if (u.githubId) {
        userIdByGithubId.set(u.githubId, u.id);
      }
      if (u.githubUsername) {
        const key = u.githubUsername.trim().toLowerCase();
        const existing = userByLowerGithubUsername.get(key);
        if (!existing || (!existing.githubId && u.githubId)) {
          userByLowerGithubUsername.set(key, { id: u.id, githubId: u.githubId });
        }
      }
    }

    const doneStatusIds = new Set(doneStatuses.map((s) => s.id));

    const projectsByRepoId = new Map<string, string[]>();
    for (const p of linkedProjects) {
      if (!p.githubRepositoryId) continue;
      const list = projectsByRepoId.get(p.githubRepositoryId) ?? [];
      list.push(p.id);
      projectsByRepoId.set(p.githubRepositoryId, list);
    }

    const stats = createEmptyStats();
    const staged: StagedContribution[] = [];

    let unattributedAutoCloses = 0;
    let uncreditedDoneIssues = 0;
    let ambiguousRepoMappings = 0;
    let mergedUnattributed = 0;

    // 1. ADR_AUTHORED
    const adrs = await prisma.adr.findMany({
      select: {
        id: true,
        projectId: true,
        authorId: true,
        title: true,
        status: true,
        createdAt: true,
      },
    });
    for (const adr of adrs) {
      stats.ADR_AUTHORED.candidates += 1;
      if (!adr.authorId || !validUserIds.has(adr.authorId)) {
        addSkip(stats.ADR_AUTHORED, 'missing or invalid authorId');
        continue;
      }
      staged.push({
        userId: adr.authorId,
        projectId: adr.projectId,
        type: ContributionType.ADR_AUTHORED,
        sourceId: adr.id,
        occurredAt: adr.createdAt,
        metadata: { adrId: adr.id },
      });
    }

    // 2. RFC_AUTHORED
    const rfcs = await prisma.rfc.findMany({
      select: {
        id: true,
        projectId: true,
        authorId: true,
        title: true,
        status: true,
        createdAt: true,
      },
    });
    for (const rfc of rfcs) {
      stats.RFC_AUTHORED.candidates += 1;
      if (!rfc.authorId || !validUserIds.has(rfc.authorId)) {
        addSkip(stats.RFC_AUTHORED, 'missing or invalid authorId');
        continue;
      }
      staged.push({
        userId: rfc.authorId,
        projectId: rfc.projectId,
        type: ContributionType.RFC_AUTHORED,
        sourceId: rfc.id,
        occurredAt: rfc.createdAt,
        metadata: { rfcId: rfc.id },
      });
    }

    // 3. COMMENT_CREATED
    const comments = await prisma.comment.findMany({
      select: {
        id: true,
        issueId: true,
        authorId: true,
        createdAt: true,
        issue: { select: { projectId: true } },
      },
    });
    for (const comment of comments) {
      stats.COMMENT_CREATED.candidates += 1;
      if (!comment.authorId || !validUserIds.has(comment.authorId)) {
        addSkip(stats.COMMENT_CREATED, 'missing or invalid authorId');
        continue;
      }
      if (!comment.issue?.projectId) {
        addSkip(stats.COMMENT_CREATED, 'missing issue projectId');
        continue;
      }
      staged.push({
        userId: comment.authorId,
        projectId: comment.issue.projectId,
        type: ContributionType.COMMENT_CREATED,
        sourceId: comment.id,
        occurredAt: comment.createdAt,
        metadata: { issueId: comment.issueId, commentId: comment.id },
      });
    }

    // 4. ISSUE_CLOSED (ONLY action='updated' to isDone; earliest per (actorId, issueId))
    const activities = await prisma.issueActivity.findMany({
      where: { action: { in: ['updated', 'STATUS_UPDATED'] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        issueId: true,
        actorId: true,
        action: true,
        oldValue: true,
        newValue: true,
        createdAt: true,
        issue: {
          select: {
            id: true,
            projectId: true,
            sequenceId: true,
            title: true,
            priority: true,
          },
        },
      },
    });

    const seenClosureByActorIssue = new Set<string>();
    const creditedIssueIds = new Set<string>();

    for (const act of activities) {
      const targetStatusId = extractStatusId(act.newValue);
      if (!targetStatusId || !doneStatusIds.has(targetStatusId)) {
        continue;
      }

      const oldStatusId = extractStatusId(act.oldValue);
      const oldIsDone = oldStatusId ? doneStatusIds.has(oldStatusId) : false;

      if (act.action === 'STATUS_UPDATED') {
        const newValObj =
          act.newValue && typeof act.newValue === 'object' && !Array.isArray(act.newValue)
            ? (act.newValue as Record<string, unknown>)
            : null;

        if (newValObj?.autoClosedByPr === true) {
          if (oldIsDone) {
            continue;
          }
          stats.ISSUE_CLOSED.candidates += 1;
          const creditedUserId =
            typeof newValObj.creditedUserId === 'string' && newValObj.creditedUserId.length > 0
              ? newValObj.creditedUserId
              : null;

          if (!creditedUserId || !validUserIds.has(creditedUserId)) {
            addSkip(stats.ISSUE_CLOSED, 'auto-closed by PR without valid creditedUserId');
            unattributedAutoCloses += 1;
            continue;
          }
          if (!act.issue?.projectId) {
            addSkip(stats.ISSUE_CLOSED, 'missing issue projectId');
            continue;
          }

          const actorIssueKey = `${creditedUserId}::${act.issueId}`;
          if (seenClosureByActorIssue.has(actorIssueKey)) {
            addSkip(stats.ISSUE_CLOSED, 'duplicate closure for (actorId, issueId)');
            continue;
          }
          seenClosureByActorIssue.add(actorIssueKey);
          creditedIssueIds.add(act.issueId);

          staged.push({
            userId: creditedUserId,
            projectId: act.issue.projectId,
            type: ContributionType.ISSUE_CLOSED,
            sourceId: act.issue.id,
            occurredAt: act.createdAt,
            metadata: {
              issueId: act.issue.id,
              activityId: act.id,
              sequenceId: act.issue.sequenceId,
            },
          });
          continue;
        }

        unattributedAutoCloses += 1;
        continue;
      }

      // action === 'updated' to an isDone status (oldValue.statusId must NOT be isDone)
      if (oldIsDone) {
        continue;
      }
      stats.ISSUE_CLOSED.candidates += 1;
      if (!act.actorId || !validUserIds.has(act.actorId)) {
        addSkip(stats.ISSUE_CLOSED, 'missing or invalid actorId');
        continue;
      }
      if (!act.issue?.projectId) {
        addSkip(stats.ISSUE_CLOSED, 'missing issue projectId');
        continue;
      }

      const actorIssueKey = `${act.actorId}::${act.issueId}`;
      if (seenClosureByActorIssue.has(actorIssueKey)) {
        addSkip(stats.ISSUE_CLOSED, 'duplicate closure for (actorId, issueId)');
        continue;
      }
      seenClosureByActorIssue.add(actorIssueKey);
      creditedIssueIds.add(act.issueId);

      staged.push({
        userId: act.actorId,
        projectId: act.issue.projectId,
        type: ContributionType.ISSUE_CLOSED,
        sourceId: act.issue.id,
        occurredAt: act.createdAt,
        metadata: {
          issueId: act.issue.id,
          activityId: act.id,
          sequenceId: act.issue.sequenceId,
        },
      });
    }

    if (doneStatusIds.size > 0) {
      const doneIssues = await prisma.issue.findMany({
        where: { statusId: { in: Array.from(doneStatusIds) } },
        select: { id: true },
      });
      for (const issue of doneIssues) {
        if (!creditedIssueIds.has(issue.id)) {
          uncreditedDoneIssues += 1;
        }
      }
    }

    // 5. PR_AUTHORED & 6. PR_MERGED
    const pullRequests = await prisma.pullRequest.findMany({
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
        repository: { select: { fullName: true } },
      },
    });

    for (const pr of pullRequests) {
      const matchedProjects = projectsByRepoId.get(pr.repositoryId) ?? [];

      // 5. PR_AUTHORED
      stats.PR_AUTHORED.candidates += 1;
      if (matchedProjects.length === 0) {
        addSkip(stats.PR_AUTHORED, 'repo not linked to any project');
      } else if (matchedProjects.length > 1) {
        addSkip(stats.PR_AUTHORED, 'ambiguous repo mapping');
        ambiguousRepoMappings += 1;
      } else {
        const authorUserId = pr.authorGithubId
          ? userIdByGithubId.get(pr.authorGithubId)
          : undefined;
        if (!authorUserId) {
          addSkip(stats.PR_AUTHORED, 'unlinked GitHub author');
        } else {
          staged.push({
            userId: authorUserId,
            projectId: matchedProjects[0],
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

      // 6. PR_MERGED
      if (pr.merged && pr.mergedAt !== null) {
        stats.PR_MERGED.candidates += 1;
        if (matchedProjects.length === 0) {
          addSkip(stats.PR_MERGED, 'repo not linked to any project');
        } else if (matchedProjects.length > 1) {
          addSkip(stats.PR_MERGED, 'ambiguous repo mapping');
        } else if (!pr.mergedBy || pr.mergedBy.trim().length === 0) {
          addSkip(stats.PR_MERGED, 'merged, unattributed (mergedBy is null)');
          mergedUnattributed += 1;
        } else {
          const matchedMerger = userByLowerGithubUsername.get(
            pr.mergedBy.trim().toLowerCase()
          );
          if (!matchedMerger || !matchedMerger.githubId) {
            addSkip(
              stats.PR_MERGED,
              'merged, unattributed (no linked GitHub user match)'
            );
            mergedUnattributed += 1;
          } else {
            staged.push({
              userId: matchedMerger.id,
              projectId: matchedProjects[0],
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
      }
    }

    // 7. PR_LINKED
    const prLinks = await prisma.pullRequestIssue.findMany({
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
            repository: { select: { fullName: true } },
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
    for (const link of prLinks) {
      stats.PR_LINKED.candidates += 1;
      const prAuthorId = link.pullRequest.authorGithubId
        ? userIdByGithubId.get(link.pullRequest.authorGithubId)
        : undefined;
      if (!prAuthorId) {
        addSkip(stats.PR_LINKED, 'unlinked GitHub PR author');
        continue;
      }
      staged.push({
        userId: prAuthorId,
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
    }

    // 8. MODULE_OWNED
    const ownershipHistory = await prisma.moduleOwnershipHistory.findMany({
      select: {
        id: true,
        moduleId: true,
        newOwnerId: true,
        assignedAt: true,
        module: { select: { projectId: true, name: true } },
      },
    });
    for (const hist of ownershipHistory) {
      stats.MODULE_OWNED.candidates += 1;
      if (!hist.newOwnerId || !validUserIds.has(hist.newOwnerId)) {
        addSkip(stats.MODULE_OWNED, 'null or invalid newOwnerId');
        continue;
      }
      staged.push({
        userId: hist.newOwnerId,
        projectId: hist.module.projectId,
        type: ContributionType.MODULE_OWNED,
        sourceId: hist.id,
        occurredAt: hist.assignedAt,
        metadata: {
          moduleId: hist.moduleId,
        },
      });
    }

    let summaryRowCount = 0;
    let summarySumCount = 0;
    let totalContributionsCount = 0;
    let nonModuleContributionsCount = 0;

    if (dryRunMode) {
      // Check existing keys (read-only) to distinguish wouldInsert vs alreadyExists
      const existingRows = await prisma.contribution.findMany({
        select: { userId: true, type: true, sourceId: true, occurredAt: true, projectId: true },
      });
      const existingKeys = new Set(
        existingRows.map((r) => `${r.userId}::${r.type}::${r.sourceId}`)
      );

      // Combine existing + newly staged rows to project daily_contribution_summaries
      const projectedRows: Array<{
        userId: string;
        projectId: string;
        type: ContributionType;
        occurredAt: Date;
      }> = existingRows.map((r) => ({
        userId: r.userId,
        projectId: r.projectId,
        type: r.type,
        occurredAt: r.occurredAt,
      }));

      for (const item of staged) {
        const key = `${item.userId}::${item.type}::${item.sourceId}`;
        if (existingKeys.has(key)) {
          stats[item.type].alreadyExists += 1;
          addSkip(stats[item.type], 'already exists in contributions');
        } else {
          existingKeys.add(key);
          stats[item.type].inserted += 1;
          projectedRows.push({
            userId: item.userId,
            projectId: item.projectId,
            type: item.type,
            occurredAt: item.occurredAt,
          });
        }
      }

      const summaryBuckets = new Set<string>();
      for (const row of projectedRows) {
        totalContributionsCount += 1;
        if (row.type !== ContributionType.MODULE_OWNED) {
          nonModuleContributionsCount += 1;
          summarySumCount += 1;
        }
        summaryBuckets.add(
          `${row.userId}::${row.projectId}::${toUtcDateKey(row.occurredAt)}`
        );
      }
      summaryRowCount = summaryBuckets.size;
    } else {
      // APPLY MODE: batch createMany({ skipDuplicates: true }) per type
      const byType = new Map<ContributionType, StagedContribution[]>();
      for (const t of ALL_TYPES) byType.set(t, []);
      for (const item of staged) {
        byType.get(item.type)!.push(item);
      }

      for (const t of ALL_TYPES) {
        const rows = byType.get(t)!;
        for (let i = 0; i < rows.length; i += BATCH_SIZE) {
          const batch = rows.slice(i, i + BATCH_SIZE);
          const result = await prisma.contribution.createMany({
            data: batch,
            skipDuplicates: true,
          });
          stats[t].inserted += result.count;
          const dupes = batch.length - result.count;
          if (dupes > 0) {
            stats[t].alreadyExists += dupes;
            stats[t].skipped['already exists in contributions'] =
              (stats[t].skipped['already exists in contributions'] ?? 0) + dupes;
          }
        }
      }

      // Rebuild daily_contribution_summaries atomically in one transaction
      const rebuilt = await prisma.$transaction(
        async (tx) => {
          await tx.dailyContributionSummary.deleteMany({});

          const grouped = await tx.$queryRaw<GroupedSummaryRow[]>`
            SELECT
              "userId",
              "projectId",
              DATE("occurredAt" AT TIME ZONE 'UTC') AS "utcDate",
              COUNT(*) FILTER (WHERE "type" = 'ISSUE_CLOSED')::int AS "issuesClosed",
              COUNT(*) FILTER (WHERE "type" = 'ADR_AUTHORED')::int AS "adrsAuthored",
              COUNT(*) FILTER (WHERE "type" = 'RFC_AUTHORED')::int AS "rfcsAuthored",
              COUNT(*) FILTER (WHERE "type" = 'PR_AUTHORED')::int AS "prsAuthored",
              COUNT(*) FILTER (WHERE "type" = 'PR_MERGED')::int AS "prsMerged",
              COUNT(*) FILTER (WHERE "type" = 'PR_LINKED')::int AS "prsLinked",
              COUNT(*) FILTER (WHERE "type" = 'MODULE_OWNED')::int AS "modulesOwned",
              COUNT(*) FILTER (WHERE "type" = 'COMMENT_CREATED')::int AS "comments",
              COUNT(*) FILTER (WHERE "type" <> 'MODULE_OWNED')::int AS "count"
            FROM "contributions"
            GROUP BY "userId", "projectId", DATE("occurredAt" AT TIME ZONE 'UTC')
          `;

          if (grouped.length > 0) {
            const summaryData = grouped.map((g) => ({
              userId: g.userId,
              projectId: g.projectId,
              date: toUtcMidnightDate(g.utcDate),
              count: Number(g.count),
              issuesClosed: Number(g.issuesClosed),
              adrsAuthored: Number(g.adrsAuthored),
              rfcsAuthored: Number(g.rfcsAuthored),
              prsAuthored: Number(g.prsAuthored),
              prsMerged: Number(g.prsMerged),
              prsLinked: Number(g.prsLinked),
              modulesOwned: Number(g.modulesOwned),
              comments: Number(g.comments),
            }));

            for (let i = 0; i < summaryData.length; i += BATCH_SIZE) {
              await tx.dailyContributionSummary.createMany({
                data: summaryData.slice(i, i + BATCH_SIZE),
              });
            }
          }

          const [summaryAgg] = await tx.$queryRaw<
            Array<{ summaryRows: number; summarySum: number }>
          >`
            SELECT
              COUNT(*)::int AS "summaryRows",
              COALESCE(SUM("count"), 0)::int AS "summarySum"
            FROM "daily_contribution_summaries"
          `;

          const [contribAgg] = await tx.$queryRaw<
            Array<{ contribTotal: number; contribNonModule: number }>
          >`
            SELECT
              COUNT(*)::int AS "contribTotal",
              COUNT(*) FILTER (WHERE "type" <> 'MODULE_OWNED')::int AS "contribNonModule"
            FROM "contributions"
          `;

          return {
            summaryRows: Number(summaryAgg?.summaryRows ?? 0),
            summarySum: Number(summaryAgg?.summarySum ?? 0),
            contribTotal: Number(contribAgg?.contribTotal ?? 0),
            contribNonModule: Number(contribAgg?.contribNonModule ?? 0),
          };
        },
        { timeout: 60000 }
      );

      summaryRowCount = rebuilt.summaryRows;
      summarySumCount = rebuilt.summarySum;
      totalContributionsCount = rebuilt.contribTotal;
      nonModuleContributionsCount = rebuilt.contribNonModule;
    }

    // Print structured report
    const actionVerb = dryRunMode ? 'would insert' : 'inserted';
    console.log('Per-Type Breakdown:');
    for (const t of ALL_TYPES) {
      const s = stats[t];
      const totalSkipped = Object.values(s.skipped).reduce((a, b) => a + b, 0);
      const reasons = Object.entries(s.skipped)
        .map(([reason, count]) => `${reason}: ${count}`)
        .join(', ');
      console.log(
        `  - ${t.padEnd(16)} | candidates: ${s.candidates} | skipped: ${totalSkipped}${
          reasons ? ` (${reasons})` : ''
        } | ${actionVerb}: ${s.inserted}`
      );
    }

    console.log('\nUnattributed / Unverifiable / Ambiguous Diagnostics:');
    console.log(`  - unattributed auto-closes (STATUS_UPDATED): ${unattributedAutoCloses}`);
    console.log(`  - uncredited / unverifiable done issues:     ${uncreditedDoneIssues}`);
    console.log(`  - ambiguous repo mappings (>1 project):      ${ambiguousRepoMappings}`);
    console.log(`  - merged, unattributed PRs:                  ${mergedUnattributed}`);

    const sanityOk = summarySumCount === nonModuleContributionsCount;
    console.log('\nSummary & Sanity Check:');
    console.log(`  - contributions total rows:                  ${totalContributionsCount}`);
    console.log(`  - contributions excluding MODULE_OWNED:      ${nonModuleContributionsCount}`);
    console.log(`  - daily_contribution_summaries row count:    ${summaryRowCount}`);
    console.log(
      `  - sanity check: SUM(daily.count)=${summarySumCount} === COUNT(contributions excluding MODULE_OWNED)=${nonModuleContributionsCount} -> ${
        sanityOk ? 'PASS' : 'FAIL'
      }`
    );

    if (!sanityOk) {
      throw new Error(
        `Sanity check failed: SUM(count)=${summarySumCount} !== COUNT(non-MODULE_OWNED)=${nonModuleContributionsCount}`
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
