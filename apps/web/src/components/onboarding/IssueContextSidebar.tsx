"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  GitPullRequest,
  Loader2,
  RefreshCw,
  Sparkles,
  Users,
} from "lucide-react";
import {
  IssueContextDto,
  IssueContextGotchaItem,
  refreshIssueGotchas,
} from "../../actions/onboardingActions";

interface IssueContextSidebarProps {
  projectId: string;
  issueId: string;
  initialContext: IssueContextDto;
}

function safeProjectHref(href: string | null | undefined): string | null {
  if (typeof href !== "string") return null;
  return href.startsWith("/projects/") ? href : null;
}

function safeExternalHttpsUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function severityBadgeClass(severity: IssueContextGotchaItem["severity"]): string {
  switch (severity) {
    case "HIGH":
      return "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/25";
    case "MEDIUM":
      return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

export default function IssueContextSidebar({
  projectId,
  issueId,
  initialContext,
}: IssueContextSidebarProps) {
  const [context, setContext] = useState<IssueContextDto>(initialContext);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { gotchas } = context;
  const hasEvidence = gotchas.evidencePreview.length > 0;
  const canSummarize =
    hasEvidence &&
    context.aiAssistEnabled &&
    gotchas.state !== "AVAILABLE" &&
    gotchas.state !== "CAPPED" &&
    gotchas.state !== "DISABLED";

  const handleSummarize = async () => {
    if (isRefreshing || !hasEvidence) return;
    setIsRefreshing(true);
    setErrorMsg(null);
    const res = await refreshIssueGotchas(projectId, issueId);
    setIsRefreshing(false);
    if (!res.success) {
      setErrorMsg(res.error);
      return;
    }
    setContext((prev) => ({
      ...prev,
      evidenceHash: res.data.evidenceHash,
      gotchas: {
        state: res.data.state,
        items: res.data.items,
        evidencePreview: res.data.evidencePreview,
        generatedAt: res.data.generatedAt,
        usedFallback: res.data.usedFallback,
      },
    }));
  };

  const renderWhyIcon = (type: "ADR" | "RFC" | "PR") => {
    if (type === "ADR") return <BookOpen className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />;
    if (type === "RFC") return <FileText className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />;
    return <GitPullRequest className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />;
  };

  const body = (
    <div className="space-y-4 min-w-0">
      {/* Why this issue exists */}
      <section className="space-y-2 min-w-0">
        <h3 className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
          Why this issue exists
        </h3>
        {context.whyItExists.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No linked or suggested ADRs, RFCs, or PRs yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {context.whyItExists.map((item) => {
              const internalHref = safeProjectHref(item.href);
              const externalUrl = safeExternalHttpsUrl(item.externalUrl);
              return (
                <li
                  key={`${item.type}-${item.id}`}
                  className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-1 min-w-0"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {renderWhyIcon(item.type)}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${
                            item.linkSource === "LINKED"
                              ? "bg-primary/10 text-primary border-primary/20"
                              : "bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {item.linkSource === "LINKED" ? "Linked" : "Suggested"}
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {item.type}
                        </span>
                      </div>
                      {internalHref ? (
                        <Link
                          href={internalHref}
                          className="block text-xs font-medium text-foreground hover:text-primary break-words"
                        >
                          {item.title}
                        </Link>
                      ) : externalUrl ? (
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-xs font-medium text-foreground hover:text-primary break-words"
                        >
                          {item.title}
                        </a>
                      ) : (
                        <span className="block text-xs font-medium text-foreground break-words">
                          {item.title}
                        </span>
                      )}
                      <p className="text-[11px] text-muted-foreground break-words">
                        {item.reason}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Who to ask if stuck */}
      <section className="space-y-2 pt-3 border-t border-border/60 min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>Who to ask if stuck</span>
        </div>
        {context.whoToAsk.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No module owners or linked contributors found yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {context.whoToAsk.map((person) => (
              <li
                key={person.userId}
                className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-0.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-medium text-foreground truncate">
                    {person.displayName}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted border border-border text-muted-foreground shrink-0">
                    {person.role}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground break-words">
                  {person.reasons.join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Known gotchas */}
      <section className="space-y-2.5 pt-3 border-t border-border/60 min-w-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Known gotchas</span>
          </div>
          {gotchas.state === "AVAILABLE" && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border bg-muted/50 text-[10px] font-mono text-muted-foreground">
              {gotchas.usedFallback ? (
                <span>Built from project data</span>
              ) : (
                <>
                  <Sparkles className="w-2.5 h-2.5 text-primary" />
                  <span>AI-assisted</span>
                </>
              )}
            </span>
          )}
        </div>

        {gotchas.state === "STALE" && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">
            Evidence changed since this summary.
          </div>
        )}

        {gotchas.state === "DISABLED" && (
          <div className="rounded-lg border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
            External AI summaries are turned off for this project. Showing deterministic evidence
            below.
          </div>
        )}

        {gotchas.state === "CAPPED" && (
          <div className="rounded-lg border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
            Daily AI summary limit reached for this project. Showing deterministic evidence below.
          </div>
        )}

        {errorMsg && (
          <div
            role="status"
            className="rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-2 text-[11px] text-red-600 dark:text-red-400 break-words"
          >
            {errorMsg}
          </div>
        )}

        {canSummarize && (
          <button
            type="button"
            onClick={handleSummarize}
            disabled={isRefreshing}
            className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isRefreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : gotchas.state === "STALE" ? (
              <RefreshCw className="w-3.5 h-3.5" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-primary" />
            )}
            <span>
              {gotchas.state === "STALE" ? "Refresh AI summary" : "Summarize with AI"}
            </span>
          </button>
        )}

        {gotchas.items && gotchas.items.length > 0 && (
          <ul className="space-y-2">
            {gotchas.items.map((item) => {
              const href = safeProjectHref(item.href);
              return (
                <li
                  key={item.sourceId}
                  className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-1 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <span className="text-xs font-medium text-foreground break-words min-w-0">
                      {item.title}
                    </span>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${severityBadgeClass(
                        item.severity
                      )}`}
                    >
                      {item.severity}
                    </span>
                  </div>
                  <p className="text-[11px] text-foreground/85 break-words">{item.detail}</p>
                  {href ? (
                    <Link
                      href={href}
                      className="block text-[10px] font-mono text-muted-foreground hover:text-primary break-words"
                    >
                      {item.sourceLabel}
                    </Link>
                  ) : (
                    <span className="block text-[10px] font-mono text-muted-foreground break-words">
                      {item.sourceLabel}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* Deterministic evidence preview — always shown when present */}
        {hasEvidence ? (
          <div className="space-y-1.5">
            <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
              Evidence ({gotchas.evidencePreview.length})
            </p>
            <ul className="space-y-1.5">
              {gotchas.evidencePreview.slice(0, 6).map((ev) => {
                const href = safeProjectHref(ev.href);
                return (
                  <li
                    key={ev.sourceId}
                    className="rounded-md border border-border/70 bg-background/60 p-2 space-y-0.5 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      {href ? (
                        <Link
                          href={href}
                          className="text-[10px] font-mono font-medium text-foreground hover:text-primary break-words min-w-0"
                        >
                          {ev.label}
                        </Link>
                      ) : (
                        <span className="text-[10px] font-mono font-medium text-foreground break-words">
                          {ev.label}
                        </span>
                      )}
                      {ev.hasCautionKeyword && (
                        <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                          Caution
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground break-words line-clamp-3">
                      {ev.text}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            No comments, linked ADR consequences, PR bodies, or churn signals recorded yet.
          </p>
        )}

        <p className="text-[10px] text-muted-foreground pt-1 border-t border-border/50 leading-relaxed">
          Inline GitHub PR review comments are not included yet.
        </p>
      </section>
    </div>
  );

  return (
    <aside
      aria-label="Issue context"
      className="rounded-xl border border-border bg-card shadow-xs min-w-0 overflow-hidden"
    >
      {/* Mobile collapsible header */}
      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        aria-expanded={mobileOpen}
        className="w-full lg:hidden flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-foreground cursor-pointer"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-primary shrink-0" />
          <span className="truncate">Issue Context</span>
        </span>
        {mobileOpen ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {/* Desktop static header */}
      <div className="hidden lg:flex items-center gap-2 px-4 py-3 border-b border-border/60">
        <Compass className="w-4 h-4 text-primary shrink-0" />
        <h2 className="text-xs font-semibold text-foreground">Issue Context</h2>
      </div>

      {/* Body: collapsible on mobile, always visible on desktop */}
      <div className={`${mobileOpen ? "block" : "hidden"} lg:block p-4 min-w-0`}>
        {body}
      </div>
    </aside>
  );
}
