"use client";

import React, { useState } from "react";
import { AlertTriangle, Check, Globe, Lock, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { setShowcasePolicy, setTechStack } from "../../actions/profileActions";
import {
  MAX_TECH_STACK_ITEMS,
  SHOWCASE_POLICY_BADGES,
  SHOWCASE_POLICY_OPTIONS,
  isTighteningShowcasePolicy,
  validateTechStackChipClient,
  type ProjectShowcasePolicy,
} from "../../lib/profilePrivacy";

interface PublicProfileTabProps {
  workspaceId: string;
  projectId: string;
  initialShowcasePolicy: ProjectShowcasePolicy;
  initialTechStack: string[];
  isWorkspaceAdmin: boolean;
  isProjectAdmin: boolean;
  onNotify: (feedback: { type: "error" | "success"; message: string } | null) => void;
}

export default function PublicProfileTab({
  workspaceId,
  projectId,
  initialShowcasePolicy,
  initialTechStack,
  isWorkspaceAdmin,
  isProjectAdmin,
  onNotify,
}: PublicProfileTabProps) {
  const router = useRouter();

  const [savedPolicy, setSavedPolicy] = useState<ProjectShowcasePolicy>(initialShowcasePolicy);
  const [policyDraft, setPolicyDraft] = useState<ProjectShowcasePolicy>(initialShowcasePolicy);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);

  const [savedStack, setSavedStack] = useState<string[]>(initialTechStack);
  const [chips, setChips] = useState<string[]>(initialTechStack);
  const [chipInput, setChipInput] = useState("");
  const [chipError, setChipError] = useState<string | null>(null);
  const [isSavingStack, setIsSavingStack] = useState(false);

  const [prevPropsKey, setPrevPropsKey] = useState(
    `${initialShowcasePolicy}::${initialTechStack.join("\0")}`
  );
  const currentPropsKey = `${initialShowcasePolicy}::${initialTechStack.join("\0")}`;
  if (currentPropsKey !== prevPropsKey) {
    setPrevPropsKey(currentPropsKey);
    setSavedPolicy(initialShowcasePolicy);
    setPolicyDraft(initialShowcasePolicy);
    setSavedStack(initialTechStack);
    setChips(initialTechStack);
  }

  const getErrorMessage = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  const isPolicyDirty = policyDraft !== savedPolicy;
  const tightening = isTighteningShowcasePolicy(savedPolicy, policyDraft);

  const isStackDirty =
    chips.length !== savedStack.length || chips.some((c, i) => c !== savedStack[i]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isWorkspaceAdmin || !isPolicyDirty || isSavingPolicy) return;
    setIsSavingPolicy(true);
    onNotify(null);
    try {
      const res = await setShowcasePolicy(workspaceId, projectId, policyDraft);
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      const nextPolicy = res.data.showcasePolicy ?? policyDraft;
      setSavedPolicy(nextPolicy);
      setPolicyDraft(nextPolicy);
      onNotify({ type: "success", message: "Updated workspace showcase policy." });
      router.refresh();
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to update showcase policy (403/error)."),
      });
    } finally {
      setIsSavingPolicy(false);
    }
  };

  const handleAddChip = () => {
    if (!isProjectAdmin) return;
    setChipError(null);
    const check = validateTechStackChipClient(chipInput, chips);
    if (!check.valid) {
      setChipError(check.error || "Invalid technology tag.");
      return;
    }
    setChips((prev) => [...prev, check.value]);
    setChipInput("");
  };

  const handleChipInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      handleAddChip();
    }
  };

  const handleRemoveChip = (index: number) => {
    if (!isProjectAdmin) return;
    setChipError(null);
    setChips((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveStack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isProjectAdmin || !isStackDirty || isSavingStack) return;
    setIsSavingStack(true);
    setChipError(null);
    onNotify(null);
    try {
      const res = await setTechStack(projectId, chips);
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      const nextStack = Array.isArray(res.data.techStack) ? res.data.techStack : chips;
      setSavedStack(nextStack);
      setChips(nextStack);
      onNotify({ type: "success", message: "Saved project tech stack." });
      router.refresh();
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to update project tech stack."),
      });
    } finally {
      setIsSavingStack(false);
    }
  };

  return (
    <section aria-labelledby="project-public-profile-heading" className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-5 space-y-1">
        <h2
          id="project-public-profile-heading"
          className="text-sm font-semibold text-foreground flex items-center gap-2"
        >
          <Globe className="w-4 h-4 text-primary" aria-hidden="true" />
          <span>Public profile</span>
        </h2>
        <p className="text-xs text-muted-foreground">
          Control whether members can showcase this project on their public profiles and declare the
          project&apos;s technologies.
        </p>
      </div>

      {/* Showcase Policy Section */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">Showcase policy</h3>
            <p className="text-xs text-muted-foreground">
              Sets the maximum visibility any member may choose for this project on their public
              profile.
            </p>
          </div>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground self-start">
            {SHOWCASE_POLICY_BADGES[savedPolicy]}
          </span>
        </div>

        {!isWorkspaceAdmin ? (
          <div className="rounded-lg border border-border bg-muted/40 p-3.5 flex items-start gap-2.5 text-xs text-muted-foreground">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Only workspace administrators can change the showcase policy. Current policy:{" "}
              <strong className="text-foreground">{savedPolicy}</strong>.
            </span>
          </div>
        ) : (
          <form onSubmit={handleSavePolicy} className="space-y-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="showcase-policy-select"
                className="text-xs font-medium text-foreground"
              >
                Workspace showcase policy
              </label>
              <select
                id="showcase-policy-select"
                value={policyDraft}
                onChange={(e) => setPolicyDraft(e.target.value as ProjectShowcasePolicy)}
                disabled={isSavingPolicy}
                className="w-full sm:max-w-md px-3 py-2 text-xs sm:text-sm rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {SHOWCASE_POLICY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {SHOWCASE_POLICY_OPTIONS.find((o) => o.value === policyDraft)?.description}
              </p>
            </div>

            <div
              className={`rounded-lg border px-3 py-2.5 text-xs flex items-start gap-2 ${
                tightening
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                  : "border-border bg-muted/30 text-muted-foreground"
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Tightening the showcase policy immediately clamps existing member visibility
                preferences (for example, Public &rarr; Anonymized or Private). If the policy is
                loosened later, members must opt back in manually.
              </span>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!isPolicyDirty || isSavingPolicy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSavingPolicy ? "Saving..." : "Save showcase policy"}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Tech Stack Section */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">Tech stack</h3>
            <p className="text-xs text-muted-foreground">
              Declared technologies appear on contributors&apos; skills sections when they showcase
              this project.
            </p>
          </div>
          <span className="text-xs font-mono text-muted-foreground shrink-0">
            {chips.length}/{MAX_TECH_STACK_ITEMS}
          </span>
        </div>

        {!isProjectAdmin ? (
          <div className="space-y-3">
            {savedStack.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {savedStack.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-muted border border-border text-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No tech stack tags configured.</p>
            )}
            <div className="rounded-lg border border-border bg-muted/40 p-3 flex items-start gap-2 text-xs text-muted-foreground">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Only project or workspace administrators can edit tech stack tags.</span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveStack} className="space-y-4">
            {/* Existing chips */}
            {chips.length > 0 ? (
              <div className="flex flex-wrap gap-2" aria-label="Configured tech stack tags">
                {chips.map((tag, idx) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md text-xs font-medium bg-muted border border-border text-foreground"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveChip(idx)}
                      aria-label={`Remove ${tag}`}
                      disabled={isSavingStack}
                      className="p-0.5 rounded hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No technologies added yet. Add up to {MAX_TECH_STACK_ITEMS} tags.
              </p>
            )}

            {/* Add chip input */}
            <div className="space-y-1.5">
              <label htmlFor="tech-stack-input" className="text-xs font-medium text-foreground">
                Add technology
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="tech-stack-input"
                  type="text"
                  value={chipInput}
                  onChange={(e) => {
                    setChipInput(e.target.value);
                    setChipError(null);
                  }}
                  onKeyDown={handleChipInputKeyDown}
                  placeholder="e.g. TypeScript, Next.js, PostgreSQL"
                  disabled={isSavingStack || chips.length >= MAX_TECH_STACK_ITEMS}
                  className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={handleAddChip}
                  disabled={
                    isSavingStack ||
                    !chipInput.trim() ||
                    chips.length >= MAX_TECH_STACK_ITEMS
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-border bg-muted hover:bg-muted/80 text-foreground transition-colors disabled:opacity-40 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
              {chipError && (
                <p role="alert" className="text-xs text-red-500 dark:text-red-400">
                  {chipError}
                </p>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={!isStackDirty || isSavingStack}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSavingStack ? "Saving..." : "Save tech stack"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
