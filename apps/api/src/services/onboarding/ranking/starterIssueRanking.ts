import type { Priority } from '@prisma/client';

export interface StarterIssueCandidate {
  id: string;
  sequenceId: number;
  title: string;
  descriptionText: string;
  priority: Priority;
  estimate: number | null;
  moduleId: string | null;
  moduleName: string | null;
  isDone: boolean;
  assigneeId: string | null;
  openBlockedByCount: number;
}

export interface RankedStarterIssue extends StarterIssueCandidate {
  score: number;
}

function priorityScore(priority: Priority): number {
  switch (priority) {
    case 'LOW':
    case 'NONE':
      return 3;
    case 'MEDIUM':
      return 2;
    case 'HIGH':
      return 1;
    case 'URGENT':
      return 0;
  }
}

function estimateScore(estimate: number | null): number {
  if (estimate === null) return 1;
  if (estimate <= 2) return 3;
  if (estimate <= 3) return 2;
  if (estimate <= 5) return 1;
  return 0;
}

/**
 * Pure deterministic starter issue filter & ranking:
 * - Eligible only if: open (!isDone), unassigned (assigneeId === null), zero open BLOCKED_BY.
 * - Prefer assigned module (+4), LOW/MEDIUM priority, smaller estimates.
 * - Tie-break: score desc, sequenceId asc, id asc.
 * Returns top `limit` (default 3).
 */
export function rankStarterIssues(
  candidates: readonly StarterIssueCandidate[],
  assignedModuleId: string | null,
  limit: number = 3
): RankedStarterIssue[] {
  const eligible = candidates.filter(
    (issue) =>
      !issue.isDone &&
      issue.assigneeId === null &&
      issue.openBlockedByCount === 0
  );

  const scored: RankedStarterIssue[] = eligible.map((issue) => {
    let score = 0;
    if (assignedModuleId && issue.moduleId === assignedModuleId) {
      score += 4;
    }
    score += priorityScore(issue.priority);
    score += estimateScore(issue.estimate);

    return {
      ...issue,
      score,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.sequenceId !== b.sequenceId) return a.sequenceId - b.sequenceId;
    return a.id.localeCompare(b.id);
  });

  return scored.slice(0, Math.max(0, limit));
}
