import React from "react";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import type { ProjectShowcasePolicy } from "../../lib/profilePrivacy";

export type SettingsTabId = "statuses" | "labels" | "members" | "sharing" | "github" | "profile";

export interface SettingsStatusRecord {
  id: string;
  projectId: string;
  name: string;
  color: string | null;
  position: number;
  isDefault: boolean;
  isDone: boolean;
}

export interface SettingsLabelRecord {
  id: string;
  projectId: string;
  name: string;
  color: string | null;
}

export interface SettingsShareRecord {
  id: string;
  token: string;
  projectId: string;
  createdBy: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface SettingsPullRequestRecord {
  id: string;
  number: number;
  title: string;
  url: string;
  state: string;
  merged: boolean;
  authorGithubLogin?: string | null;
  updatedAt?: string;
  issues?: Array<{
    issue: {
      sequenceId: number;
    };
  }>;
}

export interface SettingsModuleRecord {
  id: string;
  name: string;
}

export interface SettingsMemberRecord {
  userId: string;
  role: string;
  user?: {
    id?: string;
    name?: string | null;
    email?: string | null;
    username?: string | null;
  };
}

export interface SettingsProjectContext {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description?: string | null;
  status?: string | null;
  isHackathonMode?: boolean;
  deadline?: string | null;
  githubRepositoryId?: string | null;
  githubMergedStatusId?: string | null;
  showcasePolicy?: ProjectShowcasePolicy;
  aiAssistEnabled?: boolean;
  techStack?: string[];
  issueStatuses?: SettingsStatusRecord[];
  issueLabels?: SettingsLabelRecord[];
  members?: SettingsMemberRecord[];
  workspace?: {
    id?: string;
    name?: string;
    members?: SettingsMemberRecord[];
  };
}

export interface SettingsPermissions {
  isProjectAdmin: boolean;
  isWorkspaceAdmin: boolean;
}

export const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTabId;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "statuses",
    label: "Workflow Statuses",
    shortLabel: "Statuses",
    description: "Manage issue lifecycle stages, order, colors, and default or completion flags.",
  },
  {
    id: "labels",
    label: "Issue Labels",
    shortLabel: "Labels",
    description: "Create, rename, recolor, and clean up issue categorization tags.",
  },
  {
    id: "members",
    label: "Project Members",
    shortLabel: "Members",
    description: "Manage project members, roles, assigned modules, and onboarding leads.",
  },
  {
    id: "sharing",
    label: "Public Sharing",
    shortLabel: "Sharing",
    description: "Issue and revoke read-only viewer tokens for external stakeholders.",
  },
  {
    id: "github",
    label: "GitHub Integration",
    shortLabel: "GitHub",
    description: "Configure pull request sync and automatic status transitions on merge.",
  },
  {
    id: "profile",
    label: "Public Profile",
    shortLabel: "Profile",
    description: "Configure showcase policy and project tech stack tags for contributor profiles.",
  },
];

export const COLOR_PRESETS: readonly string[] = [
  "#64748b",
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#6366f1",
  "#14b8a6",
  "#f97316",
];

export function normalizeSettingsTab(tab?: string | null): SettingsTabId {
  if (
    tab === "statuses" ||
    tab === "labels" ||
    tab === "members" ||
    tab === "sharing" ||
    tab === "github" ||
    tab === "profile"
  ) {
    return tab;
  }
  return "statuses";
}

export function resolveSettingsPermissions(
  project: SettingsProjectContext,
  sessionUser: { id?: string; email?: string | null } | null | undefined
): SettingsPermissions {
  if (!sessionUser) {
    return { isProjectAdmin: false, isWorkspaceAdmin: false };
  }

  const matchesMember = (member: SettingsMemberRecord) =>
    (sessionUser.id && member.userId === sessionUser.id) ||
    (sessionUser.email && member.user?.email === sessionUser.email);

  const projectMember = project.members?.find(matchesMember);
  const workspaceMember = project.workspace?.members?.find(matchesMember);

  const isWorkspaceAdmin = workspaceMember?.role === "ADMIN";
  const isProjectAdmin = projectMember?.role === "ADMIN" || isWorkspaceAdmin;

  return {
    isProjectAdmin,
    isWorkspaceAdmin,
  };
}

export function SettingsRouteFeedback({
  backHref,
  backLabel,
}: {
  backHref: string;
  backLabel: string;
}) {
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border border-border bg-card p-6 text-center space-y-3 shadow-xs">
        <div className="w-10 h-10 rounded-lg bg-muted border border-border flex items-center justify-center mx-auto text-muted-foreground">
          <Lock className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Settings Unavailable</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Project settings require an authenticated project account and are hidden in read-only viewer sessions.
          </p>
        </div>
        <div className="pt-1">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-muted/50 hover:bg-muted text-xs font-medium text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
