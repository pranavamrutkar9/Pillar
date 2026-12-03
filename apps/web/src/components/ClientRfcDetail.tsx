"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Layers,
  ListTodo,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  User,
} from "lucide-react";
import {
  addRfcSectionAction,
  addTaskAction,
  castVoteAction,
  spawnIssuesAction,
  updateRfcStatusAction,
} from "../actions/rfcActions";
import {
  formatRfcShortId,
  RfcDetailRecord,
  RfcProjectContext,
  RfcStatus,
  RfcStatusBadge,
  RfcVoteType,
} from "./RfcShared";

interface ClientRfcDetailProps {
  project: RfcProjectContext;
  rfc: RfcDetailRecord;
  canManage: boolean;
  currentUserId?: string | null;
}

const LIFECYCLE_STEPS: Array<{ status: RfcStatus; label: string }> = [
  { status: "DRAFT", label: "Draft" },
  { status: "IN_REVIEW", label: "In Review" },
  { status: "ACCEPTED", label: "Accepted" },
  { status: "IMPLEMENTED", label: "Implemented" },
];

const STATUS_DESCRIPTIONS: Record<RfcStatus, string> = {
  DRAFT: "Work in progress. Add specification sections before submitting for review.",
  IN_REVIEW: "Open for team feedback and consensus voting from project members.",
  ACCEPTED: "Approved for implementation. Ready to spawn tracked project issues.",
  IMPLEMENTED: "Implementation completed and recorded for engineering reference.",
};

