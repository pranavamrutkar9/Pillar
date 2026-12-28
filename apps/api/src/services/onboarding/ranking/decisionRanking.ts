import type { AdrStatus } from '@prisma/client';

export interface DecisionCandidate {
  id: string;
  title: string;
  status: AdrStatus;
  context: string;
  decision: string;
  consequences: string | null;
  updatedAt: Date;
  linkedToAssignedModule: boolean;
  linkedOpenIssueCount: number;
}

export interface RankedDecision extends DecisionCandidate {
  score: number;
  relevanceReason: string;
}

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_OPEN_ISSUE_BONUS = 3;

/**
 * Pure deterministic ADR impact ranking:
 * - Linked to assigned module: +3
 * - Linked open issues: +1 each (capped at +3)
 * - Recency (updated < 90 days ago): +1
 * - Tie-break: score desc, then id asc
 * Returns top `limit` (default 5) with server-built relevanceReason.
 */
export function rankDecisions(
  candidates: readonly DecisionCandidate[],
  now: Date = new Date(),
  limit: number = 5
): RankedDecision[] {
  const cutoffMs = now.getTime() - NINETY_DAYS_MS;

  const scored: RankedDecision[] = candidates.map((adr) => {
    let score = 0;
    const reasons: string[] = [];

    if (adr.linkedToAssignedModule) {
      score += 3;
      reasons.push('Linked to assigned module');
    }

    const issueBonus = Math.min(Math.max(0, adr.linkedOpenIssueCount), MAX_OPEN_ISSUE_BONUS);
    if (issueBonus > 0) {
      score += issueBonus;
      reasons.push(
        adr.linkedOpenIssueCount === 1
          ? 'Linked to 1 open issue'
          : `Linked to ${adr.linkedOpenIssueCount} open issues`
      );
    }

    if (adr.updatedAt.getTime() > cutoffMs) {
      score += 1;
      reasons.push('Updated recently');
    }

    if (reasons.length === 0) {
      reasons.push('Accepted project decision');
    }

    return {
      ...adr,
      score,
      relevanceReason: reasons.join(' · '),
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.id.localeCompare(b.id);
  });

  return scored.slice(0, Math.max(0, limit));
}
