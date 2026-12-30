import crypto from 'node:crypto';
import { AdrStatus } from '@prisma/client';
import { prisma } from '../../../db/client.js';
import { extractTiptapText } from '../evidence/tiptapText.js';
import {
  logRedactionCounts,
  mergeRedactionCounts,
  sanitizeTextForPrompt,
  type RedactionCounts,
} from '../evidence/promptSanitizer.js';
import {
  buildAdrHref,
  buildIssueHref,
  buildRfcHref,
  validateExternalHttpsUrl,
} from '../hydration/aiOutputHydrator.js';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_WHY_PER_TYPE = 3;
const MAX_WHO_TO_ASK = 4;
const MAX_EVIDENCE_ITEMS = 12;
const MAX_EVIDENCE_TEXT_CHARS = 400;
const MAX_SAME_MODULE_ISSUES = 5;

const CAUTION_KEYWORDS: readonly string[] = [
  'careful',
  'gotcha',
  'workaround',
  'breaks',
  "don't",
  'dont',
  'must not',
  'regression',
  'flaky',
  'hack',
  'reopened',
  'revert',
];

export type WhyItExistsItemType = 'ADR' | 'RFC' | 'PR';
export type LinkSourceKind = 'LINKED' | 'SUGGESTED';

export interface WhyItExistsItem {
  id: string;
  type: WhyItExistsItemType;
  title: string;
  status: string;
  linkSource: LinkSourceKind;
  reason: string;
  href: string | null;
  externalUrl: string | null;
}

export interface WhoToAskItem {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  role: string;
  reasons: string[];
  score: number;
}

export type EvidenceSourceType =
  | 'ISSUE_COMMENT'
  | 'MODULE_ISSUE_COMMENT'
  | 'RFC_COMMENT'
  | 'ADR_CONSEQUENCE'
  | 'PR_BODY'
  | 'ISSUE_CHURN';

export interface EvidenceItem {
  sourceId: string;
  sourceType: EvidenceSourceType;
  label: string;
  text: string;
  href: string | null;
  hasCautionKeyword: boolean;
  occurredAt: string;
}

export interface IssueContextBuildResult {
  project: {
    id: string;
    workspaceId: string;
    name: string;
    aiAssistEnabled: boolean;
  };
  issue: {
    id: string;
    projectId: string;
    sequenceId: number;
    title: string;
    moduleId: string | null;
    moduleName: string | null;
  };
  whyItExists: WhyItExistsItem[];
  whoToAsk: WhoToAskItem[];
  evidence: EvidenceItem[];
  evidenceHash: string;
  redactionCounts: RedactionCounts;
}

export function hasCautionKeyword(text: string): boolean {
  const lower = text.toLowerCase();
  return CAUTION_KEYWORDS.some((kw) => lower.includes(kw));
}

