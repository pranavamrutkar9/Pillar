import { prisma } from "../../db/client.js";
import { emit as publishToQueue } from "../../events/eventBus.js";

export async function handleLinkEvent(eventType: string, payload: any) {
  // Only process PR events
  if (!eventType.startsWith("github.pr.")) return;

  const { repositoryId, pullRequestId, title, body, raw } = payload;
  if (!pullRequestId || !repositoryId) return;

  let internalPrId: string | null = null;
  let internalRepoId: string | null = null;

  // Find the internal repository
  const repo = await prisma.githubRepository.findUnique({
    where: { githubRepoId: repositoryId }
  });

  if (repo && raw) {
    internalRepoId = repo.id;
    let state = raw.state?.toUpperCase() || "OPEN";
    if (raw.draft) state = "DRAFT";
    if (raw.merged_at || raw.merged) state = "MERGED";

    const mergedBy =
      (typeof payload?.mergedBy === "string" && payload.mergedBy.trim() ? payload.mergedBy.trim() : undefined) ??
      (typeof raw.merged_by?.login === "string" && raw.merged_by.login.trim() ? raw.merged_by.login.trim() : undefined);

    const internalPr = await prisma.pullRequest.upsert({
      where: { githubId: pullRequestId },
      update: {
        title: raw.title,
        body: raw.body || "",
        state,
        merged: !!(raw.merged_at || raw.merged),
        mergedAt: raw.merged_at ? new Date(raw.merged_at) : null,
        ...(mergedBy !== undefined ? { mergedBy } : {}),
        headBranch: raw.head?.ref || "",
        baseBranch: raw.base?.ref || "",
        headSha: raw.head?.sha || "",
        baseSha: raw.base?.sha || ""
      },
      create: {
        githubId: pullRequestId,
        number: raw.number,
        repositoryId: repo.id,
        title: raw.title,
        body: raw.body || "",
        url: raw.html_url || "",
        state,
        authorGithubId: raw.user?.id?.toString() || "",
        authorGithubLogin: raw.user?.login || "",
        authorAvatarUrl: raw.user?.avatar_url || "",
        merged: !!(raw.merged_at || raw.merged),
        mergedAt: raw.merged_at ? new Date(raw.merged_at) : null,
        ...(mergedBy !== undefined ? { mergedBy } : {}),
        headBranch: raw.head?.ref || "",
        baseBranch: raw.base?.ref || "",
        headSha: raw.head?.sha || "",
        baseSha: raw.base?.sha || ""
      }
    });
    internalPrId = internalPr.id;

    await publishToQueue("pr.persisted", { pullRequestId: internalPr.id });
  } else {
    // Fallback if raw is missing (e.g. from manual sync trigger)
    const existingPr = await prisma.pullRequest.findUnique({
      where: { githubId: pullRequestId }
    });
    if (existingPr) {
      internalPrId = existingPr.id;
      internalRepoId = existingPr.repositoryId;
    }
  }

  if (!internalPrId || !internalRepoId) return;

  // Require the repository to be linked to at least one Pillar project
  const linkedProjectCount = await prisma.project.count({
    where: { githubRepositoryId: internalRepoId }
  });
  if (linkedProjectCount === 0) return;

  const textToParse = `${title || ""} ${body || ""}`;
  
  // Robust case-insensitive regex for finding issue mentions like "Fixes PIL-42"
  const regex = /(?:Fixes|Fix|Closes|Close|Resolves|Resolve|Related to|Related|Refs|Ref)\s+#?([A-Za-z]+-\d+)/gi;
  let match;
  const foundIssueKeys = new Set<string>();

  while ((match = regex.exec(textToParse)) !== null) {
    foundIssueKeys.add(match[1].toUpperCase()); // Standardize to uppercase
  }

  if (foundIssueKeys.size === 0) return;

  // We need to link the PR to these issues
  // The DB uses sequenceId for the second part, and project slug for the first part (e.g. PIL-42)
  for (const key of foundIssueKeys) {
    const [projectSlug, sequenceIdStr] = key.split("-");
    const sequenceId = parseInt(sequenceIdStr, 10);
    if (isNaN(sequenceId)) continue;

    // Find the issue only within projects linked to this PR's internal repository
    const issue = await prisma.issue.findFirst({
      where: {
        sequenceId,
        project: {
          slug: projectSlug,
          githubRepositoryId: internalRepoId
        }
      }
    });

    if (issue) {
      const linkResult = await prisma.pullRequestIssue.createMany({
        data: [
          {
            pullRequestId: internalPrId,
            issueId: issue.id,
            linkedBy: "AUTO"
          }
        ],
        skipDuplicates: true
      });

      if (linkResult.count === 1) {
        await publishToQueue("pr.linked_to_issue", {
          pullRequestId: internalPrId,
          issueId: issue.id
        });
      }
    }
  }
}
