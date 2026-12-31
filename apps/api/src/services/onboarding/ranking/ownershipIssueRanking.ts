import { Priority } from '@prisma/client';

export interface OwnershipIssueCandidate {
  id: string;
  sequenceId: number;
  title: string;
  priority: Priority;
  estimate: number | null;
  moduleId: string | null;
  moduleName: string | null;
  isDone: boolean;
  assigneeId: string | null;
  openBlockedByCount: number;
}

export interface RankedOwnershipIssue extends OwnershipIssueCandidate {
  score: number;
  reason: string;
}

const PRIORITY_SCORE: Record<Priority, number> = {
  [Priority.MEDIUM]: 5,
  [Priority.HIGH]: 4,
  [Priority.LOW]: 2,
  [Priority.URGENT]: 1,
  [Priority.NONE]: 1,
};

/**
 * Pure deterministic selector for a member's first real ownership issue:
 * - Open (!isDone), unassigned, zero open BLOCKED_BY dependencies
 * - Excluded if present in the member's Day 0 starter issue list
 * - Prefers assigned module (+10), then MEDIUM/HIGH priority
 * - Deterministic tie-break: sequenceId asc, then id asc
 */
export function rankOwnershipIssue(
  candidates: readonly OwnershipIssueCandidate[],
  assignedModuleId: string | null,
  excludedStarterIssueIds: ReadonlySet<string>
): RankedOwnershipIssue | null {
  const eligible = candidates.filter(
    (iss) =>
      !iss.isDone &&
      iss.assigneeId === null &&
      iss.openBlockedByCount === 0 &&
      !excludedStarterIssueIds.has(iss.id)
  );

  if (eligible.length === 0) return null;

  const scored: RankedOwnershipIssue[] = eligible.map((iss) => {
    const matchesModule = Boolean(assignedModuleId && iss.moduleId === assignedModuleId);
    const score = (matchesModule ? 10 : 0) + (PRIORITY_SCORE[iss.priority] ?? 1);
    const reasons: string[] = [];
    if (matchesModule) reasons.push('Matches assigned module');
    if (iss.priority === Priority.MEDIUM || iss.priority === Priority.HIGH) {
      reasons.push(`${iss.priority} priority`);
    }
    reasons.push('Unassigned and unblocked');
    return {
      ...iss,
      score,
      reason: reasons.join(' · '),
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.sequenceId !== b.sequenceId) return a.sequenceId - b.sequenceId;
    return a.id.localeCompare(b.id);
  });

  return scored[0];
}
