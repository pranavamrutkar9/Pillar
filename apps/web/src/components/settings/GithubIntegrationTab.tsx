"use client";

import React, { useState } from "react";
import {
  Check,
  ExternalLink,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Lock,
  RefreshCw,
} from "lucide-react";
import {
  triggerGithubSyncAction,
  updateGithubSettingsAction,
} from "../../actions/githubActions";
import { SettingsPullRequestRecord, SettingsStatusRecord } from "./SettingsShared";

interface GithubIntegrationTabProps {
  projectId: string;
  githubRepositoryId: string | null | undefined;
  initialMergedStatusId: string | null | undefined;
  statuses: SettingsStatusRecord[];
  pullRequests: SettingsPullRequestRecord[];
  canManage: boolean;
  onNotify: (feedback: { type: "error" | "success"; message: string } | null) => void;
}

export default function GithubIntegrationTab({
  projectId,
  githubRepositoryId,
  initialMergedStatusId,
  statuses,
  pullRequests,
  canManage,
  onNotify,
}: GithubIntegrationTabProps) {
  const [mergedStatusId, setMergedStatusId] = useState(initialMergedStatusId || "");
  const [savedMergedStatusId, setSavedMergedStatusId] = useState(initialMergedStatusId || "");
  const [isSavingRule, setIsSavingRule] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const githubAppName = process.env.NEXT_PUBLIC_GITHUB_APP_NAME || "pillar-local-dev";
  const installUrl = `https://github.com/apps/${githubAppName}/installations/new`;

  const getErrorMessage = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  const handleSaveTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || isSavingRule) return;

    setIsSavingRule(true);
    onNotify(null);
    try {
      const nextValue = mergedStatusId || null;
      await updateGithubSettingsAction(projectId, { githubMergedStatusId: nextValue });
      setSavedMergedStatusId(mergedStatusId);
      onNotify({ type: "success", message: "Saved PR merge automation rule." });
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to update GitHub transition settings"),
      });
    } finally {
      setIsSavingRule(false);
    }
  };

  const handleSync = async () => {
    if (!canManage || isSyncing) return;
    setIsSyncing(true);
    onNotify(null);
    try {
      await triggerGithubSyncAction(projectId);
      onNotify({ type: "success", message: "Queued GitHub repository synchronization." });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to trigger GitHub sync") });
    } finally {
      setIsSyncing(false);
    }
  };

  if (!githubRepositoryId) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-muted-foreground" />
              <span>No GitHub Repository Linked</span>
            </h2>
            <p className="text-xs text-muted-foreground max-w-xl leading-relaxed">
              Install the Pillar GitHub App on your account or organization to sync pull requests and
              automate issue status transitions when pull requests are merged.
            </p>
          </div>

          {canManage && (
            <a
              href={installUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity shrink-0 self-start sm:self-auto"
            >
              <span>Install GitHub Integration</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="rounded-lg border border-dashed border-border bg-muted/20 p-3.5 text-xs text-muted-foreground leading-relaxed">
          {canManage ? (
            <span>
              Once a repository is linked to this project via the GitHub App installation, PR sync
              controls and merge transition rules will appear here automatically.
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              Only Project or Workspace Admins can configure GitHub integrations.
            </span>
          )}
        </div>
      </div>
    );
  }

  const isRuleDirty = mergedStatusId !== savedMergedStatusId;

  return (
    <div className="space-y-4">
      {/* Connected Repo Status Card */}
      <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-primary/10 border border-primary/25 text-primary text-[11px] font-medium">
              <Check className="w-3 h-3" />
              <span>Repository Linked</span>
            </span>
            <span className="text-[11px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted border border-border truncate max-w-xs">
              {githubRepositoryId}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Pull requests referencing issue sequence IDs automatically associate with issues in this
            project.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canManage ? (
            <button
              type="button"
              onClick={handleSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Syncing..." : "Sync Now"}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="w-3.5 h-3.5" />
              Read-only
            </span>
          )}
        </div>
      </div>

      {/* PR Merge Automation Rule */}
      <form
        onSubmit={handleSaveTransition}
        className="rounded-xl border border-border bg-card p-4 space-y-3"
      >
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <GitMerge className="w-4 h-4 text-primary" />
            <span>PR Merge Automation</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Automatically move linked issues to a target workflow stage when their pull request merges.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 pt-1">
          <div className="flex-1 max-w-sm space-y-1">
            <label
              htmlFor="github-merged-status"
              className="block text-[11px] font-medium text-muted-foreground"
            >
              Target Status on PR Merge
            </label>
            <select
              id="github-merged-status"
              value={mergedStatusId}
              onChange={(e) => setMergedStatusId(e.target.value)}
              disabled={!canManage || isSavingRule}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60 cursor-pointer"
            >
              <option value="">-- No automatic transition --</option>
              {statuses.map((status) => (
                <option key={status.id} value={status.id}>
                  {status.name}
                  {status.isDone ? " (Done)" : ""}
                </option>
              ))}
            </select>
          </div>

          {canManage && (
            <button
              type="submit"
              disabled={isSavingRule || !isRuleDirty}
              className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-50 shrink-0 self-start sm:self-auto"
            >
              {isSavingRule ? "Saving..." : "Save Transition Rule"}
            </button>
          )}
        </div>
      </form>

      {/* Recent Pull Requests */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <GitPullRequest className="w-3.5 h-3.5 text-muted-foreground" />
            <span>Synced Pull Requests</span>
          </h3>
          <span className="text-[11px] font-mono text-muted-foreground">
            {pullRequests.length} total
          </span>
        </div>

        {pullRequests.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No pull requests synced for this repository yet.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {pullRequests.slice(0, 8).map((pr) => (
              <a
                key={pr.id}
                href={pr.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-muted/25 transition-colors group"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                    #{pr.number}
                  </span>
                  <span className="text-xs font-medium text-foreground truncate group-hover:text-primary transition-colors">
                    {pr.title}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {pr.issues && pr.issues.length > 0 && (
                    <span className="hidden sm:inline text-[11px] font-mono text-muted-foreground">
                      {pr.issues.map((item) => `#${item.issue.sequenceId}`).join(", ")}
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                      pr.merged
                        ? "bg-primary/10 text-primary border-primary/25"
                        : pr.state === "OPEN"
                        ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                        : "bg-muted text-muted-foreground border-border"
                    }`}
                  >
                    {pr.merged ? "Merged" : pr.state}
                  </span>
                  <ExternalLink className="w-3 h-3 text-muted-foreground group-hover:text-foreground" />
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