export function computeEvidenceHash(items: readonly EvidenceItem[]): string {
  const canonical = {
    schemaVersion: 1,
    items: items
      .map((item) => ({
        sourceId: item.sourceId,
        textHash: crypto.createHash('sha256').update(item.text).digest('hex'),
      }))
      .sort((a, b) => a.sourceId.localeCompare(b.sourceId)),
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function isReopenOrBackwardActivity(
  action: string,
  oldValue: unknown,
  newValue: unknown,
  doneStatusIds: Set<string>
): boolean {
  const lowerAction = action.toLowerCase();
  if (lowerAction.includes('reopen') || lowerAction.includes('revert')) {
    return true;
  }
  if (lowerAction === 'updated' || lowerAction === 'status_changed') {
    const oldStatusId =
      oldValue && typeof oldValue === 'object' && 'statusId' in oldValue
        ? String((oldValue as { statusId?: unknown }).statusId ?? '')
        : '';
    const newStatusId =
      newValue && typeof newValue === 'object' && 'statusId' in newValue
        ? String((newValue as { statusId?: unknown }).statusId ?? '')
        : '';
    if (oldStatusId && newStatusId && oldStatusId !== newStatusId) {
      if (doneStatusIds.has(oldStatusId) && !doneStatusIds.has(newStatusId)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Read-only, project-scoped Issue Context Builder.
 * Queries run in parallel with no N+1 loops and NO LLM calls.
 *
 * Internal to project/workspace members; NOT subject to public-profile visibility.
 */
export async function buildIssueContext(
  projectId: string,
  issueId: string,
  viewerId: string,
  now: Date = new Date()
): Promise<IssueContextBuildResult> {
  // Batch 1: load issue with direct links + project flags + done statuses
  const issue = await prisma.issue.findUnique({
    where: { id: issueId },
    select: {
      id: true,
      projectId: true,
      sequenceId: true,
      title: true,
      moduleId: true,
      project: {
        select: {
          id: true,
          workspaceId: true,
          name: true,
          aiAssistEnabled: true,
          issueStatuses: {
            where: { isDone: true },
            select: { id: true },
          },
        },
      },
      module: {
        select: {
          id: true,
          name: true,
          ownerId: true,
        },
      },
      AdrIssue: {
        select: {
          adr: {
            select: {
              id: true,
              title: true,
              status: true,
              supersededById: true,
              consequences: true,
              authorId: true,
              updatedAt: true,
            },
          },
        },
      },
      RfcImplementationTask: {
        select: {
          rfc: {
            select: {
              id: true,
              title: true,
              status: true,
              authorId: true,
              updatedAt: true,
              sections: {
                select: {
                  id: true,
                  title: true,
                  comments: {
                    orderBy: { createdAt: 'desc' },
                    take: 6,
                    select: {
                      id: true,
                      content: true,
                      createdAt: true,
                      updatedAt: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      PullRequestIssue: {
        select: {
          pullRequest: {
            select: {
              id: true,
              number: true,
              title: true,
              body: true,
              url: true,
              state: true,
              authorGithubId: true,
              authorGithubLogin: true,
              updatedAt: true,
            },
          },
        },
      },
      comments: {
        orderBy: { updatedAt: 'desc' },
        take: 10,
        select: {
          id: true,
          body: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      activities: {
        orderBy: { createdAt: 'desc' },
        take: 40,
        select: {
          id: true,
          action: true,
          oldValue: true,
          newValue: true,
          createdAt: true,
        },
      },
    },
  });

  if (!issue || issue.projectId !== projectId) {
    throw Object.assign(new Error('Issue not found'), { name: 'NotFoundError' });
  }

  const ninetyDaysAgo = new Date(now.getTime() - NINETY_DAYS_MS);
  const doneStatusIds = new Set(issue.project.issueStatuses.map((s) => s.id));

  // Batch 2: parallel queries for module suggestions, members, contributions, same-module comments
  const [
    projectMembers,
    workspaceMembers,
    contributions,
    suggestedAdrLinks,
    suggestedRfcLinks,
    sameModuleIssues,
  ] = await Promise.all([
    prisma.projectMember.findMany({
      where: { projectId },
      select: {
        userId: true,
        role: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            avatarUrl: true,
            githubId: true,
            githubUsername: true,
          },
        },
      },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId: issue.project.workspaceId },
      select: {
        userId: true,
        role: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            avatarUrl: true,
            githubId: true,
            githubUsername: true,
          },
        },
      },
    }),
    prisma.contribution.findMany({
      where: {
        projectId,
        occurredAt: { gte: ninetyDaysAgo },
      },
      select: {
        userId: true,
        type: true,
        sourceId: true,
      },
    }),
    issue.moduleId
      ? prisma.adrModule.findMany({
          where: {
            moduleId: issue.moduleId,
            adr: {
              projectId,
              status: AdrStatus.ACCEPTED,
              supersededById: null,
            },
          },
          select: {
            adr: {
              select: {
                id: true,
                title: true,
                status: true,
                authorId: true,
                updatedAt: true,
              },
            },
          },
          orderBy: { adr: { updatedAt: 'desc' } },
          take: 6,
        })
      : Promise.resolve([]),
    issue.moduleId
      ? prisma.rfcModule.findMany({
          where: {
            moduleId: issue.moduleId,
            rfc: { projectId },
          },
          select: {
            rfc: {
              select: {
                id: true,
                title: true,
                status: true,
                authorId: true,
                updatedAt: true,
              },
            },
          },
          orderBy: { rfc: { updatedAt: 'desc' } },
          take: 6,
        })
      : Promise.resolve([]),
    issue.moduleId
      ? prisma.issue.findMany({
          where: {
            projectId,
            moduleId: issue.moduleId,
            id: { not: issue.id },
          },
          orderBy: { updatedAt: 'desc' },
          take: MAX_SAME_MODULE_ISSUES,
          select: {
            id: true,
            sequenceId: true,
            title: true,
            comments: {
              orderBy: { updatedAt: 'desc' },
              take: 3,
              select: {
                id: true,
                body: true,
                updatedAt: true,
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  // Build whyItExists: LINKED first, then SUGGESTED (max 3 per type)
  const linkedAdrs = issue.AdrIssue.map((l) => l.adr).filter(
    (adr) => adr.status === AdrStatus.ACCEPTED && adr.supersededById === null
  );
  const linkedAdrIds = new Set(linkedAdrs.map((a) => a.id));

  const adrItems: WhyItExistsItem[] = [];
  for (const adr of linkedAdrs) {
    if (adrItems.length >= MAX_WHY_PER_TYPE) break;
    adrItems.push({
      id: adr.id,
      type: 'ADR',
      title: adr.title,
      status: adr.status,
      linkSource: 'LINKED',
      reason: 'Directly linked to this issue',
      href: buildAdrHref(projectId, adr.id),
      externalUrl: null,
    });
  }
  for (const link of suggestedAdrLinks) {
    if (adrItems.length >= MAX_WHY_PER_TYPE) break;
    if (linkedAdrIds.has(link.adr.id)) continue;
    linkedAdrIds.add(link.adr.id);
    adrItems.push({
      id: link.adr.id,
      type: 'ADR',
      title: link.adr.title,
      status: link.adr.status,
      linkSource: 'SUGGESTED',
      reason: issue.module
        ? `Linked to module ${issue.module.name}`
        : 'Linked to the same module',
      href: buildAdrHref(projectId, link.adr.id),
      externalUrl: null,
    });
  }

  // Note: RfcStatus enum is DRAFT | IN_REVIEW | ACCEPTED | IMPLEMENTED (no REJECTED status)
  const linkedRfcs = issue.RfcImplementationTask.map((t) => t.rfc);
  const seenRfcIds = new Set<string>();
  const rfcItems: WhyItExistsItem[] = [];
  for (const rfc of linkedRfcs) {
    if (rfcItems.length >= MAX_WHY_PER_TYPE || seenRfcIds.has(rfc.id)) continue;
    seenRfcIds.add(rfc.id);
    rfcItems.push({
      id: rfc.id,
      type: 'RFC',
      title: rfc.title,
      status: rfc.status,
      linkSource: 'LINKED',
      reason: 'Generated this issue from an RFC task',
      href: buildRfcHref(projectId, rfc.id),
      externalUrl: null,
    });
  }
  for (const link of suggestedRfcLinks) {
    if (rfcItems.length >= MAX_WHY_PER_TYPE || seenRfcIds.has(link.rfc.id)) continue;
    seenRfcIds.add(link.rfc.id);
    rfcItems.push({
      id: link.rfc.id,
      type: 'RFC',
      title: link.rfc.title,
      status: link.rfc.status,
      linkSource: 'SUGGESTED',
      reason: issue.module
        ? `Linked to module ${issue.module.name}`
        : 'Linked to the same module',
      href: buildRfcHref(projectId, link.rfc.id),
      externalUrl: null,
    });
  }

  const linkedPrs = issue.PullRequestIssue.map((l) => l.pullRequest);
  const prItems: WhyItExistsItem[] = [];
  const seenPrIds = new Set<string>();
  for (const pr of linkedPrs) {
    if (prItems.length >= MAX_WHY_PER_TYPE || seenPrIds.has(pr.id)) continue;
    seenPrIds.add(pr.id);
    prItems.push({
      id: pr.id,
      type: 'PR',
      title: `#${pr.number} ${pr.title}`,
      status: pr.state,
      linkSource: 'LINKED',
      reason: 'Linked pull request',
      href: null,
      externalUrl: validateExternalHttpsUrl(pr.url),
    });
  }

  const whyItExists: WhyItExistsItem[] = [...adrItems, ...rfcItems, ...prItems];

  // Build eligible member map (internal to members; NOT subject to public-profile visibility)
  const memberMap = new Map<
    string,
    {
      userId: string;
      displayName: string;
      username: string | null;
      avatarUrl: string | null;
      role: string;
      githubId: string | null;
      githubUsername: string | null;
    }
  >();
  for (const pm of projectMembers) {
    memberMap.set(pm.userId, {
      userId: pm.userId,
      displayName: pm.user.name || pm.user.username || 'Team member',
      username: pm.user.username,
      avatarUrl: pm.user.avatarUrl,
      role: pm.role,
      githubId: pm.user.githubId,
      githubUsername: pm.user.githubUsername,
    });
  }
  for (const wm of workspaceMembers) {
    if (!memberMap.has(wm.userId)) {
      memberMap.set(wm.userId, {
        userId: wm.userId,
        displayName: wm.user.name || wm.user.username || 'Team member',
        username: wm.user.username,
        avatarUrl: wm.user.avatarUrl,
        role: wm.role,
        githubId: wm.user.githubId,
        githubUsername: wm.user.githubUsername,
      });
    }
  }

  // Track sourceIds belonging to this issue's module for project-scoped contribution scoring
  const moduleSourceIds = new Set<string>([issue.id]);
  if (issue.moduleId) moduleSourceIds.add(issue.moduleId);
  for (const sm of sameModuleIssues) moduleSourceIds.add(sm.id);
  for (const a of linkedAdrs) moduleSourceIds.add(a.id);
  for (const r of linkedRfcs) moduleSourceIds.add(r.id);
  for (const p of linkedPrs) moduleSourceIds.add(p.id);

  const moduleContribCounts = new Map<string, number>();
  for (const c of contributions) {
    if (moduleSourceIds.has(c.sourceId)) {
      moduleContribCounts.set(c.userId, (moduleContribCounts.get(c.userId) ?? 0) + 1);
    }
  }

  const linkedAdrAuthors = new Set(linkedAdrs.map((a) => a.authorId));
  const linkedRfcAuthors = new Set(linkedRfcs.map((r) => r.authorId));
  const linkedPrAuthorGithubIds = new Set(
    linkedPrs.map((p) => p.authorGithubId).filter(Boolean)
  );
  const linkedPrAuthorLogins = new Set(
    linkedPrs
      .map((p) => p.authorGithubLogin?.toLowerCase())
      .filter((v): v is string => Boolean(v))
  );

  const whoCandidates: WhoToAskItem[] = [];
  for (const member of memberMap.values()) {
    if (member.userId === viewerId) continue;

    let score = 0;
    const reasons: string[] = [];

    if (issue.module?.ownerId === member.userId) {
      score += 100;
      reasons.push(`Owns module ${issue.module.name}`);
    }
    if (linkedAdrAuthors.has(member.userId)) {
      score += 12;
      reasons.push('Authored a linked ADR');
    }
    if (linkedRfcAuthors.has(member.userId)) {
      score += 10;
      reasons.push('Authored a linked RFC');
    }
    const authoredLinkedPr =
      (member.githubId && linkedPrAuthorGithubIds.has(member.githubId)) ||
      (member.githubUsername && linkedPrAuthorLogins.has(member.githubUsername.toLowerCase()));
    if (authoredLinkedPr) {
      score += 8;
      reasons.push('Authored a linked PR');
    }
    const contribCount = moduleContribCounts.get(member.userId) ?? 0;
    if (contribCount > 0) {
      score += Math.min(contribCount, 5);
      reasons.push(
        `${contribCount} recent contribution${contribCount === 1 ? '' : 's'} in this area`
      );
    }

    if (score > 0) {
      whoCandidates.push({
        userId: member.userId,
        displayName: member.displayName,
        username: member.username,
        avatarUrl: member.avatarUrl,
        role: member.role,
        reasons,
        score,
      });
    }
  }

  whoCandidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.userId.localeCompare(b.userId);
  });
  const whoToAsk = whoCandidates.slice(0, MAX_WHO_TO_ASK);

  // Gather & sanitize deterministic evidence (cap 12, each <= 400 chars)
  const redactionCounts: RedactionCounts = {
    secretsRedacted: 0,
    emailsRedacted: 0,
    phonesRedacted: 0,
  };
  const sanEvidence = (raw: string | null | undefined): string => {
    const res = sanitizeTextForPrompt(raw, MAX_EVIDENCE_TEXT_CHARS);
    mergeRedactionCounts(redactionCounts, res.counts);
    return res.text;
  };

  const rawEvidence: EvidenceItem[] = [];
  const currentIssueHref = buildIssueHref(projectId, issue.sequenceId);

  // 1. Comments on issue X
  for (const comment of issue.comments) {
    const plain = extractTiptapText(comment.body, { maxChars: MAX_EVIDENCE_TEXT_CHARS * 2 });
    const text = sanEvidence(plain);
    if (!text) continue;
    rawEvidence.push({
      sourceId: `comment:${comment.id}`,
      sourceType: 'ISSUE_COMMENT',
      label: `Comment on #${issue.sequenceId}`,
      text,
      href: currentIssueHref,
      hasCautionKeyword: hasCautionKeyword(text),
      occurredAt: comment.updatedAt.toISOString(),
    });
  }

  // 2. Comments on up to 5 most recent same-module issues
  for (const modIssue of sameModuleIssues) {
    const modHref = buildIssueHref(projectId, modIssue.sequenceId);
    for (const comment of modIssue.comments) {
      const plain = extractTiptapText(comment.body, { maxChars: MAX_EVIDENCE_TEXT_CHARS * 2 });
      const text = sanEvidence(plain);
      if (!text) continue;
      rawEvidence.push({
        sourceId: `modcomment:${comment.id}`,
        sourceType: 'MODULE_ISSUE_COMMENT',
        label: `Comment on sibling #${modIssue.sequenceId}`,
        text,
        href: modHref,
        hasCautionKeyword: hasCautionKeyword(text),
        occurredAt: comment.updatedAt.toISOString(),
      });
    }
  }

  // 3. Linked RFC section comments
  for (const rfc of linkedRfcs) {
    const rfcHref = buildRfcHref(projectId, rfc.id);
    for (const section of rfc.sections) {
      for (const rc of section.comments) {
        const text = sanEvidence(rc.content);
        if (!text) continue;
        rawEvidence.push({
          sourceId: `rfccomment:${rc.id}`,
          sourceType: 'RFC_COMMENT',
          label: `RFC comment: ${rfc.title}`,
          text,
          href: rfcHref,
          hasCautionKeyword: hasCautionKeyword(text),
          occurredAt: rc.updatedAt.toISOString(),
        });
      }
    }
  }

  // 4. Linked ADR consequences
  for (const adr of linkedAdrs) {
    if (!adr.consequences?.trim()) continue;
    const text = sanEvidence(adr.consequences);
    if (!text) continue;
    rawEvidence.push({
      sourceId: `adr:${adr.id}:consequences`,
      sourceType: 'ADR_CONSEQUENCE',
      label: `ADR consequences: ${adr.title}`,
      text,
      href: buildAdrHref(projectId, adr.id),
      hasCautionKeyword: hasCautionKeyword(text),
      occurredAt: adr.updatedAt.toISOString(),
    });
  }

  // 5. Linked PR bodies
  for (const pr of linkedPrs) {
    if (!pr.body?.trim()) continue;
    const text = sanEvidence(pr.body);
    if (!text) continue;
    rawEvidence.push({
      sourceId: `pr:${pr.id}:body`,
      sourceType: 'PR_BODY',
      label: `PR #${pr.number}: ${pr.title}`,
      text,
      href: currentIssueHref,
      hasCautionKeyword: hasCautionKeyword(text),
      occurredAt: pr.updatedAt.toISOString(),
    });
  }

  // 6. Churn signal from IssueActivity (reopened / moved back)
  let reopenCount = 0;
  let latestChurnAt: Date | null = null;
  for (const act of issue.activities) {
    if (isReopenOrBackwardActivity(act.action, act.oldValue, act.newValue, doneStatusIds)) {
      reopenCount += 1;
      if (!latestChurnAt || act.createdAt > latestChurnAt) {
        latestChurnAt = act.createdAt;
      }
    }
  }
  if (reopenCount > 0 && latestChurnAt) {
    rawEvidence.push({
      sourceId: `churn:${issue.id}`,
      sourceType: 'ISSUE_CHURN',
      label: `Activity churn on #${issue.sequenceId}`,
      text: `Issue was reopened or moved back from done ${reopenCount} time${
        reopenCount === 1 ? '' : 's'
      }.`,
      href: currentIssueHref,
      hasCautionKeyword: true,
      occurredAt: latestChurnAt.toISOString(),
    });
  }

  // Prefer caution keywords first, then most recent, then stable sourceId tie-break
  rawEvidence.sort((a, b) => {
    if (a.hasCautionKeyword !== b.hasCautionKeyword) {
      return a.hasCautionKeyword ? -1 : 1;
    }
    if (b.occurredAt !== a.occurredAt) {
      return b.occurredAt.localeCompare(a.occurredAt);
    }
    return a.sourceId.localeCompare(b.sourceId);
  });

  const evidence = rawEvidence.slice(0, MAX_EVIDENCE_ITEMS);
  const evidenceHash = computeEvidenceHash(evidence);

  logRedactionCounts(`issue-context:${projectId}:${issue.id}`, redactionCounts);

  return {
    project: {
      id: issue.project.id,
      workspaceId: issue.project.workspaceId,
      name: issue.project.name,
      aiAssistEnabled: issue.project.aiAssistEnabled,
    },
    issue: {
      id: issue.id,
      projectId: issue.projectId,
      sequenceId: issue.sequenceId,
      title: issue.title,
      moduleId: issue.moduleId,
      moduleName: issue.module?.name ?? null,
    },
    whyItExists,
    whoToAsk,
    evidence,
    evidenceHash,
    redactionCounts,
  };
}
