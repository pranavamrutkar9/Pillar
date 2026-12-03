import React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Lock } from "lucide-react";

export type RfcStatus = "DRAFT" | "IN_REVIEW" | "ACCEPTED" | "IMPLEMENTED";
export type RfcVoteType = "APPROVE" | "REQUEST_CHANGES" | "ABSTAIN";
export type RfcTaskStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED";

export interface RfcAuthor {
  id: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface RfcVoteRecord {
  id: string;
  rfcId: string;
  userId: string;
  vote: RfcVoteType;
  createdAt: string;
  updatedAt: string;
}

export interface RfcSectionRecord {
  id: string;
  rfcId: string;
  title: string;
  content: string;
  position: number;
  createdAt: string;
  updatedAt: string;
  _count?: { comments: number };
}

export interface RfcTaskRecord {
  id: string;
  rfcId: string;
  description: string;
  status: RfcTaskStatus;
  generatedIssueId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RfcModuleRecord {
  id: string;
  rfcId: string;
  moduleId: string;
  createdAt: string;
  module: {
    id: string;
    name: string;
    description?: string | null;
  };
}

export interface RfcSummary {
  id: string;
  projectId: string;
  title: string;
  summary: string | null;
  status: RfcStatus;
  authorId: string;
  createdAt: string;
  updatedAt: string;
  author?: RfcAuthor | null;
  votes?: RfcVoteRecord[];
}

export interface RfcDetailRecord extends RfcSummary {
  sections?: RfcSectionRecord[];
  tasks?: RfcTaskRecord[];
  modules?: RfcModuleRecord[];
}

export interface RfcProjectMember {
  userId: string;
  role?: string;
  user?: { email?: string | null; username?: string | null };
}

export interface RfcProjectContext {
  id: string;
  name?: string;
  slug?: string;
  members?: RfcProjectMember[];
  workspace?: { members?: RfcProjectMember[] };
}

const ROLE_WEIGHT: Record<string, number> = {
  ADMIN: 3,
  MEMBER: 2,
  VIEWER: 1,
};

export function canUserManageRfcs(
  project: RfcProjectContext,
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

export function formatRfcShortId(id: string): string {
  if (!id) return "RFC";
  const tail = id.length > 6 ? id.slice(-6).toUpperCase() : id.toUpperCase();
  return `RFC-${tail}`;
}

const STATUS_STYLES: Record<
  RfcStatus,
  { label: string; className: string; dotClass: string }
> = {
  DRAFT: {
    label: "Draft",
    className: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25",
    dotClass: "bg-sky-500",
  },
  IN_REVIEW: {
    label: "In Review",
    className: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
    dotClass: "bg-amber-500",
  },
  ACCEPTED: {
    label: "Accepted",
    className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    dotClass: "bg-emerald-500",
  },
  IMPLEMENTED: {
    label: "Implemented",
    className: "bg-primary/10 text-primary border-primary/25",
    dotClass: "bg-primary",
  },
};

export function RfcStatusBadge({ status }: { status: RfcStatus | string }) {
  const style = STATUS_STYLES[status as RfcStatus] ?? {
    label: status.replace("_", " "),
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

export function RfcRouteFeedback({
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
      <div className="bg-card text-card-foreground border border-border rounded-xl p-8 text-center shadow-2xs space-y-4">
        <div
          className={`w-10 h-10 rounded-lg mx-auto flex items-center justify-center border ${
            isUnauthorized
              ? "bg-primary/10 border-primary/25 text-primary"
              : "bg-destructive/10 border-destructive/25 text-destructive"
          }`}
        >
          {isUnauthorized ? <Lock className="w-4.5 h-4.5" /> : <AlertCircle className="w-4.5 h-4.5" />}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-base font-semibold text-foreground">
            {isUnauthorized
              ? "Project Membership Required"
              : "Unable to Load Requests for Comments"}
          </h1>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-md mx-auto">
            {isUnauthorized
              ? "RFC proposals and review workflows are restricted to authenticated project members with Member or Admin permissions."
              : "We could not retrieve RFC data from the server right now. Please try again in a moment."}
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
