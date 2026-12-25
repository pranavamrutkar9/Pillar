import { prisma } from "../db/client.js";
import { emit as publishToQueue } from "../events/eventBus.js";
import { showcaseCacheService } from "./showcaseCache.service.js";

async function publishOrThrow(eventType: string, payload: any): Promise<void> {
  const published = await publishToQueue(eventType, payload);
  if (!published) {
    throw new Error("Event bus unavailable");
  }
}

// Define the payload structure for internal Github events
export type GithubEventPayload = {
  repositoryId: string;
  pullRequestId?: string;
  issueKeys?: string[];
  author?: string;
  mergedBy?: string;
  mergedAt?: string;
  requestedReviewer?: string;
  checkName?: string;
  state?: string;
  [key: string]: any;
};

export const githubService = {
  /**
   * Process and normalize raw webhook events from GitHub, then emit internally.
   */
  async processWebhookEvent(event: string, payload: any) {
    // Determine internal event name based on GitHub webhook event type and action
    const action = payload.action;
    
    // Default to pushing the raw payload for now if we don't have a specific mapping, 
    // but the workers will be designed to handle the specific ones.
    
    if (event === "pull_request") {
      const repoId = payload.repository.id.toString();
      const prId = payload.pull_request.id.toString();
      const author = payload.pull_request.user.login;
      
      const internalPayload: GithubEventPayload = {
        repositoryId: repoId,
        pullRequestId: prId,
        author,
        title: payload.pull_request.title,
        body: payload.pull_request.body,
        raw: payload.pull_request
      };

      if (action === "opened" || action === "reopened") {
        await publishOrThrow("github.pr.opened", internalPayload);
      } else if (action === "closed" && payload.pull_request.merged) {
        internalPayload.mergedBy = payload.sender?.login;
        internalPayload.mergedAt = payload.pull_request.merged_at;
        await publishOrThrow("github.pr.merged", internalPayload);
      } else if (action === "closed") {
        await publishOrThrow("github.pr.closed", internalPayload);
      } else if (action === "review_requested") {
        internalPayload.requestedReviewer = payload.requested_reviewer?.login;
        await publishOrThrow("github.review.requested", internalPayload);
      }
    } else if (event === "pull_request_review") {
      const repoId = payload.repository.id.toString();
      const prId = payload.pull_request.id.toString();
      if (action === "submitted") {
        await publishOrThrow("github.review.submitted", {
          repositoryId: repoId,
          pullRequestId: prId,
          author: payload.review.user.login,
          state: payload.review.state,
          raw: payload.review
        });
      }
    } else if (event === "check_run") {
      const repoId = payload.repository.id.toString();
      await publishOrThrow("github.check.updated", {
        repositoryId: repoId,
        checkName: payload.check_run.name,
        state: payload.check_run.conclusion || payload.check_run.status,
        raw: payload.check_run
      });
    } else if (event === "push") {
      const repoId = payload.repository.id.toString();
      await publishOrThrow("github.push", {
        repositoryId: repoId,
        ref: payload.ref,
        commits: payload.commits,
        author: payload.sender?.login
      });
    } else if (event === "installation") {
      if (action === "created") {
        await publishOrThrow("github.installation.created", {
          installationId: payload.installation.id.toString(),
          accountName: payload.installation.account.login,
          accountType: payload.installation.account.type,
          ownerId: payload.installation.account.id.toString(),
          repositories: payload.repositories
        });
      }
    } else if (event === "repository") {
      const repoId = payload.repository?.id?.toString();
      if (!repoId) return;

      const updateData: {
        visibility?: string;
        fullName?: string;
        name?: string;
        owner?: string;
      } = {};

      if (action === "publicized") {
        updateData.visibility = "public";
      } else if (action === "privatized") {
        updateData.visibility = "private";
      } else if (action === "renamed") {
        if (typeof payload.repository?.full_name === "string" && payload.repository.full_name.length > 0) {
          updateData.fullName = payload.repository.full_name;
          const [derivedOwner] = payload.repository.full_name.split("/");
          if (derivedOwner) {
            updateData.owner = derivedOwner;
          }
        }
        if (typeof payload.repository?.name === "string" && payload.repository.name.length > 0) {
          updateData.name = payload.repository.name;
        }
        if (typeof payload.repository?.owner?.login === "string" && payload.repository.owner.login.length > 0) {
          updateData.owner = payload.repository.owner.login;
        }
      } else {
        return;
      }

      if (Object.keys(updateData).length === 0) return;

      const existingRepo = await prisma.githubRepository.findUnique({
        where: { githubRepoId: repoId },
        select: { id: true },
      });
      if (!existingRepo) return;

      await prisma.githubRepository.update({
        where: { id: existingRepo.id },
        data: updateData,
      });

      const linkedProjects = await prisma.project.findMany({
        where: { githubRepositoryId: existingRepo.id },
        select: { id: true },
      });

      if (linkedProjects.length > 0) {
        await showcaseCacheService.invalidateProjectShowcases(
          linkedProjects.map((p) => p.id)
        );
      }
    }
  }
};
