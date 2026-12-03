"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowRight,
  Calendar,
  FileText,
  Plus,
  Search,
  ThumbsDown,
  ThumbsUp,
  User,
  X,
} from "lucide-react";
import {
  formatRfcShortId,
  RfcProjectContext,
  RfcStatus,
  RfcStatusBadge,
  RfcSummary,
} from "./RfcShared";
import CreateRfcDialog from "./CreateRfcDialog";

type StatusFilter = "ALL" | RfcStatus;

interface ClientRfcsPageProps {
  project: RfcProjectContext;
  initialRfcs: RfcSummary[];
  canManage: boolean;
  currentUsername?: string | null;
}

export default function ClientRfcsPage({
  project,
  initialRfcs,
  canManage,
  currentUsername,
}: ClientRfcsPageProps) {
  const router = useRouter();
  const [rfcs, setRfcs] = useState<RfcSummary[]>(initialRfcs);
  const [prevInitialRfcs, setPrevInitialRfcs] = useState<RfcSummary[]>(initialRfcs);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  if (initialRfcs !== prevInitialRfcs) {
    setPrevInitialRfcs(initialRfcs);
    setRfcs(initialRfcs);
  }

  const filteredRfcs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rfcs.filter((rfc) => {
      if (statusFilter !== "ALL" && rfc.status !== statusFilter) return false;
      if (q) {
        const shortId = formatRfcShortId(rfc.id).toLowerCase();
        const matchesTitle = rfc.title.toLowerCase().includes(q);
        const matchesSummary = rfc.summary?.toLowerCase().includes(q) ?? false;
        const matchesId = rfc.id.toLowerCase().includes(q) || shortId.includes(q);
        if (!matchesTitle && !matchesSummary && !matchesId) return false;
      }
      return true;
    });
  }, [rfcs, searchQuery, statusFilter]);

  const handleCreated = (newRfc: RfcSummary) => {
    const hydrated: RfcSummary =
      !newRfc.author && currentUsername
        ? {
            ...newRfc,
            author: { id: newRfc.authorId, username: currentUsername, avatarUrl: null },
            votes: newRfc.votes || [],
          }
        : { ...newRfc, votes: newRfc.votes || [] };
    setRfcs((prev) => [hydrated, ...prev]);
    router.refresh();
  };

  const formatDate = (value: string | undefined) => {
    if (!value) return "—";
    try {
      return format(new Date(value), "MMM d, yyyy");
    } catch {
      return "—";
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-foreground leading-tight">
              Request for Comments
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5 truncate sm:whitespace-normal">
              Propose, discuss, and track significant architectural and technical changes.
            </p>
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New RFC</span>
          </button>
        )}
      </div>

      {/* Search & Status Filter */}
      {rfcs.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search RFCs by title, summary, or ID..."
              aria-label="Search RFCs"
              className="w-full text-xs pl-8.5 pr-8 py-2 rounded-lg border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter RFCs by status"
            className="text-xs px-3 py-2 rounded-lg border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer sm:w-44"
          >
            <option value="ALL" className="bg-popover text-popover-foreground">
              All Statuses
            </option>
            <option value="DRAFT" className="bg-popover text-popover-foreground">
              Draft
            </option>
            <option value="IN_REVIEW" className="bg-popover text-popover-foreground">
              In Review
            </option>
            <option value="ACCEPTED" className="bg-popover text-popover-foreground">
              Accepted
            </option>
            <option value="IMPLEMENTED" className="bg-popover text-popover-foreground">
              Implemented
            </option>
          </select>
        </div>
      )}

      {/* RFC List */}
      {rfcs.length === 0 ? (
        <div className="p-10 text-center border border-border rounded-xl bg-card space-y-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mx-auto">
            <FileText className="w-4.5 h-4.5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">
              No RFCs created yet
            </h2>
            <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
              Requests for Comments align engineering teams on technical specifications, trade-offs, and implementation tasks before building.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New RFC</span>
            </button>
          )}
        </div>
      ) : filteredRfcs.length === 0 ? (
        <div className="p-8 text-center border border-border rounded-xl bg-card space-y-2.5">
          <Search className="w-5 h-5 text-muted-foreground/60 mx-auto" />
          <p className="text-sm font-medium text-foreground">
            No RFCs match your current filters
          </p>
          <p className="text-xs text-muted-foreground">
            Try adjusting your search query or status selection.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("ALL");
            }}
            className="mt-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground transition-colors cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {filteredRfcs.map((rfc) => {
              const detailHref = `/projects/${project.id}/rfcs/${rfc.id}`;
              const shortId = formatRfcShortId(rfc.id);
              const votes = rfc.votes || [];
              const approvals = votes.filter((v) => v.vote === "APPROVE").length;
              const changes = votes.filter((v) => v.vote === "REQUEST_CHANGES").length;
              const showVotes = votes.length > 0;

              return (
                <Link
                  key={rfc.id}
                  href={detailHref}
                  className="block rounded-xl border border-border bg-card hover:border-primary/40 px-4 py-3 transition-colors group"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Left: Icon + Title + Summary + Meta */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-muted/50 border border-border text-muted-foreground flex items-center justify-center shrink-0 mt-0.5">
                        <FileText className="w-3.5 h-3.5" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            title={rfc.id}
                            className="font-mono text-[11px] font-medium text-primary shrink-0"
                          >
                            {shortId}
                          </span>
                          <span className="text-border text-xs shrink-0">·</span>
                          <span className="text-sm font-medium text-foreground group-hover:text-primary transition-colors truncate">
                            {rfc.title}
                          </span>
                        </div>

                        {rfc.summary && (
                          <p className="text-xs text-muted-foreground line-clamp-1">
                            {rfc.summary}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground pt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3 h-3" />
                            <span>{rfc.author?.username || "Unknown"}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Calendar className="w-3 h-3" />
                            <span>{formatDate(rfc.createdAt)}</span>
                          </span>
                          {showVotes && (
                            <>
                              <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                                <ThumbsUp className="w-3 h-3" />
                                <span>{approvals}</span>
                              </span>
                              {changes > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono text-rose-400">
                                  <ThumbsDown className="w-3 h-3" />
                                  <span>{changes}</span>
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Status + Navigate Arrow */}
                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                      <RfcStatusBadge status={rfc.status} />
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="text-[11px] text-muted-foreground pt-1">
            {searchQuery.trim() || statusFilter !== "ALL"
              ? `Showing ${filteredRfcs.length} of ${rfcs.length} RFCs`
              : `Showing ${rfcs.length} ${rfcs.length === 1 ? "RFC" : "RFCs"}`}
          </div>
        </>
      )}

      {/* Create RFC Modal */}
      <CreateRfcDialog
        isOpen={isCreateOpen}
        projectId={project.id}
        onClose={() => setIsCreateOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
