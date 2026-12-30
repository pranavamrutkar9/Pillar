"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  Globe,
  Layers,
  Lock,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Tag,
  Users,
  X,
} from "lucide-react";
import { updateProjectAiSettingsAction } from "../actions/projectActions";
import WorkflowStatusesTab from "./settings/WorkflowStatusesTab";
import IssueLabelsTab from "./settings/IssueLabelsTab";
import ProjectMembersTab from "./settings/ProjectMembersTab";
import PublicSharingTab from "./settings/PublicSharingTab";
import GithubIntegrationTab from "./settings/GithubIntegrationTab";
import PublicProfileTab from "./settings/PublicProfileTab";
import type { ProjectMemberListItem } from "../actions/projectMemberActions";
import {
  SETTINGS_TABS,
  SettingsLabelRecord,
  SettingsModuleRecord,
  SettingsPermissions,
  SettingsProjectContext,
  SettingsPullRequestRecord,
  SettingsShareRecord,
  SettingsStatusRecord,
  SettingsTabId,
} from "./settings/SettingsShared";

interface ProjectSettingsProps {
  project: SettingsProjectContext;
  initialShares: SettingsShareRecord[];
  initialPullRequests: SettingsPullRequestRecord[];
  initialMembers?: ProjectMemberListItem[];
  initialModules?: SettingsModuleRecord[];
  permissions: SettingsPermissions;
  initialTab?: SettingsTabId;
}

const TAB_ICONS: Record<SettingsTabId, React.ComponentType<{ className?: string }>> = {
  statuses: Layers,
  labels: Tag,
  members: Users,
  sharing: Share2,
  github: GitBranch,
  profile: Globe,
};

