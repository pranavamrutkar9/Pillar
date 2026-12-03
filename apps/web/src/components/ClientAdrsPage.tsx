"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowRight,
  BookOpen,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  AdrProjectContext,
  AdrStatus,
  AdrStatusBadge,
  AdrSummary,
  formatAdrShortId,
} from "./AdrShared";
import CreateAdrDialog from "./CreateAdrDialog";

type StatusFilter = "ALL" | AdrStatus;

interface ClientAdrsPageProps {
  project: AdrProjectContext;
  initialAdrs: AdrSummary[];
  canManage: boolean;
  currentUsername?: string | null;
}

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PROPOSED", label: "Proposed" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "SUPERSEDED", label: "Superseded" },
  { value: "DEPRECATED", label: "Deprecated" },
];

export default function ClientAdrsPage({
  project,
  initialAdrs,
  canManage,
  currentUsername,
}: ClientAdrsPageProps) {
  const router = useRouter();
  const [adrs, setAdrs] = useState<AdrSummary[]>(initialAdrs);
  const [prevInitialAdrs, setPrevInitialAdrs] = useState<AdrSummary[]>(initialAdrs);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  if (initialAdrs !== prevInitialAdrs) {
    setPrevInitialAdrs(initialAdrs);
    setAdrs(initialAdrs);
  }

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      ALL: adrs.length,
      PROPOSED: 0,
      ACCEPTED: 0,
      DEPRECATED: 0,
      SUPERSEDED: 0,
    };
    for (const adr of adrs) {
      if (adr.status in counts) {
        counts[adr.status] += 1;
      }
    }
    return counts;
  }, [adrs]);

  const filteredAdrs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adrs.filter((adr) => {
      if (statusFilter !== "ALL" && adr.status !== statusFilter) return false;
      if (q) {
        const shortId = formatAdrShortId(adr.id).toLowerCase();
        const matchesTitle = adr.title.toLowerCase().includes(q);
        const matchesId = adr.id.toLowerCase().includes(q) || shortId.includes(q);
        const matchesContext = adr.context?.toLowerCase().includes(q);
        const matchesDecision = adr.decision?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesId && !matchesContext && !matchesDecision) {
          return false;
        }
      }
      return true;
    });
  }, [adrs, searchQuery, statusFilter]);

  const handleCreated = (newAdr: AdrSummary) => {
    const hydrated: AdrSummary =
      !newAdr.author && currentUsername
        ? {
            ...newAdr,
            author: { id: newAdr.authorId, username: currentUsername, avatarUrl: null },
          }
        : newAdr;
    setAdrs((prev) => [hydrated, ...prev]);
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
    <div className="w-full h-full flex flex-col flex-1 min-h-0 gap-3 lg:overflow-hidden">
      {/* Page Heading & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 pb-2 border-b border-border/60">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight text-foreground leading-tight">
            Architecture Decision Records
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5 truncate sm:whitespace-normal">
            Capture and track key architectural decisions for this project.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-foreground text-background hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New ADR</span>
          </button>
        )}
      </div>

      {/* Directory Controls: Search + Status Filter */}
      {adrs.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 p-2 bg-card border border-border rounded-xl shadow-2xs shrink-0">
          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-0.5 bg-muted/70 rounded-lg border border-border">
            {STATUS_TABS.map((tab) => {
              const isActive = statusFilter === tab.value;
              const count = statusCounts[tab.value];
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatusFilter(tab.value)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? "bg-card text-foreground shadow-2xs font-semibold border border-border/70"
                      : "text-muted-foreground hover:text-foreground border border-transparent"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1 rounded ${
                      isActive
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground/80"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full md:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ADRs by title or context..."
              aria-label="Search ADRs"
              className="w-full text-xs pl-8 pr-7 py-1.5 rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area (Empty / Filtered Empty / Structured Table) */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {adrs.length === 0 ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center p-8 text-center border border-border rounded-2xl bg-card shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mb-3">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-semibold text-foreground">
              No Architecture Decision Records yet
            </h2>
            <p className="text-xs text-muted-foreground mt-1 max-w-md leading-relaxed">
              Capture architectural choices, evaluated trade-offs, and technical rationale so your engineering team preserves decision context over time.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-foreground text-background hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create your first ADR</span>
              </button>
            )}
          </div>
        ) : filteredAdrs.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center p-8 text-center border border-border rounded-2xl bg-card shadow-2xs">
            <Search className="w-6 h-6 text-muted-foreground/50 mb-2" />
            <p className="text-sm font-medium text-foreground">
              No ADRs match your current filters
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Adjust your search query or status filter to view recorded decisions.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setStatusFilter("ALL");
              }}
              className="mt-3 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="w-full h-full flex-1 min-h-0 overflow-y-auto overflow-x-auto border border-border rounded-xl bg-card shadow-2xs custom-scrollbar">
            <table className="w-full text-left text-xs text-muted-foreground border-collapse">
              <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[11px] font-medium border-b border-border text-muted-foreground z-10">
                <tr>
                  <th className="px-4 py-2.5 font-normal">Title</th>
                  <th className="px-4 py-2.5 font-normal w-36">Status</th>
                  <th className="px-4 py-2.5 font-normal w-40">Author</th>
                  <th className="px-4 py-2.5 font-normal w-32">Created</th>
                  <th className="px-4 py-2.5 font-normal w-32">Updated</th>
                  <th className="px-4 py-2.5 font-normal text-right w-32">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredAdrs.map((adr) => {
                  const detailHref = `/projects/${project.id}/adrs/${adr.id}`;
                  const shortId = formatAdrShortId(adr.id);
                  const authorLabel = adr.author?.username || "—";

                  return (
                    <tr
                      key={adr.id}
                      className="hover:bg-muted/30 transition-colors group"
                    >
                      {/* Title & Identifier */}
                      <td className="px-4 py-2.5 min-w-[260px]">
                        <Link
                          href={detailHref}
                          className="flex items-center gap-2.5 min-w-0 group/link"
                        >
                          <span
                            title={`ADR ID: ${adr.id}`}
                            className="text-[11px] font-mono text-muted-foreground shrink-0"
                          >
                            {shortId}
                          </span>
                          <span className="font-medium text-xs sm:text-[13px] text-foreground group-hover/link:text-primary transition-colors truncate max-w-xs sm:max-w-md lg:max-w-lg">
                            {adr.title}
                          </span>
                        </Link>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <AdrStatusBadge status={adr.status} />
                      </td>

                      {/* Author */}
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="text-xs text-foreground/85 truncate max-w-[140px] inline-block align-middle">
                          {authorLabel}
                        </span>
                      </td>

                      {/* Created */}
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                        {formatDate(adr.createdAt)}
                      </td>

                      {/* Updated */}
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                        {formatDate(adr.updatedAt)}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-2.5 whitespace-nowrap text-right">
                        <Link
                          href={detailHref}
                          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors"
                        >
                          <span>View</span>
                          <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create ADR Dialog */}
      <CreateAdrDialog
        isOpen={isCreateOpen}
        projectId={project.id}
        onClose={() => setIsCreateOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
