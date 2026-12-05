import { prisma } from "../../db/client.js";
import { eventService } from "../../services/event.service.js";

export async function handleIssueEvent(eventType: string, payload: any) {
  // Only process PR merged events
  if (eventType !== "github.pr.merged") return;

  const { pullRequestId, repositoryId } = payload;
  if (!pullRequestId || !repositoryId) return;

  // Find the internal PR
  const pr = await prisma.pullRequest.findFirst({
    where: { githubId: pullRequestId },
    include: { issues: { include: { issue: { include: { project: true } } } } }
  });

  if (!pr) return;

  // Credit order: PR author (User.githubId = pr.authorGithubId), then issue.assigneeId.
  const prAuthor = pr.authorGithubId
    ? await prisma.user.findUnique({
        where: { githubId: pr.authorGithubId },
        select: { id: true }
      })
    : null;

  // Transition issues if project has githubMergedStatusId set
  for (const link of pr.issues) {
    const issue = link.issue;
    const project = issue.project;

    if (project.githubMergedStatusId && issue.statusId !== project.githubMergedStatusId) {
      const targetStatus = await prisma.issueStatus.findUnique({
        where: { id: project.githubMergedStatusId }
      });

      if (targetStatus) {
        const creditedUserId = prAuthor?.id ?? issue.assigneeId ?? undefined;
        const actorId = creditedUserId ?? project.createdBy;

        const newValue: Record<string, any> = {
          statusId: targetStatus.id,
          reason: `PR #${pr.number} merged`,
          autoClosedByPr: true,
          pullRequestId: pr.id
        };
        if (creditedUserId) {
          newValue.creditedUserId = creditedUserId;
        }

        const activityId = await prisma.$transaction(async (tx) => {
          await tx.issue.update({
            where: { id: issue.id },
            data: { statusId: targetStatus.id }
          });

          const activity = await tx.issueActivity.create({
            data: {
              issueId: issue.id,
              actorId,
              action: "STATUS_UPDATED",
              oldValue: { statusId: issue.statusId },
              newValue
            }
          });

          return activity.id;
        });

        await eventService.emit(
          "issue.updated",
          {
            issueId: issue.id,
            activityId,
            changes: { statusId: targetStatus.id }
          },
          { projectId: project.id, actorId }
        );

        console.log(`[GithubIssueWorker] Transitioned issue ${issue.sequenceId} to ${targetStatus.name}`);
      }
    }
  }
}
