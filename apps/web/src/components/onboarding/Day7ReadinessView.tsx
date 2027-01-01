"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Compass,
  Eye,
  FileText,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  Rocket,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  claimIssue,
  generateReadiness,
  getReadiness,
  type Day7JoinerContent,
  type Day7LeadContent,
  type OnboardingActivityLevel,
  type ReadinessGapItem,
  type ReadinessHighlightItem,
  type ReadinessResponseDto,
} from "../../actions/onboardingActions";

interface Day7ReadinessViewProps {
  projectId: string;
  projectSlug: string;
  initialData: ReadinessResponseDto | null;
  targetUserId?: string;
  isProjectAdmin?: boolean;
}

const POLL_INTERVAL_MS = 5_000;
const MAX_POLL_DURATION_MS = 120_000;

function safeProjectHref(href: string | null | undefined): string | null {
  if (typeof href !== "string") return null;
  return href.startsWith("/projects/") ? href : null;
}

function levelLabel(level: OnboardingActivityLevel): string {
  switch (level) {
    case "ACTIVE_CONTRIBUTOR":
      return "Active Contributor";
    case "GROWING_ACTIVITY":
      return "Growing Activity";
    case "EARLY_ACTIVITY":
      return "Early Activity";
    default:
      return "Insufficient Evidence";
  }
}