export default function ProjectSettings({
  project,
  initialShares,
  initialPullRequests,
  initialMembers = [],
  initialModules = [],
  permissions,
  initialTab = "statuses",
}: ProjectSettingsProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [statuses, setStatuses] = useState<SettingsStatusRecord[]>(
    project.issueStatuses || []
  );
  const [labels, setLabels] = useState<SettingsLabelRecord[]>(project.issueLabels || []);
  const [members, setMembers] = useState<ProjectMemberListItem[]>(initialMembers);
  const [shares, setShares] = useState<SettingsShareRecord[]>(initialShares);
  const [aiAssistEnabled, setAiAssistEnabled] = useState<boolean>(
    project.aiAssistEnabled ?? true
  );
  const [isSavingAiSwitch, setIsSavingAiSwitch] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);

  const [prevProjectStatuses, setPrevProjectStatuses] = useState(project.issueStatuses);
  const [prevProjectLabels, setPrevProjectLabels] = useState(project.issueLabels);
  const [prevInitialShares, setPrevInitialShares] = useState(initialShares);

  if (project.issueStatuses !== prevProjectStatuses) {
    setPrevProjectStatuses(project.issueStatuses);
    setStatuses(project.issueStatuses || []);
  }
  if (project.issueLabels !== prevProjectLabels) {
    setPrevProjectLabels(project.issueLabels);
    setLabels(project.issueLabels || []);
  }
  if (initialShares !== prevInitialShares) {
    setPrevInitialShares(initialShares);
    setShares(initialShares);
  }

  const handleSelectTab = (tabId: SettingsTabId) => {
    setActiveTab(tabId);
    setFeedback(null);

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tabId);
      window.history.replaceState(null, "", url.toString());
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (index + delta + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    const nextTabId = SETTINGS_TABS[nextIndex].id;
    handleSelectTab(nextTabId);
    document.getElementById(`settings-tab-${nextTabId}`)?.focus();
  };

  const getTabBadge = (tabId: SettingsTabId): string | null => {
    switch (tabId) {
      case "statuses":
        return String(statuses.length);
      case "labels":
        return String(labels.length);
      case "members":
        return String(members.length);
      case "sharing":
        return permissions.isWorkspaceAdmin ? String(shares.length) : null;
      case "github":
        return project.githubRepositoryId ? "Linked" : "Unlinked";
      case "profile":
        return project.techStack?.length ? String(project.techStack.length) : null;
    }
  };

  const handleToggleAiAssist = async () => {
    if (!permissions.isProjectAdmin || isSavingAiSwitch) return;
    const nextValue = !aiAssistEnabled;
    setIsSavingAiSwitch(true);
    setFeedback(null);
    const res = await updateProjectAiSettingsAction(project.id, nextValue);
    setIsSavingAiSwitch(false);
    if (!res.success) {
      setFeedback({ type: "error", message: res.error });
      return;
    }
    setAiAssistEnabled(res.data.aiAssistEnabled);
    setFeedback({
      type: "success",
      message: res.data.aiAssistEnabled
        ? "External AI onboarding summaries enabled."
        : "External AI onboarding summaries turned off. Summaries will stay deterministic.",
    });
  };

  const activeMeta =
    SETTINGS_TABS.find((tab) => tab.id === activeTab) ?? SETTINGS_TABS[0];

  return (
    <div className="w-full max-w-5xl mx-auto flex-1 min-h-0 flex flex-col gap-3.5 lg:h-full lg:overflow-hidden">
      {/* Compact Page Header */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-border/60">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <Settings className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-semibold tracking-tight text-foreground leading-tight">
                Project Settings
              </h1>
              <span className="text-[11px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted border border-border">
                {project.slug}
              </span>
              {project.isHackathonMode && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/25">
                  Hackathon Mode
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground truncate mt-0.5">
              {activeMeta.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          {permissions.isProjectAdmin ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-card text-[11px] font-medium text-muted-foreground">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              <span>{permissions.isWorkspaceAdmin ? "Workspace Admin" : "Project Admin"}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-muted/40 text-[11px] font-medium text-muted-foreground">
              <Lock className="w-3.5 h-3.5" />
              <span>Read-only Access</span>
            </span>
          )}
        </div>
      </div>

      {/* Variant C Horizontal Tab Navigation */}
      <div
        role="tablist"
        aria-label="Project settings categories"
        className="shrink-0 flex items-center gap-1 border-b border-border overflow-x-auto no-scrollbar"
      >
        {SETTINGS_TABS.map((tab, index) => {
          const Icon = TAB_ICONS[tab.id];
          const isActive = activeTab === tab.id;
          const badge = getTabBadge(tab.id);

          return (
            <button
              key={tab.id}
              id={`settings-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`settings-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => handleSelectTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 -mb-px transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-md ${
                isActive
                  ? "border-primary text-foreground bg-muted/35 font-semibold"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/20"
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${
                  isActive ? "text-primary" : "text-muted-foreground"
                }`}
              />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>

              {badge !== null && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono leading-none ${
                    tab.id === "github" && project.githubRepositoryId
                      ? "bg-primary/10 text-primary border border-primary/20"
                      : isActive
                      ? "bg-background text-foreground border border-border"
                      : "bg-muted text-muted-foreground border border-border/60"
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`shrink-0 px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === "error"
              ? "bg-red-500/10 border-red-500/25 text-red-500 dark:text-red-400"
              : "bg-primary/10 border-primary/25 text-primary"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Category Panel (Only selected tab rendered) */}
      <div
        id={`settings-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
        className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-0.5 pb-4 space-y-4"
      >
        <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>AI onboarding summaries</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Send project text (ADRs, comments) to external AI providers to write onboarding
              summaries. Turn off to keep everything deterministic.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={aiAssistEnabled}
            aria-label="Toggle AI onboarding summaries"
            disabled={!permissions.isProjectAdmin || isSavingAiSwitch}
            onClick={handleToggleAiAssist}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer ${
              aiAssistEnabled
                ? "bg-primary border-primary"
                : "bg-muted border-border"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-background shadow-xs transition-transform ${
                aiAssistEnabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        {activeTab === "statuses" && (
          <WorkflowStatusesTab
            projectId={project.id}
            statuses={statuses}
            canManage={permissions.isProjectAdmin}
            onStatusesChange={setStatuses}
            onNotify={setFeedback}
          />
        )}

        {activeTab === "labels" && (
          <IssueLabelsTab
            projectId={project.id}
            labels={labels}
            canManage={permissions.isProjectAdmin}
            onLabelsChange={setLabels}
            onNotify={setFeedback}
          />
        )}

        {activeTab === "members" && (
          <ProjectMembersTab
            projectId={project.id}
            initialMembers={members}
            workspaceMembers={project.workspace?.members || []}
            modules={initialModules}
            canManage={permissions.isProjectAdmin}
            onMembersChange={setMembers}
            onNotify={setFeedback}
          />
        )}

        {activeTab === "sharing" && (
          <PublicSharingTab
            workspaceId={project.workspaceId}
            projectId={project.id}
            shares={shares}
            canManageShares={permissions.isWorkspaceAdmin}
            onSharesChange={setShares}
            onNotify={setFeedback}
          />
        )}

        {activeTab === "github" && (
          <GithubIntegrationTab
            projectId={project.id}
            githubRepositoryId={project.githubRepositoryId}
            initialMergedStatusId={project.githubMergedStatusId}
            statuses={statuses}
            pullRequests={initialPullRequests}
            canManage={permissions.isProjectAdmin}
            onNotify={setFeedback}
          />
        )}

        {activeTab === "profile" && (
          <PublicProfileTab
            workspaceId={project.workspaceId}
            projectId={project.id}
            projectName={project.name}
            initialShowcasePolicy={project.showcasePolicy ?? "NONE"}
            initialTechStack={project.techStack ?? []}
            isWorkspaceAdmin={permissions.isWorkspaceAdmin}
            isProjectAdmin={permissions.isProjectAdmin}
            onNotify={setFeedback}
          />
        )}
      </div>
    </div>
  );
}
