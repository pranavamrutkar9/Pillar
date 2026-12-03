import React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Lock } from "lucide-react";

export type AdrStatus = "PROPOSED" | "ACCEPTED" | "DEPRECATED" | "SUPERSEDED";

export interface AdrAuthor {
  id: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface AdrSummary {
  id: string;
  projectId: string;
  title: string;
  context: string;
  decision: string;
  alternatives: string | null;
  consequences: string | null;
  status: AdrStatus;
  authorId: string;
  supersededById: string | null;
  createdAt: string;
  updatedAt: string;
  author?: AdrAuthor | null;
}

export interface AdrLinkedIssue {
  id: string;
  adrId: string;
  issueId: string;
  createdAt: string;
  issue: {
    id: string;
    sequenceId: number;
    title: string;
    priority?: string;
    statusId?: string;
  };
}

export interface AdrLinkedModule {
  id: string;
  adrId: string;
  moduleId: string;
  createdAt: string;
  module: {
    id: string;
    name: string;
    description?: string | null;
  };
}

export interface AdrLinkedPullRequest {
  id: string;
  adrId: string;
  pullRequestId: string;
  createdAt: string;
  pullRequest: {
    id: string;
    number: number;
    title: string;
    url: string;
    state: string;
    merged?: boolean;
  };
}

export interface AdrDetailRecord extends AdrSummary {
  supersededBy?: AdrSummary | null;
  supersedes?: AdrSummary[];
  issues?: AdrLinkedIssue[];
  modules?: AdrLinkedModule[];
  pullRequests?: AdrLinkedPullRequest[];
}

export interface ProjectMemberRecord {
  userId: string;
  role?: string;
  user?: { email?: string | null; username?: string | null };
}

export interface AdrProjectContext {
  id: string;
  name?: string;
  slug?: string;
  members?: ProjectMemberRecord[];
  workspace?: { members?: ProjectMemberRecord[] };
}

const ROLE_WEIGHT: Record<string, number> = {
  ADMIN: 3,
  MEMBER: 2,
  VIEWER: 1,
};

export function canUserManageAdrs(
  project: AdrProjectContext,
  sessionUser: { id?: string; email?: string | null } | null | undefined,
  isViewer: boolean
): boolean {
  if (isViewer || !sessionUser) return false;
  const userId = sessionUser.id;
  const userEmail = sessionUser.email;

  const pMember = project.members?.find(
    (m) => m.userId === userId || (userEmail && m.user?.email === userEmail)
  );
  const wMember = project.workspace?.members?.find(
    (m) => m.userId === userId || (userEmail && m.user?.email === userEmail)
  );

  if (!pMember && !wMember) return true;

  const pWeight = pMember?.role ? ROLE_WEIGHT[pMember.role] ?? 0 : 0;
  const wWeight = wMember?.role ? ROLE_WEIGHT[wMember.role] ?? 0 : 0;
  return Math.max(pWeight, wWeight) >= ROLE_WEIGHT.MEMBER;
}

export function formatAdrShortId(id: string): string {
  if (!id) return "—";
  return id.length > 8 ? id.slice(-6).toUpperCase() : id.toUpperCase();
}

const STATUS_STYLES: Record<AdrStatus, { label: string; className: string; dotClass: string }> = {
  PROPOSED: {
    label: "Proposed",
    className: "bg-sky-500/10 text-sky-400 border-sky-500/20",
    dotClass: "bg-sky-400",
  },
  ACCEPTED: {
    label: "Accepted",
    className: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    dotClass: "bg-emerald-400",
  },
  DEPRECATED: {
    label: "Deprecated",
    className: "bg-rose-500/10 text-rose-400 border-rose-500/20",
    dotClass: "bg-rose-400",
  },
  SUPERSEDED: {
    label: "Superseded",
    className: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
    dotClass: "bg-amber-500",
  },
};

export function AdrStatusBadge({ status }: { status: AdrStatus | string }) {
  const style = STATUS_STYLES[status as AdrStatus] ?? {
    label: status,
    className: "bg-muted text-muted-foreground border-border",
    dotClass: "bg-muted-foreground",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md border shrink-0 ${style.className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dotClass}`} />
      <span>{style.label}</span>
    </span>
  );
}

export function AdrRouteFeedback({
  kind,
  backHref,
  backLabel,
}: {
  kind: "unauthorized" | "error";
  backHref: string;
  backLabel: string;
}) {
  const isUnauthorized = kind === "unauthorized";

  return (
    <div className="w-full max-w-xl mx-auto my-auto py-12">
      <div className="bg-card text-card-foreground border border-border rounded-2xl p-8 text-center shadow-2xs space-y-4">
        <div
          className={`w-11 h-11 rounded-xl mx-auto flex items-center justify-center border ${
            isUnauthorized
              ? "bg-primary/10 border-primary/25 text-primary"
              : "bg-destructive/10 border-destructive/25 text-destructive"
          }`}
        >
          {isUnauthorized ? <Lock className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-base font-semibold text-foreground">
            {isUnauthorized
              ? "Project Membership Required"
              : "Unable to Load Architecture Decision Records"}
          </h1>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-md mx-auto">
            {isUnauthorized
              ? "Architecture Decision Records are restricted to authenticated project members with Member or Admin permissions."
              : "We could not retrieve ADR data from the server right now. Please try again in a moment."}
          </p>
        </div>

        <div className="pt-2">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-medium text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