export default function ClientRfcDetail({
  project,
  rfc,
  canManage,
  currentUserId,
}: ClientRfcDetailProps) {
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState("");
  const [confirmAction, setConfirmAction] = useState<"implement" | "spawn" | null>(null);

  // Add Section state
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [sectionTitle, setSectionTitle] = useState("");
  const [sectionContent, setSectionContent] = useState("");

  // Add Task state
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [taskDescription, setTaskDescription] = useState("");

  const isDraft = rfc.status === "DRAFT";
  const isReview = rfc.status === "IN_REVIEW";
  const isAccepted = rfc.status === "ACCEPTED";
  const isImplemented = rfc.status === "IMPLEMENTED";

  const shortId = formatRfcShortId(rfc.id);
  const sections = useMemo(
    () => [...(rfc.sections || [])].sort((a, b) => a.position - b.position),
    [rfc.sections]
  );
  const tasks = rfc.tasks || [];
  const ungeneratedTasks = tasks.filter((t) => !t.generatedIssueId);
  const spawnedTasks = tasks.filter((t) => Boolean(t.generatedIssueId));
  const linkedModules = rfc.modules || [];

  const voteStats = useMemo(() => {
    const votes = rfc.votes || [];
    let approvals = 0;
    let changes = 0;
    let abstains = 0;
    let myVote: RfcVoteType | null = null;

    for (const v of votes) {
      if (v.vote === "APPROVE") approvals += 1;
      else if (v.vote === "REQUEST_CHANGES") changes += 1;
      else if (v.vote === "ABSTAIN") abstains += 1;

      if (currentUserId && v.userId === currentUserId) {
        myVote = v.vote;
      }
    }

    const total = votes.length;
    const approvePct = total > 0 ? (approvals / total) * 100 : 0;
    const changesPct = total > 0 ? (changes / total) * 100 : 0;
    const abstainPct = total > 0 ? (abstains / total) * 100 : 0;

    return {
      total,
      approvals,
      changes,
      abstains,
      myVote,
      approvePct,
      changesPct,
      abstainPct,
    };
  }, [rfc.votes, currentUserId]);

  const currentStepIdx = LIFECYCLE_STEPS.findIndex((s) => s.status === rfc.status);

  const runMutation = async (fn: () => Promise<void>, fallbackMessage: string) => {
    if (isUpdating) return;
    setIsUpdating(true);
    setError("");
    try {
      await fn();
      router.refresh();
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "";
      setError(
        raw && !/internal server error|econnrefused|fetch failed/i.test(raw)
          ? raw
          : fallbackMessage
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleStatusChange = (status: RfcStatus) => {
    setConfirmAction(null);
    return runMutation(
      () => updateRfcStatusAction(project.id, rfc.id, status),
      "Unable to update RFC status."
    );
  };

  const handleVote = (vote: RfcVoteType) => {
    return runMutation(
      () => castVoteAction(project.id, rfc.id, vote),
      "Unable to submit vote."
    );
  };

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionTitle.trim() || !sectionContent.trim()) {
      setError("Section title and content are required.");
      return;
    }
    await runMutation(async () => {
      await addRfcSectionAction(project.id, rfc.id, {
        title: sectionTitle.trim(),
        content: sectionContent.trim(),
        position: sections.length,
      });
      setSectionTitle("");
      setSectionContent("");
      setIsAddingSection(false);
    }, "Unable to add section.");
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskDescription.trim()) {
      setError("Task description is required.");
      return;
    }
    await runMutation(async () => {
      await addTaskAction(project.id, rfc.id, taskDescription.trim());
      setTaskDescription("");
      setIsAddingTask(false);
    }, "Unable to add implementation task.");
  };

  const handleSpawnIssues = () => {
    setConfirmAction(null);
    return runMutation(
      () => spawnIssuesAction(project.id, rfc.id),
      "Unable to spawn issues from tasks."
    );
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
    <div className="w-full max-w-6xl mx-auto pb-12 space-y-5">
      {/* Top Navigation */}
      <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
          <Link
            href={`/projects/${project.id}/rfcs`}
            className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors font-medium shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to RFCs</span>
          </Link>
          <span className="text-border select-none">/</span>
          <span title={rfc.id} className="font-mono text-[11px] text-primary truncate">
            {shortId}
          </span>
        </div>

        <RfcStatusBadge status={rfc.status} />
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

      {/* Document Header */}
      <header className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-border/60">
        <div className="min-w-0 space-y-2">
          <div className="font-mono text-xs font-medium text-primary">
            {shortId}
          </div>
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-foreground leading-snug break-words">
            {rfc.title}
          </h1>
          {rfc.summary && (
            <p className="text-sm text-muted-foreground leading-relaxed max-w-3xl">
              {rfc.summary}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" />
              <span className="font-medium text-foreground/90">
                {rfc.author?.username || "Unknown"}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <Calendar className="w-3.5 h-3.5" />
              <span>Created {formatDate(rfc.createdAt)}</span>
            </span>
            {rfc.updatedAt && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                <Clock className="w-3.5 h-3.5" />
                <span>Updated {formatDate(rfc.updatedAt)}</span>
              </span>
            )}
          </div>
        </div>

        {/* Compact Real Vote Counters */}
        <div className="flex items-center gap-2 shrink-0 self-start">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs font-mono">
            <ThumbsUp className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-semibold text-foreground">{voteStats.approvals}</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs font-mono">
            <ThumbsDown className="w-3.5 h-3.5 text-rose-400" />
            <span className="font-semibold text-foreground">{voteStats.changes}</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs font-mono">
            <Minus className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="font-semibold text-foreground">{voteStats.abstains}</span>
          </div>
        </div>
      </header>

      {/* Two-Column Document + Contextual Review Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_330px] gap-8 items-start">
        {/* Main Document Column */}
        <div className="min-w-0 space-y-8">
          {/* Ordered Specification Sections */}
          <div className="space-y-6">
            {sections.length === 0 ? (
              <div className="py-8 px-4 rounded-xl border border-dashed border-border text-center">
                <p className="text-xs text-muted-foreground">
                  No specification sections have been added to this RFC yet.
                </p>
              </div>
            ) : (
              sections.map((section, idx) => (
                <section
                  key={section.id}
                  className={idx > 0 ? "pt-6 border-t border-border/60 space-y-2.5" : "space-y-2.5"}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-foreground pl-3 border-l-2 border-primary/70">
                      {section.title}
                    </h2>
                    {(section._count?.comments ?? 0) > 0 && (
                      <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                        {section._count?.comments}{" "}
                        {section._count?.comments === 1 ? "comment" : "comments"}
                      </span>
                    )}
                  </div>
                  <div className="text-sm leading-7 text-foreground/85 whitespace-pre-wrap break-words pl-3.5">
                    {section.content}
                  </div>
                </section>
              ))
            )}

            {/* Add Section (DRAFT or IN_REVIEW) */}
            {canManage && (isDraft || isReview) && (
              <div className="pt-2">
                {!isAddingSection ? (
                  <button
                    type="button"
                    onClick={() => setIsAddingSection(true)}
                    className="w-full py-2.5 border border-dashed border-border rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Specification Section</span>
                  </button>
                ) : (
                  <form
                    onSubmit={handleAddSection}
                    className="p-4 rounded-xl border border-border bg-card space-y-3"
                  >
                    <div className="text-xs font-semibold text-foreground">
                      New Specification Section
                    </div>
                    <input
                      type="text"
                      required
                      autoFocus
                      placeholder="Section title (e.g. Context, Considered Options, Rollout Plan)"
                      value={sectionTitle}
                      onChange={(e) => setSectionTitle(e.target.value)}
                      disabled={isUpdating}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                    <textarea
                      required
                      rows={5}
                      placeholder="Write technical details, trade-offs, or architecture notes..."
                      value={sectionContent}
                      onChange={(e) => setSectionContent(e.target.value)}
                      disabled={isUpdating}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingSection(false);
                          setSectionTitle("");
                          setSectionContent("");
                        }}
                        disabled={isUpdating}
                        className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isUpdating || !sectionTitle.trim() || !sectionContent.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {isUpdating && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>Save Section</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Implementation Tasks Section */}
          <section className="pt-6 border-t border-border/60 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-foreground pl-3 border-l-2 border-primary/70">
                  Implementation Tasks
                </h2>
                <span className="text-xs font-mono text-muted-foreground">
                  ({tasks.length})
                </span>
              </div>

              {canManage && isAccepted && ungeneratedTasks.length > 0 && confirmAction !== "spawn" && (
                <button
                  type="button"
                  onClick={() => setConfirmAction("spawn")}
                  disabled={isUpdating}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Spawn {ungeneratedTasks.length}{" "}
                    {ungeneratedTasks.length === 1 ? "Issue" : "Issues"}
                  </span>
                </button>
              )}
            </div>

            {confirmAction === "spawn" && (
              <div className="p-3 rounded-lg border border-primary/30 bg-primary/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-foreground">
                  Create <strong>{ungeneratedTasks.length}</strong> project{" "}
                  {ungeneratedTasks.length === 1 ? "issue" : "issues"} from ungenerated tasks?
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    disabled={isUpdating}
                    className="px-2.5 py-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSpawnIssues}
                    disabled={isUpdating}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-primary text-primary-foreground hover:opacity-90 font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {isUpdating && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>Confirm Spawn</span>
                  </button>
                </div>
              </div>
            )}

            {tasks.length === 0 ? (
              <p className="text-xs text-muted-foreground pl-3.5">
                No implementation tasks defined yet.
              </p>
            ) : (
              <ul className="divide-y divide-border/60 border border-border rounded-xl bg-card overflow-hidden">
                {tasks.map((task) => {
                  const isSpawned = Boolean(task.generatedIssueId);
                  return (
                    <li
                      key={task.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {isSpawned ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <div className="w-4 h-4 rounded-sm border border-border shrink-0 mt-0.5" />
                        )}
                        <span
                          className={
                            isSpawned
                              ? "text-muted-foreground line-through break-words"
                              : "text-foreground break-words"
                          }
                        >
                          {task.description}
                        </span>
                      </div>

                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${
                          isSpawned
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : "bg-muted text-muted-foreground border-border"
                        }`}
                      >
                        {isSpawned ? "Issue spawned" : "Pending"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            {canManage && (
              <div>
                {!isAddingTask ? (
                  <button
                    type="button"
                    onClick={() => setIsAddingTask(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Implementation Task</span>
                  </button>
                ) : (
                  <form
                    onSubmit={handleAddTask}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <input
                      type="text"
                      required
                      autoFocus
                      placeholder="Describe implementation task..."
                      value={taskDescription}
                      onChange={(e) => setTaskDescription(e.target.value)}
                      disabled={isUpdating}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isUpdating || !taskDescription.trim()}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-foreground text-background hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        Add Task
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingTask(false);
                          setTaskDescription("");
                        }}
                        disabled={isUpdating}
                        className="px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Contextual Right Rail */}
        <aside className="min-w-0 lg:border-l lg:border-border/60 lg:pl-6 space-y-6">
          {/* Lifecycle Stepper & Valid Actions */}
          <section className="space-y-3">
            <h2 className="text-xs font-semibold text-foreground">Lifecycle</h2>

            {/* 4-Step Progress Indicator */}
            <div className="grid grid-cols-4 gap-1 pt-1">
              {LIFECYCLE_STEPS.map((step, idx) => {
                const isComplete = idx < currentStepIdx;
                const isCurrent = idx === currentStepIdx;
                return (
                  <div key={step.status} className="flex flex-col items-center gap-1.5">
                    <div className="w-full flex items-center">
                      <div
                        className={`h-0.5 flex-1 ${
                          idx === 0
                            ? "bg-transparent"
                            : idx <= currentStepIdx
                            ? "bg-primary"
                            : "bg-border"
                        }`}
                      />
                      <div
                        className={`w-4 h-4 rounded-full flex items-center justify-center border text-[9px] shrink-0 ${
                          isCurrent
                            ? "bg-primary border-primary text-primary-foreground"
                            : isComplete
                            ? "bg-primary/20 border-primary/50 text-primary"
                            : "bg-card border-border text-muted-foreground"
                        }`}
                      >
                        {(isComplete || isCurrent) && <Check className="w-2.5 h-2.5" />}
                      </div>
                      <div
                        className={`h-0.5 flex-1 ${
                          idx === LIFECYCLE_STEPS.length - 1
                            ? "bg-transparent"
                            : idx < currentStepIdx
                            ? "bg-primary"
                            : "bg-border"
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[10px] text-center leading-tight ${
                        isCurrent
                          ? "text-foreground font-medium"
                          : "text-muted-foreground"
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="p-3 rounded-lg border border-border bg-card text-xs text-muted-foreground leading-relaxed">
              {STATUS_DESCRIPTIONS[rfc.status]}
            </div>

            {canManage && !isImplemented && (
              <div className="space-y-2 pt-1">
                {isDraft && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange("IN_REVIEW")}
                    disabled={isUpdating}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                  >
                    {isUpdating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Submit for Review</span>
                  </button>
                )}

                {isReview && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => handleStatusChange("ACCEPTED")}
                      disabled={isUpdating}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                    >
                      {isUpdating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Accept RFC</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange("DRAFT")}
                      disabled={isUpdating}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-card hover:bg-muted text-foreground transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>Return to Draft</span>
                    </button>
                  </div>
                )}

                {isAccepted && (
                  <>
                    {confirmAction === "implement" ? (
                      <div className="p-3 rounded-lg border border-border bg-card space-y-2 text-xs">
                        <p className="text-foreground">
                          Mark this RFC as <strong>Implemented</strong>? This status is final.
                        </p>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            disabled={isUpdating}
                            className="px-2.5 py-1 text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange("IMPLEMENTED")}
                            disabled={isUpdating}
                            className="px-3 py-1 rounded-md bg-primary text-primary-foreground hover:opacity-90 font-semibold disabled:opacity-50 cursor-pointer"
                          >
                            Confirm
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmAction("implement")}
                        disabled={isUpdating}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark as Implemented</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* Votes Summary & Actions */}
          <section className="pt-5 border-t border-border/60 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-foreground">Votes</h2>
              <span className="text-[11px] font-mono text-muted-foreground">
                {voteStats.total} {voteStats.total === 1 ? "vote" : "votes"}
              </span>
            </div>

            {/* Proportion Bar */}
            <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden flex">
              {voteStats.total > 0 && (
                <>
                  {voteStats.approvePct > 0 && (
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${voteStats.approvePct}%` }}
                    />
                  )}
                  {voteStats.changesPct > 0 && (
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${voteStats.changesPct}%` }}
                    />
                  )}
                  {voteStats.abstainPct > 0 && (
                    <div
                      className="h-full bg-muted-foreground/50"
                      style={{ width: `${voteStats.abstainPct}%` }}
                    />
                  )}
                </>
              )}
            </div>

            <div className="text-[11px] text-muted-foreground font-mono">
              {voteStats.approvals} Approve · {voteStats.changes} Changes ·{" "}
              {voteStats.abstains} Abstain
            </div>

            {canManage && (isDraft || isReview || isAccepted) && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleVote("APPROVE")}
                  disabled={isUpdating}
                  className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-50 cursor-pointer ${
                    voteStats.myVote === "APPROVE"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                      : "bg-card border-border text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  }`}
                >
                  <ThumbsUp className="w-3 h-3" />
                  <span>Approve</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleVote("REQUEST_CHANGES")}
                  disabled={isUpdating}
                  className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-50 cursor-pointer ${
                    voteStats.myVote === "REQUEST_CHANGES"
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-400"
                      : "bg-card border-border text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  }`}
                >
                  <ThumbsDown className="w-3 h-3" />
                  <span>Changes</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleVote("ABSTAIN")}
                  disabled={isUpdating}
                  className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-50 cursor-pointer ${
                    voteStats.myVote === "ABSTAIN"
                      ? "bg-muted border-foreground/30 text-foreground"
                      : "bg-card border-border text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  }`}
                >
                  <Minus className="w-3 h-3" />
                  <span>Abstain</span>
                </button>
              </div>
            )}
          </section>

          {/* Implementation Task Summary */}
          <section className="pt-5 border-t border-border/60 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                <ListTodo className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Tasks Summary</span>
              </h2>
              <span className="text-[11px] font-mono text-muted-foreground">
                {spawnedTasks.length}/{tasks.length} spawned
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {tasks.length === 0
                ? "No implementation tasks added."
                : `${ungeneratedTasks.length} pending issue generation, ${spawnedTasks.length} converted to issues.`}
            </p>
          </section>

          {/* Related Modules (only rendered when modules are returned) */}
          {linkedModules.length > 0 && (
            <section className="pt-5 border-t border-border/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Modules</span>
                </h2>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {linkedModules.length}
                </span>
              </div>
              <ul className="space-y-1.5">
                {linkedModules.map((entry) => (
                  <li key={entry.id}>
                    <Link
                      href={`/projects/${project.id}/modules/${entry.module.id}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-border bg-card hover:border-primary/40 text-xs text-foreground hover:text-primary transition-colors"
                    >
                      <span className="truncate">{entry.module.name}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