function levelBadgeClass(level: OnboardingActivityLevel): string {
  switch (level) {
    case "ACTIVE_CONTRIBUTOR":
      return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25";
    case "GROWING_ACTIVITY":
      return "bg-primary/10 text-primary border-primary/25";
    case "EARLY_ACTIVITY":
      return "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

function claimReasonMessage(reason?: string, fallback?: string): string {
  switch (reason) {
    case "ALREADY_ASSIGNED":
      return "This issue was already assigned to another teammate.";
    case "BLOCKED":
      return "This issue is currently blocked by an open dependency.";
    case "DONE":
      return "This issue has already been completed.";
    default:
      return fallback || "This issue is no longer available to claim.";
  }
}

export default function Day7ReadinessView({
  projectId,
  projectSlug,
  initialData,
  targetUserId,
  isProjectAdmin = false,
}: Day7ReadinessViewProps) {
  const router = useRouter();
  const [data, setData] = useState<ReadinessResponseDto | null>(initialData);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [claimingIssueId, setClaimingIssueId] = useState<string | null>(null);
  const [claimedIssueId, setClaimedIssueId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success" | "info";
    message: string;
  } | null>(null);

  const pollStartRef = useRef<number | null>(null);
  const report = data?.report ?? null;
  const isPending = report?.status === "PENDING" || report?.status === "GENERATING";

  const refresh = useCallback(async () => {
    const res = await getReadiness(projectId, targetUserId);
    if (!res.success) return;
    setData(res.data);
    if (res.data.report.status === "READY" || res.data.report.status === "FAILED") {
      setPollTimedOut(false);
      pollStartRef.current = null;
    }
  }, [projectId, targetUserId]);

  useEffect(() => {
    if (!isPending) {
      pollStartRef.current = null;
      return;
    }
    if (pollStartRef.current === null) pollStartRef.current = Date.now();
    const timer = setInterval(async () => {
      if (
        pollStartRef.current !== null &&
        Date.now() - pollStartRef.current >= MAX_POLL_DURATION_MS
      ) {
        setPollTimedOut(true);
        clearInterval(timer);
        return;
      }
      await refresh();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isPending, refresh]);

  const handleGenerate = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setFeedback(null);
    setPollTimedOut(false);

    const res = await generateReadiness(projectId, targetUserId);
    setIsRefreshing(false);
    if (!res.success) {
      setFeedback({ type: "error", message: res.error });
      return;
    }
    setFeedback({
      type: "info",
      message: "Refreshing your Day 7 summary. Any previous snapshot stays visible below.",
    });
    pollStartRef.current = Date.now();
    await refresh();
  };

  const handleClaim = async (issueId: string, sequenceId: number) => {
    if (claimingIssueId) return;
    setClaimingIssueId(issueId);
    setFeedback(null);
    const res = await claimIssue(projectId, issueId);
    setClaimingIssueId(null);
    if (!res.success) {
      setFeedback({
        type: "error",
        message: res.status === 409 ? claimReasonMessage(res.reason, res.error) : res.error,
      });
      await refresh();
      router.refresh();
      return;
    }
    setClaimedIssueId(issueId);
    setFeedback({
      type: "success",
      message: res.data.alreadyAssignedToYou
        ? `${projectSlug}-${sequenceId} is already assigned to you.`
        : `Assigned ${projectSlug}-${sequenceId} to you.`,
    });
    router.refresh();
  };

  if (!data || !report) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-2">
        <CalendarClock className="w-6 h-6 text-muted-foreground mx-auto" />
        <p className="text-sm font-medium text-foreground">No Day 7 summary available</p>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          Only project members with onboarding enabled receive a Day 7 activity summary.
        </p>
      </div>
    );
  }

  const isJoinerView = data.viewerRole === "JOINER";
  const joinerContent: Day7JoinerContent | null =
    data.viewerRole === "JOINER" ? data.report.joinerContent : null;
  const leadContent: Day7LeadContent | null =
    data.viewerRole === "LEAD" ? data.report.leadContent : null;
  const shared = joinerContent ?? leadContent;

  const canRefresh = isJoinerView || isProjectAdmin;
  const progressPct = Math.min(100, Math.round((report.dayNumber / 7) * 100));

  const renderGapGroup = (
    title: string,
    items: ReadinessGapItem[],
    Icon: React.ComponentType<{ className?: string }>
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2 min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-muted-foreground">
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span>
            {title} ({items.length})
          </span>
        </div>
        <ul className="space-y-1">
          {items.map((gap) => {
            const href = safeProjectHref(gap.href);
            return (
              <li key={gap.id} className="text-xs min-w-0">
                {href ? (
                  <Link
                    href={href}
                    className="font-medium text-foreground hover:text-primary break-words"
                  >
                    {gap.title}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground break-words">{gap.title}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const renderHighlightGroup = (
    title: string,
    items: ReadinessHighlightItem[],
    Icon: React.ComponentType<{ className?: string }>
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2 min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-muted-foreground">
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span>
            {title} ({items.length})
          </span>
        </div>
        <ul className="space-y-1.5">
          {items.map((item) => {
            const href = safeProjectHref(item.href);
            return (
              <li key={`${item.entityType}-${item.entityId}`} className="text-xs min-w-0">
                {href ? (
                  <Link
                    href={href}
                    className="font-medium text-foreground hover:text-primary break-words"
                  >
                    {item.title}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground break-words">{item.title}</span>
                )}
                <div className="text-[10px] font-mono text-muted-foreground">{item.viewDate}</div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const allGapCount = shared
    ? shared.gaps.modules.length + shared.gaps.adrs.length + shared.gaps.rfcs.length
    : 0;

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5 pb-10 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <CalendarClock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground">
                Day 7 Onboarding Summary
              </h1>
              {shared && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-muted/50 text-[10px] font-mono text-muted-foreground">
                  {report.usedFallback ? (
                    <span>Built from project data</span>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 text-primary" />
                      <span>AI-assisted</span>
                    </>
                  )}
                </span>
              )}
              {isPending && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-[10px] font-mono text-amber-600 dark:text-amber-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Generating...</span>
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Day {report.dayNumber} of 7
              {report.generatedAt
                ? ` · Updated ${new Date(report.generatedAt).toLocaleString()}`
                : ` · Scheduled after ${new Date(report.dueAt).toLocaleDateString()}`}
            </p>
            {data.viewerRole === "LEAD" &&
              isProjectAdmin &&
              data.report.resolvedLeadId === null && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                  No lead assigned
                </p>
              )}
          </div>
        </div>

        {canRefresh && (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors disabled:opacity-50 shrink-0 self-start sm:self-auto cursor-pointer"
          >
            {isRefreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{shared ? "Refresh summary" : "Generate preview"}</span>
          </button>
        )}
      </div>

      {/* Lead/Admin disclaimer */}
      {leadContent && (
        <div
          role="note"
          className="px-3.5 py-2.5 rounded-xl border border-border bg-muted/40 text-xs text-muted-foreground leading-relaxed break-words"
        >
          {leadContent.disclaimer}
        </div>
      )}

      {/* Feedback */}
      {feedback && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-start gap-2 break-words ${
            feedback.type === "error"
              ? "bg-red-500/10 border-red-500/25 text-red-600 dark:text-red-400"
              : feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-400"
              : "bg-muted/50 border-border text-muted-foreground"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 break-words">{feedback.message}</span>
        </div>
      )}

      {/* Progress card before summary exists */}
      {!shared && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-3 shadow-xs">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">Day {report.dayNumber} of 7</span>
            <span className="font-mono text-muted-foreground">{progressPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {pollTimedOut
              ? "Polling paused after 2 minutes. Refresh the page to check again."
              : isPending
              ? "Building your Day 7 onboarding activity summary."
              : "Your automatic Day 7 summary will be generated after the first 7 days elapse."}
          </p>
        </div>
      )}

      {/* Summary Body */}
      {shared && (
        <div className="space-y-5 min-w-0">
          {/* Level & Coverage */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2.5 py-1 rounded-md border text-[11px] font-mono font-medium ${levelBadgeClass(
                  shared.activityLevel
                )}`}
              >
                {levelLabel(shared.activityLevel)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground break-words">{shared.rule}</p>

            {joinerContent && (
              <div className="space-y-1.5">
                <h2 className="text-sm font-semibold text-foreground break-words">
                  {joinerContent.headline}
                </h2>
                <p className="text-xs text-foreground/85 break-words">
                  {joinerContent.exploredSummary}
                </p>
              </div>
            )}
            {leadContent && (
              <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed break-words">
                {leadContent.executiveSummary}
              </p>
            )}

            {/* Coverage bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Weighted coverage</span>
                <span className="font-mono text-muted-foreground">
                  {shared.coverageScore === null
                    ? "Not enough activity yet"
                    : `${shared.coverageScore}%`}
                </span>
              </div>
              {shared.coverageScore !== null && (
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, shared.coverageScore))}%` }}
                  />
                </div>
              )}
            </div>

            {/* Tier Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>Opened (approximate)</span>
                </div>
                <div className="text-lg font-semibold font-mono text-foreground">
                  {shared.tierCounts.viewed}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Wrench className="w-3.5 h-3.5 shrink-0" />
                  <span>Worked on (recorded)</span>
                </div>
                <div className="text-lg font-semibold font-mono text-foreground">
                  {shared.tierCounts.practiced}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Contributed (recorded)</span>
                </div>
                <div className="text-lg font-semibold font-mono text-foreground">
                  {shared.tierCounts.demonstrated}
                </div>
              </div>
            </div>
          </section>

          {/* Lead-specific notes */}
          {leadContent && (
            <section className="rounded-xl border border-border bg-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 shadow-xs min-w-0">
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-xs font-semibold text-foreground">Observed signals</h3>
                <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
                  {leadContent.strengths.map((s, i) => (
                    <li key={i} className="break-words">
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-xs font-semibold text-foreground">Areas not yet touched</h3>
                <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
                  {leadContent.blindSpots.map((b, i) => (
                    <li key={i} className="break-words">
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>Check-in prompts</span>
                </div>
                <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
                  {leadContent.checkInPrompts.map((p, i) => (
                    <li key={i} className="break-words">
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {/* Joiner-only next steps & "What was recorded" */}
          {joinerContent && (
            <>
              <section className="rounded-xl border border-border bg-card p-5 space-y-2.5 shadow-xs min-w-0">
                <h3 className="text-sm font-semibold text-foreground">Suggested next steps</h3>
                <ul className="space-y-1.5 text-xs text-muted-foreground list-disc pl-5">
                  {joinerContent.nextSteps.map((step, idx) => (
                    <li key={idx} className="break-words">
                      {step}
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Eye className="w-4 h-4 text-primary shrink-0" />
                  <span>What was recorded</span>
                </div>
                {joinerContent.exploredHighlights.modules.length === 0 &&
                joinerContent.exploredHighlights.adrs.length === 0 &&
                joinerContent.exploredHighlights.rfcs.length === 0 &&
                joinerContent.exploredHighlights.issues.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No opened items recorded during this window.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {renderHighlightGroup("Modules", joinerContent.exploredHighlights.modules, Layers)}
                    {renderHighlightGroup("ADRs", joinerContent.exploredHighlights.adrs, BookOpen)}
                    {renderHighlightGroup("RFCs", joinerContent.exploredHighlights.rfcs, FileText)}
                    {renderHighlightGroup("Issues", joinerContent.exploredHighlights.issues, Compass)}
                  </div>
                )}
              </section>
            </>
          )}

          {/* Areas with no recorded activity */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
            <h3 className="text-sm font-semibold text-foreground">Areas with no recorded activity</h3>
            {allGapCount === 0 ? (
              <p className="text-xs text-muted-foreground">
                No untouched modules, accepted ADRs, or active RFCs remain in current project lists.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {renderGapGroup("Modules", shared.gaps.modules, Layers)}
                {renderGapGroup("ADRs", shared.gaps.adrs, BookOpen)}
                {renderGapGroup("RFCs", shared.gaps.rfcs, FileText)}
              </div>
            )}
          </section>

          {/* Suggested first ownership issue */}
          {shared.suggestedOwnershipIssue && (
            <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Rocket className="w-4 h-4 text-primary shrink-0" />
                <span>Suggested first ownership issue</span>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 min-w-0">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-mono text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded shrink-0">
                      {projectSlug}-{shared.suggestedOwnershipIssue.sequenceId}
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted border border-border shrink-0">
                      {shared.suggestedOwnershipIssue.priority}
                    </span>
                    {shared.suggestedOwnershipIssue.moduleName && (
                      <span className="text-[10px] text-muted-foreground truncate">
                        {shared.suggestedOwnershipIssue.moduleName}
                      </span>
                    )}
                  </div>
                  {safeProjectHref(shared.suggestedOwnershipIssue.href) ? (
                    <Link
                      href={safeProjectHref(shared.suggestedOwnershipIssue.href)!}
                      className="block text-xs sm:text-sm font-medium text-foreground hover:text-primary break-words"
                    >
                      {shared.suggestedOwnershipIssue.title}
                    </Link>
                  ) : (
                    <div className="text-xs sm:text-sm font-medium text-foreground break-words">
                      {shared.suggestedOwnershipIssue.title}
                    </div>
                  )}
                  <p className="text-xs text-foreground/85 break-words">
                    {shared.suggestedOwnershipIssue.whyFit}
                  </p>
                  <p className="text-[11px] text-muted-foreground break-words">
                    {shared.suggestedOwnershipIssue.successCriteria}
                  </p>
                </div>

                {isJoinerView && (
                  <button
                    type="button"
                    disabled={
                      claimingIssueId === shared.suggestedOwnershipIssue.issueId ||
                      claimedIssueId === shared.suggestedOwnershipIssue.issueId
                    }
                    onClick={() =>
                      handleClaim(
                        shared.suggestedOwnershipIssue!.issueId,
                        shared.suggestedOwnershipIssue!.sequenceId
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 disabled:opacity-60 shrink-0 self-start cursor-pointer"
                  >
                    {claimingIssueId === shared.suggestedOwnershipIssue.issueId ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : claimedIssueId === shared.suggestedOwnershipIssue.issueId ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : null}
                    <span>
                      {claimedIssueId === shared.suggestedOwnershipIssue.issueId
                        ? "Owned by You"
                        : "Take Ownership"}
                    </span>
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
