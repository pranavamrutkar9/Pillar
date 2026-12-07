"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, AlertCircle, Lock, Settings2 } from "lucide-react";
import { savePrivacy } from "../../actions/profileActions";
import {
  PRIVACY_FLAG_OPTIONS,
  SHOWCASE_POLICY_BADGES,
  VISIBILITY_LABELS,
  buildPrivacyPreviewSentence,
  type ProfileProjectVisibility,
  type ProjectPrivacyFlags,
  type ProjectPrivacyRecord,
  type ProjectPrivacyUpdatePayload,
} from "../../lib/profilePrivacy";

interface ProfilePrivacyCardProps {
  item: ProjectPrivacyRecord;
  onSaved: (projectId: string, updated: ProjectPrivacyUpdatePayload) => void;
}

function extractFormState(item: ProjectPrivacyRecord): ProjectPrivacyUpdatePayload {
  return {
    visibility: item.visibility,
    showRole: item.showRole,
    showIssues: item.showIssues,
    showAdrs: item.showAdrs,
    showPullRequests: item.showPullRequests,
    showModules: item.showModules,
    includeInHeatmap: item.includeInHeatmap,
  };
}

function isSameState(a: ProjectPrivacyUpdatePayload, b: ProjectPrivacyUpdatePayload): boolean {
  return (
    a.visibility === b.visibility &&
    a.showRole === b.showRole &&
    a.showIssues === b.showIssues &&
    a.showAdrs === b.showAdrs &&
    a.showPullRequests === b.showPullRequests &&
    a.showModules === b.showModules &&
    a.includeInHeatmap === b.includeInHeatmap
  );
}

export default function ProfilePrivacyCard({ item, onSaved }: ProfilePrivacyCardProps) {
  const [savedState, setSavedState] = useState<ProjectPrivacyUpdatePayload>(() =>
    extractFormState(item)
  );
  const [draft, setDraft] = useState<ProjectPrivacyUpdatePayload>(() => extractFormState(item));
  const [prevItem, setPrevItem] = useState<ProjectPrivacyRecord>(item);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  if (item !== prevItem) {
    setPrevItem(item);
    const next = extractFormState(item);
    setSavedState(next);
    setDraft(next);
  }

  const isLockedNone = item.showcasePolicy === "NONE";
  const checkboxesDisabled = isLockedNone || draft.visibility === "PRIVATE" || isSaving;
  const isDirty = !isSameState(draft, savedState);

  const previewSentence = buildPrivacyPreviewSentence({
    projectName: item.name,
    showcasePolicy: item.showcasePolicy,
    ...draft,
  });

  const handleVisibilityChange = (nextVisibility: ProfileProjectVisibility) => {
    setDraft((prev) => ({
      ...prev,
      visibility: nextVisibility,
    }));
    setFeedback(null);
  };

  const handleFlagToggle = (key: keyof ProjectPrivacyFlags, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      [key]: checked,
    }));
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty || isSaving) return;

    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await savePrivacy(item.projectId, draft);
      if (!res.success) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      setSavedState(draft);
      onSaved(item.projectId, draft);
      setFeedback({ type: "success", message: "Saved project visibility settings." });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to save project settings.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const selectId = `privacy-visibility-${item.projectId}`;

  return (
    <form
      onSubmit={handleSave}
      aria-labelledby={`privacy-project-title-${item.projectId}`}
      className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3
              id={`privacy-project-title-${item.projectId}`}
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate"
            >
              {item.name}
            </h3>
            <span className="px-1.5 py-0.5 text-[11px] font-mono rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400">
              {item.slug}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              {isLockedNone && <Lock className="w-3 h-3" aria-hidden="true" />}
              <span>{SHOWCASE_POLICY_BADGES[item.showcasePolicy]}</span>
            </span>
            <span>
              Effective:{" "}
              <strong className="font-medium text-zinc-900 dark:text-zinc-200">
                {VISIBILITY_LABELS[item.effectiveVisibility]}
              </strong>
            </span>
          </div>
        </div>

        {(item.isProjectAdmin || item.isWorkspaceAdmin) && (
          <Link
            href={`/projects/${item.projectId}/settings?tab=profile`}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 shrink-0 self-start"
          >
            <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Project policy</span>
          </Link>
        )}
      </div>

      {/* Visibility select */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={selectId}
          className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
        >
          Profile visibility
        </label>
        <select
          id={selectId}
          value={draft.visibility}
          onChange={(e) => handleVisibilityChange(e.target.value as ProfileProjectVisibility)}
          disabled={isLockedNone || isSaving}
          className="w-full sm:max-w-xs px-3 py-2 text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 disabled:opacity-60"
        >
          {item.allowedVisibilities.map((vis) => (
            <option key={vis} value={vis}>
              {VISIBILITY_LABELS[vis]}
            </option>
          ))}
        </select>
      </div>

      {/* Granular opt-in checkboxes */}
      <fieldset disabled={checkboxesDisabled} className="space-y-2">
        <legend className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
          Included contributions
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
          {PRIVACY_FLAG_OPTIONS.map((flag) => {
            const checkboxId = `privacy-${item.projectId}-${flag.key}`;
            return (
              <label
                key={flag.key}
                htmlFor={checkboxId}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-sm transition-colors ${
                  checkboxesDisabled
                    ? "border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/70 dark:bg-zinc-900/40 text-zinc-400 dark:text-zinc-500 cursor-not-allowed"
                    : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/60 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                }`}
              >
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={draft[flag.key]}
                  disabled={checkboxesDisabled}
                  onChange={(e) => handleFlagToggle(flag.key, e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
                />
                <span>{flag.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Dynamic live preview */}
      <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2.5">
        {previewSentence}
      </p>

      {/* Footer & Feedback */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="min-h-[20px]">
          {feedback && (
            <p
              role="status"
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                feedback.type === "success"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={!isDirty || isSaving}
          className="px-4 py-2 text-xs font-medium rounded-md text-white bg-zinc-900 dark:text-zinc-950 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed self-end sm:self-auto"
        >
          {isSaving ? "Saving..." : "Save project"}
        </button>
      </div>
    </form>
  );
}
