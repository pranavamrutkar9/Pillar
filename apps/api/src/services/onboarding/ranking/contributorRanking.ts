// Internal to project/workspace members only; NOT subject to public-profile visibility settings.

export interface ContributorCandidate {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  role: string;
  isProjectMember: boolean;
  isWorkspaceMember: boolean;
  ownsAssignedModule: boolean;
  recentContributionCount: number;
}

export interface RankedContributor extends ContributorCandidate {
  score: number;
  reasons: string[];
}

export const MAX_CONTRIBUTION_BONUS = 10;

/**
 * Pure deterministic contributor ownership ranking (internal to members; NOT subject
 * to public-profile visibility):
 * - Excludes joiner and anyone who is neither a ProjectMember nor a WorkspaceMember
 *   of the project's workspace.
 * - Owns assigned module: +5
 * - Contribution count in last 90 days (this project only): +1 each, capped at +10
 * - Tie-break: score desc, then userId asc
 * Returns top `limit` (default 4) with server-built reasons[].
 */
export function rankContributors(
  candidates: readonly ContributorCandidate[],
  joinerUserId: string,
  limit: number = 4
): RankedContributor[] {
  const eligible = candidates.filter(
    (c) => c.userId !== joinerUserId && (c.isProjectMember || c.isWorkspaceMember)
  );

  const scored: RankedContributor[] = [];
  for (const c of eligible) {
    let score = 0;
    const reasons: string[] = [];

    if (c.ownsAssignedModule) {
      score += 5;
      reasons.push('Owner of assigned module');
    }

    const contribBonus = Math.min(
      Math.max(0, c.recentContributionCount),
      MAX_CONTRIBUTION_BONUS
    );
    if (contribBonus > 0) {
      score += contribBonus;
      reasons.push(
        c.recentContributionCount === 1
          ? '1 contribution in last 90 days'
          : `${c.recentContributionCount} contributions in last 90 days`
      );
    }

    if (score === 0) continue;

    scored.push({
      ...c,
      score,
      reasons,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.userId.localeCompare(b.userId);
  });

  return scored.slice(0, Math.max(0, limit));
}
