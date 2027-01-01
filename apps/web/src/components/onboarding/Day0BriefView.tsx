"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  GitPullRequest,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import {
  BriefDto,
  claimIssue,
  Day0BriefContent,
  generateBrief,
  getBrief,
} from "../../actions/onboardingActions";

interface Day0BriefViewProps {
  projectId: string;
  projectSlug: string;
  initialBrief: BriefDto | null;
  targetUserId?: string;
  isProjectMember?: boolean;
  showTelemetryNotice?: boolean;
}

const POLL_INTERVAL_MS = 5_000;
const MAX_POLL_DURATION_MS = 120_000;

function safeProjectHref(href: string | null | undefined): string | null {
  if (typeof href !== "string") return null;
  return href.startsWith("/projects/") ? href : null;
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

export default function Day0BriefView({
  projectId,
  projectSlug,
  initialBrief,
  targetUserId,
  isProjectMember = true,
  showTelemetryNotice = false,
}: Day0BriefViewProps) {
  const router = useRouter();
  const [brief, setBrief] = useState<BriefDto | null>(initialBrief);
  const [displayContent, setDisplayContent] = useState<Day0BriefContent | null>(
    initialBrief?.status === "READY" ? initialBrief.content : null
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [claimingIssueId, setClaimingIssueId] = useState<string | null>(null);
  const [claimedIssueIds, setClaimedIssueIds] = useState<Set<string>>(() => new Set());
  const [feedback, setFeedback] = useState<{
    type: "error" | "success" | "info";
    message: string;
  } | null>(null);

  const pollStartRef = useRef<number | null>(null);

  const isPending = brief?.status === "PENDING" || brief?.status === "GENERATING";

  const refreshBrief = useCallback(async () => {
    const res = await getBrief(projectId, targetUserId);
    if (!res.success) return null;
    const next = res.data.brief;
    setBrief(next);
    if (next?.status === "READY" && next.content) {
      setDisplayContent(next.content);
      setPollTimedOut(false);
      pollStartRef.current = null;
    } else if (next?.status === "FAILED") {
      setPollTimedOut(false);
      pollStartRef.current = null;
    }
    return next;
  }, [projectId, targetUserId]);

  useEffect(() => {
    if (!isPending) {
      pollStartRef.current = null;
      return;
    }

    if (pollStartRef.current === null) {
      pollStartRef.current = Date.now();
    }

    const timer = setInterval(async () => {
      if (
        pollStartRef.current !== null &&
        Date.now() - pollStartRef.current >= MAX_POLL_DURATION_MS
      ) {
        setPollTimedOut(true);
        clearInterval(timer);
        return;
      }
      await refreshBrief();
    }, POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isPending, refreshBrief]);

  const handleGenerate = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setFeedback(null);
    setPollTimedOut(false);

    const res = await generateBrief(projectId, targetUserId);
    setIsGenerating(false);

    if (!res.success) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    setBrief(res.data.brief);
    pollStartRef.current = Date.now();
    setFeedback({
      type: "info",
      message: "Generating an updated brief. You can keep reading the current snapshot below.",
    });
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
      await refreshBrief();
      router.refresh();
      return;
    }

    setClaimedIssueIds((prev) => {
      const next = new Set(prev);
      next.add(issueId);
      return next;
    });
    setFeedback({
      type: "success",
      message: res.data.alreadyAssignedToYou
        ? `${projectSlug}-${sequenceId} is already assigned to you.`
        : `Assigned ${projectSlug}-${sequenceId} to you.`,
    });
    router.refresh();
  };

  const hasCurrentStateIssues =
    displayContent &&
    (displayContent.currentState.blocked.length > 0 ||
      displayContent.currentState.urgentBugs.length > 0 ||
      displayContent.currentState.stale.length > 0 ||
      displayContent.currentState.failingPRs.length > 0);

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5 pb-10 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground">
                Day 0 Onboarding Brief
              </h1>
              {brief && brief.status === "READY" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-muted/50 text-[10px] font-mono text-muted-foreground">
                  {brief.usedFallback ? (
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
              {brief?.generatedAt
                ? `Updated ${new Date(brief.generatedAt).toLocaleString()} · v${brief.version}`
                : "Project overview, key decisions, teammates, current state, and starter issues."}
            </p>
          </div>
        </div>

        {isProjectMember || targetUserId ? (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors disabled:opacity-50 shrink-0 self-start sm:self-auto cursor-pointer"
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{brief?.status === "FAILED" ? "Retry" : "Regenerate"}</span>
          </button>
        ) : null}
      </div>

      {/* 7-day Telemetry Privacy Notice */}
      {showTelemetryNotice && (
        <div
          role="note"
          className="px-3.5 py-2.5 rounded-xl border border-primary/20 bg-primary/5 text-xs text-foreground/90 leading-relaxed break-words"
        >
          For your first 7 days, Pillar records which issues, ADRs, RFCs and modules you open
          (once per day). Your lead and project admins see only a summary: counts, coverage, and
          areas with no recorded activity. They never see a list of what you opened. Records are
          deleted after 90 days.
        </div>
      )}

      {/* Feedback Banner */}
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
          ) : feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 break-words">{feedback.message}</span>
        </div>
      )}

      {/* Pending / Failed / Empty States when no content is loaded yet */}
      {!displayContent && isPending && (
        <div className="rounded-xl border border-border bg-card p-6 text-center space-y-2 shadow-xs">
          <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto" />
          <p className="text-sm font-medium text-foreground">
            {pollTimedOut ? "Still taking longer than expected" : "Preparing your Day 0 Brief"}
          </p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {pollTimedOut
              ? "Polling paused after 2 minutes. Refresh the page or click Regenerate to check again."
              : "Checking project ADRs, contributors, active issues, and safe starter tasks."}
          </p>
        </div>
      )}

      {!displayContent && brief?.status === "FAILED" && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/5 p-6 text-center space-y-3">
          <AlertCircle className="w-5 h-5 text-red-500 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">Could not generate brief</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto break-words">
              {brief.error || "Please try again in a moment."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!brief && !displayContent && !isProjectMember && !targetUserId && (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-2">
          <Compass className="w-6 h-6 text-muted-foreground mx-auto" />
          <p className="text-sm font-medium text-foreground">
            You haven&apos;t been added to this project yet
          </p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            You have workspace access to browse this project, but only project members receive a
            personalized Day 0 Brief. Ask a project admin to add you in Settings &rarr; Members.
          </p>
        </div>
      )}

      {!brief && !displayContent && (isProjectMember || targetUserId) && (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-3">
          <Compass className="w-6 h-6 text-muted-foreground mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">No onboarding brief yet</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Generate a Day 0 Brief for this project to review its overview, key decisions,
              teammates, current state, and starter issues.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Rocket className="w-3.5 h-3.5" />
            )}
            <span>Generate Brief</span>
          </button>
        </div>
      )}

      {/* Brief Content */}
      {displayContent && (
        <div className="space-y-5 min-w-0">
          {/* Overview */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Compass className="w-4 h-4 text-primary shrink-0" />
              <span>Overview</span>
            </div>
            <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed break-words">
              {displayContent.projectOverview.summary ||
                displayContent.projectOverview.description ||
                displayContent.projectOverview.name}
            </p>
            {displayContent.projectOverview.whyItExists.length > 0 && (
              <ul className="space-y-1.5 text-xs text-muted-foreground list-disc pl-5">
                {displayContent.projectOverview.whyItExists.map((item, idx) => (
                  <li key={idx} className="break-words">
                    {item}
                  </li>
                ))}
              </ul>
            )}
            {displayContent.projectOverview.techStack.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {displayContent.projectOverview.techStack.map((tech, idx) => (
                  <span
                    key={`${tech}-${idx}`}
                    className="px-2 py-0.5 rounded-md bg-muted border border-border text-[11px] font-mono text-muted-foreground"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Top Decisions */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <BookOpen className="w-4 h-4 text-primary shrink-0" />
              <span>Top Decisions</span>
            </div>
            {displayContent.topDecisions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No accepted ADRs recorded yet for this project.
              </p>
            ) : (
              <div className="space-y-2.5">
                {displayContent.topDecisions.map((adr) => {
                  const href = safeProjectHref(adr.href);
                  return (
                    <div
                      key={adr.adrId}
                      className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-1.5 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        {href ? (
                          <Link
                            href={href}
                            className="text-xs sm:text-sm font-medium text-foreground hover:text-primary transition-colors break-words min-w-0"
                          >
                            {adr.title}
                          </Link>
                        ) : (
                          <span className="text-xs sm:text-sm font-medium text-foreground break-words">
                            {adr.title}
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-primary/10 text-primary border border-primary/20 shrink-0">
                          {adr.status}
                        </span>
                      </div>
                      <p className="text-xs text-foreground/85 break-words">{adr.impactSummary}</p>
                      <p className="text-[11px] text-muted-foreground break-words">
                        {adr.relevanceReason}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Who to Talk To */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Users className="w-4 h-4 text-primary shrink-0" />
              <span>Who to Talk To</span>
            </div>
            {displayContent.whoToTalkTo.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No recent module owners or contributors recorded yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {displayContent.whoToTalkTo.map((person) => (
                  <div
                    key={person.userId}
                    className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-1.5 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {person.displayName}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted border border-border text-muted-foreground shrink-0">
                        {person.role}
                      </span>
                    </div>
                    {person.reasons.length > 0 && (
                      <p className="text-[11px] text-muted-foreground break-words">
                        {person.reasons.join(" · ")}
                      </p>
                    )}
                    <p className="text-xs text-foreground/85 break-words">
                      {person.suggestedTopic}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Current State */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldAlert className="w-4 h-4 text-primary shrink-0" />
              <span>Current State</span>
            </div>
            {displayContent.currentState.healthSummary && (
              <p className="text-xs text-muted-foreground break-words">
                {displayContent.currentState.healthSummary}
              </p>
            )}
            {!hasCurrentStateIssues ? (
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-3 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>All quiet right now — no blocked, urgent, stale, or failing-CI items.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { title: "Blocked Issues", items: displayContent.currentState.blocked, icon: AlertTriangle },
                  { title: "Urgent & High Priority", items: displayContent.currentState.urgentBugs, icon: AlertCircle },
                  { title: "Stale Issues (14d+)", items: displayContent.currentState.stale, icon: Clock },
                ]
                  .filter((group) => group.items.length > 0)
                  .map((group) => {
                    const Icon = group.icon;
                    return (
                      <div
                        key={group.title}
                        className="rounded-lg border border-border bg-muted/20 p-3 space-y-2 min-w-0"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-muted-foreground">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {group.title} ({group.items.length})
                          </span>
                        </div>
                        <ul className="space-y-1.5">
                          {group.items.map((item) => {
                            const href = safeProjectHref(item.href);
                            return (
                              <li key={item.issueId} className="text-xs min-w-0">
                                {href ? (
                                  <Link
                                    href={href}
                                    className="font-medium text-foreground hover:text-primary break-words"
                                  >
                                    {projectSlug}-{item.sequenceId} {item.title}
                                  </Link>
                                ) : (
                                  <span className="font-medium text-foreground break-words">
                                    {projectSlug}-{item.sequenceId} {item.title}
                                  </span>
                                )}
                                <div className="text-[11px] text-muted-foreground">
                                  {item.detail}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })}

                {displayContent.currentState.failingPRs.length > 0 && (
                  <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-muted-foreground">
                      <GitPullRequest className="w-3.5 h-3.5 shrink-0" />
                      <span>Failing CI PRs ({displayContent.currentState.failingPRs.length})</span>
                    </div>
                    <ul className="space-y-1.5">
                      {displayContent.currentState.failingPRs.map((pr) => (
                        <li key={pr.prId} className="text-xs text-foreground break-words">
                          <span className="font-mono text-muted-foreground mr-1">
                            #{pr.number}
                          </span>
                          <span>{pr.title}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Starter Issues */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Rocket className="w-4 h-4 text-primary shrink-0" />
              <span>First Starter Issues</span>
            </div>
            {displayContent.starterIssues.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No unassigned, unblocked starter issues are available right now.
              </p>
            ) : (
              <div className="space-y-2.5">
                {displayContent.starterIssues.map((iss) => {
                  const href = safeProjectHref(iss.href);
                  const isClaiming = claimingIssueId === iss.issueId;
                  const isClaimed = claimedIssueIds.has(iss.issueId);

                  return (
                    <div
                      key={iss.issueId}
                      className="rounded-lg border border-border bg-muted/20 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 min-w-0"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded shrink-0">
                            {projectSlug}-{iss.sequenceId}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted border border-border shrink-0">
                            {iss.priority}
                          </span>
                          {iss.estimate !== null && (
                            <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                              {iss.estimate} pt
                            </span>
                          )}
                          {iss.moduleName && (
                            <span className="text-[10px] text-muted-foreground truncate">
                              {iss.moduleName}
                            </span>
                          )}
                        </div>
                        {href ? (
                          <Link
                            href={href}
                            className="block text-xs sm:text-sm font-medium text-foreground hover:text-primary break-words"
                          >
                            {iss.title}
                          </Link>
                        ) : (
                          <div className="text-xs sm:text-sm font-medium text-foreground break-words">
                            {iss.title}
                          </div>
                        )}
                        <p className="text-xs text-foreground/85 break-words">{iss.whySafe}</p>
                        <p className="text-[11px] text-muted-foreground break-words">
                          {iss.whatYouWillLearn}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isClaiming || isClaimed}
                        onClick={() => handleClaim(iss.issueId, iss.sequenceId)}
                        className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground disabled:opacity-60 shrink-0 self-start cursor-pointer"
                      >
                        {isClaiming ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isClaimed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        ) : null}
                        <span>{isClaimed ? "Assigned to You" : "Assign to Me"}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
