"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  ArrowUpRight,
  Check,
  GitPullRequest,
  Layers,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { supersedeAdrAction, updateAdrStatusAction } from "../actions/adrActions";
import {
  AdrDetailRecord,
  AdrProjectContext,
  AdrStatus,
  AdrStatusBadge,
  AdrSummary,
  formatAdrShortId,
} from "./AdrShared";

interface ClientAdrDetailProps {
  project: AdrProjectContext;
  adr: AdrDetailRecord;
  allAdrs?: AdrSummary[];
  canManage: boolean;
}

const STATUS_DESCRIPTIONS: Record<AdrStatus, string> = {
  PROPOSED: "Awaiting acceptance by the team.",
  ACCEPTED: "Active standard for this project.",
  DEPRECATED: "Retired decision; kept for historical context.",
  SUPERSEDED: "Replaced by a newer accepted ADR.",
};

export default function ClientAdrDetail({
  project,
  adr,
  allAdrs = [],
  canManage,
}: ClientAdrDetailProps) {
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);
  const [showSupersede, setShowSupersede] = useState(false);
  const [replacementId, setReplacementId] = useState("");
  const [error, setError] = useState("");

  const isProposed = adr.status === "PROPOSED";
  const isAccepted = adr.status === "ACCEPTED";
  const isSuperseded = adr.status === "SUPERSEDED";

  const shortId = formatAdrShortId(adr.id);
  const projectSlug = project.slug || "PRJ";

  const supersedingCandidates = useMemo(
    () => allAdrs.filter((a) => a.status === "ACCEPTED" && a.id !== adr.id),
    [allAdrs, adr.id]
  );

  const handleStatusChange = async (newStatus: "ACCEPTED" | "DEPRECATED") => {
    if (isUpdating) return;
    setIsUpdating(true);
    setError("");
    try {
      await updateAdrStatusAction(project.id, adr.id, newStatus);
      router.refresh();
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "";
      setError(
        raw && !/internal server error|econnrefused|fetch failed/i.test(raw)
          ? raw
          : "Unable to update ADR status right now. Please try again."
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSupersede = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdating || !replacementId) return;
    setIsUpdating(true);
    setError("");
    try {
      await supersedeAdrAction(project.id, adr.id, replacementId);
      setShowSupersede(false);
      setReplacementId("");
      router.refresh();
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "";
      setError(
        raw && !/internal server error|econnrefused|fetch failed/i.test(raw)
          ? raw
          : "Unable to supersede ADR right now. Please try again."
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const formatDate = (value: string | undefined) => {
    if (!value) return "—";
    try {
      return format(new Date(value), "MMM d, yyyy");
    } catch {
      return "—";
    }
  };

  const linkedModules = adr.modules || [];
  const linkedIssues = adr.issues || [];
  const linkedPullRequests = adr.pullRequests || [];
  const supersededRecords = adr.supersedes || [];
  const hasAnyRelation =
    Boolean(adr.supersededBy) ||
    supersededRecords.length > 0 ||
    linkedModules.length > 0 ||
    linkedIssues.length > 0 ||
    linkedPullRequests.length > 0;

  return (
    <div className="w-full max-w-6xl mx-auto pb-10 space-y-5">
      {/* Top Breadcrumb Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
          <Link
            href={`/projects/${project.id}/adrs`}
            className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors font-medium shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ADRs</span>
          </Link>
          <span className="text-border select-none">/</span>
          <span
            title={adr.id}
            className="font-mono text-[11px] text-muted-foreground truncate"
          >
            {shortId}
          </span>
        </div>

        <AdrStatusBadge status={adr.status} />
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 bg-destructive/10 text-destructive border border-destructive/30 rounded-lg text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Two-Column Editorial Document + Metadata Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_300px] gap-8 lg:gap-10 items-start">
        {/* Left Main Document Canvas (flat, readable, zero nested boxes) */}
        <article className="min-w-0 space-y-7">
          <header className="space-y-2.5">
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-foreground leading-snug break-words">
              {adr.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{adr.author?.username || "Unknown"}</span>
              <span className="text-border">·</span>
              <span>Created {formatDate(adr.createdAt)}</span>
              {adr.updatedAt && adr.updatedAt !== adr.createdAt && (
                <>
                  <span className="text-border">·</span>
                  <span>Updated {formatDate(adr.updatedAt)}</span>
                </>
              )}
            </div>
          </header>

          {isSuperseded && adr.supersededBy && (
            <div className="py-2.5 px-3.5 rounded-lg border border-amber-500/25 bg-amber-500/5 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <RefreshCw className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="text-muted-foreground shrink-0">Superseded by</span>
                <Link
                  href={`/projects/${project.id}/adrs/${adr.supersededBy.id}`}
                  className="font-medium text-foreground hover:text-primary hover:underline truncate"
                >
                  {adr.supersededBy.title}
                </Link>
              </div>
              <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </div>
          )}

          {/* Decision Context */}
          <section className="space-y-2 pt-5 border-t border-border/60">
            <h2 className="text-sm font-semibold text-foreground">
              Decision Context
            </h2>
            <p className="text-sm leading-7 text-foreground/85 whitespace-pre-wrap break-words">
              {adr.context}
            </p>
          </section>

          {/* Considered Options */}
          {adr.alternatives && (
            <section className="space-y-2 pt-5 border-t border-border/60">
              <h2 className="text-sm font-semibold text-foreground">
                Considered Options
              </h2>
              <div className="text-sm leading-7 text-foreground/85 whitespace-pre-wrap break-words">
                {adr.alternatives}
              </div>
            </section>
          )}

          {/* Decision Outcome */}
          <section className="space-y-2 pt-5 border-t border-border/60">
            <h2 className="text-sm font-semibold text-foreground">
              Decision Outcome
            </h2>
            <div className="pl-4 border-l-2 border-primary/50 text-sm leading-7 text-foreground whitespace-pre-wrap break-words">
              {adr.decision}
            </div>
          </section>

          {/* Consequences */}
          {adr.consequences && (
            <section className="space-y-2 pt-5 border-t border-border/60">
              <h2 className="text-sm font-semibold text-foreground">
                Consequences
              </h2>
              <p className="text-sm leading-7 text-foreground/85 whitespace-pre-wrap break-words">
                {adr.consequences}
              </p>
            </section>
          )}
        </article>

        {/* Right Metadata & Lifecycle Rail */}
        <aside className="min-w-0 lg:border-l lg:border-border/60 lg:pl-6 space-y-6">
          {/* Status & Lifecycle Actions */}
          <section className="space-y-3">
            <div className="text-xs font-medium text-muted-foreground">Status</div>
            <div className="space-y-1.5">
              <AdrStatusBadge status={adr.status} />
              <p className="text-xs text-muted-foreground leading-relaxed">
                {STATUS_DESCRIPTIONS[adr.status] ??
                  "Current architectural decision record state."}
              </p>
            </div>

            {canManage && isProposed && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => handleStatusChange("ACCEPTED")}
                  disabled={isUpdating}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-foreground text-background hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  {isUpdating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{isUpdating ? "Accepting..." : "Accept Decision"}</span>
                </button>
              </div>
            )}

            {canManage && isAccepted && (
              <div className="pt-1 space-y-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSupersede((v) => !v)}
                    disabled={isUpdating}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>Supersede</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange("DEPRECATED")}
                    disabled={isUpdating}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border hover:border-destructive/40 hover:bg-destructive/10 text-xs font-medium text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Deprecate</span>
                  </button>
                </div>

                {showSupersede && (
                  <form
                    onSubmit={handleSupersede}
                    className="p-3 rounded-lg border border-border bg-card space-y-2.5"
                  >
                    <label
                      htmlFor="supersede-select"
                      className="block text-xs font-medium text-foreground"
                    >
                      Replacement ADR
                    </label>
                    {supersedingCandidates.length === 0 ? (
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        No other accepted ADRs available. Accept another ADR first.
                      </p>
                    ) : (
                      <>
                        <select
                          id="supersede-select"
                          required
                          value={replacementId}
                          onChange={(e) => setReplacementId(e.target.value)}
                          disabled={isUpdating}
                          className="w-full px-2.5 py-1.5 text-xs border border-border rounded-md bg-input/60 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                        >
                          <option value="" className="bg-popover text-popover-foreground">
                            Select accepted ADR...
                          </option>
                          {supersedingCandidates.map((candidate) => (
                            <option
                              key={candidate.id}
                              value={candidate.id}
                              className="bg-popover text-popover-foreground"
                            >
                              {candidate.title}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowSupersede(false);
                              setReplacementId("");
                            }}
                            disabled={isUpdating}
                            className="px-2 py-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isUpdating || !replacementId}
                            className="px-2.5 py-1 rounded-md text-xs font-medium bg-foreground text-background hover:opacity-90 disabled:opacity-50 cursor-pointer"
                          >
                            {isUpdating ? "Saving..." : "Confirm"}
                          </button>
                        </div>
                      </>
                    )}
                  </form>
                )}
              </div>
            )}
          </section>

          {/* Compact Properties List */}
          <section className="pt-5 border-t border-border/60 space-y-2.5 text-xs">
            <div className="text-xs font-medium text-muted-foreground">Details</div>
            <dl className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Author</dt>
                <dd className="text-foreground font-medium truncate">
                  {adr.author?.username || "Unknown"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Created</dt>
                <dd className="text-foreground font-mono text-[11px]">
                  {formatDate(adr.createdAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Updated</dt>
                <dd className="text-foreground font-mono text-[11px]">
                  {formatDate(adr.updatedAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Record ID</dt>
                <dd
                  title={adr.id}
                  className="text-muted-foreground font-mono text-[11px]"
                >
                  {shortId}
                </dd>
              </div>
            </dl>
          </section>

          {/* Related Engineering Records */}
          <section className="pt-5 border-t border-border/60 space-y-3">
            <div className="text-xs font-medium text-muted-foreground">
              Related Records
            </div>

            {!hasAnyRelation ? (
              <p className="text-xs text-muted-foreground/80">
                No linked modules, issues, or pull requests.
              </p>
            ) : (
              <div className="space-y-4">
                {(adr.supersededBy || supersededRecords.length > 0) && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-muted-foreground">Lineage</div>
                    {adr.supersededBy && (
                      <Link
                        href={`/projects/${project.id}/adrs/${adr.supersededBy.id}`}
                        className="flex items-center justify-between gap-2 py-1 text-xs text-foreground hover:text-primary transition-colors"
                      >
                        <span className="truncate">
                          Replaced by: {adr.supersededBy.title}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      </Link>
                    )}
                    {supersededRecords.map((prev) => (
                      <Link
                        key={prev.id}
                        href={`/projects/${project.id}/adrs/${prev.id}`}
                        className="flex items-center justify-between gap-2 py-1 text-xs text-foreground hover:text-primary transition-colors"
                      >
                        <span className="truncate">Supersedes: {prev.title}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}

                {linkedModules.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                      <Layers className="w-3 h-3" />
                      <span>Modules ({linkedModules.length})</span>
                    </div>
                    <ul className="space-y-1">
                      {linkedModules.map((entry) => (
                        <li key={entry.id}>
                          <Link
                            href={`/projects/${project.id}/modules/${entry.module.id}`}
                            className="flex items-center justify-between gap-2 py-1 text-xs text-foreground hover:text-primary transition-colors"
                          >
                            <span className="truncate">{entry.module.name}</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {linkedIssues.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-muted-foreground">
                      Issues ({linkedIssues.length})
                    </div>
                    <ul className="space-y-1">
                      {linkedIssues.map((entry) => (
                        <li key={entry.id}>
                          <Link
                            href={`/projects/${project.id}/issues/${entry.issue.sequenceId}`}
                            className="flex items-center justify-between gap-2 py-1 text-xs text-foreground hover:text-primary transition-colors"
                          >
                            <span className="truncate">
                              <span className="font-mono text-muted-foreground mr-1.5">
                                {projectSlug}-{entry.issue.sequenceId}
                              </span>
                              {entry.issue.title}
                            </span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {linkedPullRequests.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                      <GitPullRequest className="w-3 h-3" />
                      <span>Pull Requests ({linkedPullRequests.length})</span>
                    </div>
                    <ul className="space-y-1">
                      {linkedPullRequests.map((entry) => {
                        const pr = entry.pullRequest;
                        return (
                          <li key={entry.id}>
                            <a
                              href={pr.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 py-1 text-xs text-foreground hover:text-primary transition-colors"
                            >
                              <span className="truncate">
                                <span className="font-mono text-muted-foreground mr-1.5">
                                  #{pr.number}
                                </span>
                                {pr.title}
                              </span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
