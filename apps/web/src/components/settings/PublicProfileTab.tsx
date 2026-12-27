"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Plus,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { setShowcasePolicy, setTechStack } from "../../actions/profileActions";
import {
  getProjectMilestones,
  getShowcaseSettings,
  renameShowcaseSlug,
  toggleMilestoneVisibility,
  updateShowcaseSettings,
  type ProjectMilestoneAdminRecord,
  type ShowcaseSettingsRecord,
} from "../../actions/showcaseActions";
import {
  MAX_TECH_STACK_ITEMS,
  SHOWCASE_POLICY_BADGES,
  SHOWCASE_POLICY_OPTIONS,
  isTighteningShowcasePolicy,
  validateTechStackChipClient,
  type ProjectShowcasePolicy,
} from "../../lib/profilePrivacy";
import {
  isSafeHttpsUrl,
  MAX_SLUG_RENAMES_PER_WINDOW,
  SHOWCASE_SUMMARY_MAX_LENGTH,
  validateProjectSlugClient,
} from "../../lib/projectSlug";

interface PublicProfileTabProps {
  workspaceId: string;
  projectId: string;
  projectName: string;
  initialShowcasePolicy: ProjectShowcasePolicy;
  initialTechStack: string[];
  isWorkspaceAdmin: boolean;
  isProjectAdmin: boolean;
  onNotify: (feedback: { type: "error" | "success"; message: string } | null) => void;
}

function formatUtcDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function PublicProfileTab({
  workspaceId,
  projectId,
  projectName,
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

  const [showcase, setShowcase] = useState<ShowcaseSettingsRecord | null>(null);
  const [milestones, setMilestones] = useState<ProjectMilestoneAdminRecord[]>([]);
  const [isLoadingShowcase, setIsLoadingShowcase] = useState(false);
  const [showcaseLoadError, setShowcaseLoadError] = useState<string | null>(null);
  const [cachePurgeWarning, setCachePurgeWarning] = useState(false);

  // Showcase form drafts
  const [claimSlugDraft, setClaimSlugDraft] = useState("");
  const [summaryDraft, setSummaryDraft] = useState("");
  const [liveDemoUrlDraft, setLiveDemoUrlDraft] = useState("");
  const [showRepoLinkDraft, setShowRepoLinkDraft] = useState(false);
  const [showTeamDraft, setShowTeamDraft] = useState(false);
  const [showRoadmapDraft, setShowRoadmapDraft] = useState(false);
  const [showMilestonesDraft, setShowMilestonesDraft] = useState(false);

  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [isSavingShowcase, setIsSavingShowcase] = useState(false);

  // Rename state
  const [renameSlugDraft, setRenameSlugDraft] = useState("");
  const [showRenameConfirm, setShowRenameConfirm] = useState(false);
  const [isRenamingSlug, setIsRenamingSlug] = useState(false);
  const [togglingMilestoneId, setTogglingMilestoneId] = useState<string | null>(null);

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

  const syncDraftsFromRecord = (record: ShowcaseSettingsRecord) => {
    setShowcase(record);
    setSummaryDraft(record.showcaseSummary ?? "");
    setLiveDemoUrlDraft(record.liveDemoUrl ?? "");
    setShowRepoLinkDraft(record.showRepositoryLink);
    setShowTeamDraft(record.showTeam);
    setShowRoadmapDraft(record.showRoadmap);
    setShowMilestonesDraft(record.showMilestones);
  };

  useEffect(() => {
    if (!isProjectAdmin) return;
    let active = true;
    setIsLoadingShowcase(true);
    setShowcaseLoadError(null);

    Promise.all([getShowcaseSettings(projectId), getProjectMilestones(projectId)])
      .then(([settingsRes, milestonesRes]) => {
        if (!active) return;
        if (settingsRes.success) {
          syncDraftsFromRecord(settingsRes.data);
          setSavedPolicy(settingsRes.data.showcasePolicy);
          setPolicyDraft(settingsRes.data.showcasePolicy);
        } else {
          setShowcaseLoadError(settingsRes.error);
        }
        if (milestonesRes.success) {
          setMilestones(milestonesRes.data);
        }
      })
      .catch(() => {
        if (active) setShowcaseLoadError("Unable to load public showcase settings.");
      })
      .finally(() => {
        if (active) setIsLoadingShowcase(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, isProjectAdmin]);

  const affectedSlugs = [
    showcase?.showcaseSlug,
    ...(showcase?.previousSlugs ?? []),
  ];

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
      const res = await setShowcasePolicy(workspaceId, projectId, policyDraft, affectedSlugs);
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      const nextPolicy = res.data.showcasePolicy ?? policyDraft;
      setSavedPolicy(nextPolicy);
      setPolicyDraft(nextPolicy);
      if (res.data.cachePurged === false) {
        setCachePurgeWarning(true);
      }
      if (showcase) {
        setShowcase({
          ...showcase,
          showcasePolicy: nextPolicy,
          isShowcasePublic:
            nextPolicy === "PUBLIC_ALLOWED"
              ? res.data.isShowcasePublic ?? showcase.isShowcasePublic
              : false,
        });
      }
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
      const res = await setTechStack(projectId, chips, affectedSlugs);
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

  const normalizedSummary = summaryDraft.trim();
  const normalizedLiveDemo = liveDemoUrlDraft.trim();
  const claimSlugCheck = validateProjectSlugClient(claimSlugDraft);
  const renameSlugCheck = validateProjectSlugClient(renameSlugDraft);

  const validateShowcaseFields = (): string | null => {
    if (normalizedSummary.length > SHOWCASE_SUMMARY_MAX_LENGTH) {
      return `Showcase summary must be at most ${SHOWCASE_SUMMARY_MAX_LENGTH} characters.`;
    }
    if (normalizedLiveDemo.length > 0 && !isSafeHttpsUrl(normalizedLiveDemo)) {
      return "Live demo URL must be a valid https:// URL without embedded credentials.";
    }
    return null;
  };

  const handleConfirmPublish = async () => {
    if (!showcase || isSavingShowcase) return;
    const fieldError = validateShowcaseFields();
    if (fieldError) {
      onNotify({ type: "error", message: fieldError });
      return;
    }
    if (!showcase.showcaseSlug && !claimSlugCheck.valid) {
      onNotify({ type: "error", message: claimSlugCheck.error || "Invalid showcase slug." });
      return;
    }

    setIsSavingShowcase(true);
    onNotify(null);
    setCachePurgeWarning(false);

    try {
      const res = await updateShowcaseSettings(
        projectId,
        {
          isShowcasePublic: true,
          ...(!showcase.showcaseSlug ? { showcaseSlug: claimSlugCheck.normalized } : {}),
          showcaseSummary: normalizedSummary || null,
          liveDemoUrl: normalizedLiveDemo || null,
          showRepositoryLink: showRepoLinkDraft,
          showTeam: showTeamDraft,
          showRoadmap: showRoadmapDraft,
          showMilestones: showMilestonesDraft,
        }
      );
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      if (res.data.cachePurged === false) {
        setCachePurgeWarning(true);
      }
      syncDraftsFromRecord({
        ...showcase,
        ...res.data,
        previousSlugs: showcase.previousSlugs,
        slugChangesRemaining: showcase.slugChangesRemaining,
      });
      setShowPublishConfirm(false);
      setClaimSlugDraft("");
      onNotify({ type: "success", message: "Published project showcase page." });
      router.refresh();
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to publish project showcase."),
      });
    } finally {
      setIsSavingShowcase(false);
    }
  };

  const handleUnpublish = async () => {
    if (!showcase || isSavingShowcase) return;
    setIsSavingShowcase(true);
    onNotify(null);
    setCachePurgeWarning(false);

    try {
      const res = await updateShowcaseSettings(
        projectId,
        { isShowcasePublic: false }
      );
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      if (res.data.cachePurged === false) {
        setCachePurgeWarning(true);
      }
      syncDraftsFromRecord({
        ...showcase,
        ...res.data,
        previousSlugs: showcase.previousSlugs,
        slugChangesRemaining: showcase.slugChangesRemaining,
      });
      setShowPublishConfirm(false);
      onNotify({ type: "success", message: "Unpublished project showcase page." });
      router.refresh();
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to unpublish project showcase."),
      });
    } finally {
      setIsSavingShowcase(false);
    }
  };

  const handleSaveShowcaseSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showcase || isSavingShowcase) return;
    const fieldError = validateShowcaseFields();
    if (fieldError) {
      onNotify({ type: "error", message: fieldError });
      return;
    }

    setIsSavingShowcase(true);
    onNotify(null);
    setCachePurgeWarning(false);

    try {
      const res = await updateShowcaseSettings(
        projectId,
        {
          showcaseSummary: normalizedSummary || null,
          liveDemoUrl: normalizedLiveDemo || null,
          showRepositoryLink: showRepoLinkDraft,
          showTeam: showTeamDraft,
          showRoadmap: showRoadmapDraft,
          showMilestones: showMilestonesDraft,
        }
      );
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      if (res.data.cachePurged === false) {
        setCachePurgeWarning(true);
      }
      syncDraftsFromRecord({
        ...showcase,
        ...res.data,
        previousSlugs: showcase.previousSlugs,
        slugChangesRemaining: showcase.slugChangesRemaining,
      });
      onNotify({ type: "success", message: "Saved public showcase settings." });
      router.refresh();
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to save showcase settings."),
      });
    } finally {
      setIsSavingShowcase(false);
    }
  };

  const handleConfirmRename = async () => {
    if (!showcase || isRenamingSlug || !renameSlugCheck.valid) return;
    setIsRenamingSlug(true);
    onNotify(null);
    setCachePurgeWarning(false);

    try {
      const res = await renameShowcaseSlug(
        projectId,
        renameSlugCheck.normalized
      );
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      if (res.data.cachePurged === false) {
        setCachePurgeWarning(true);
      }
      setShowcase({
        ...showcase,
        showcaseSlug: res.data.showcaseSlug,
        previousSlugs: res.data.previousSlugs,
        slugChangesRemaining: res.data.slugChangesRemaining,
      });
      setRenameSlugDraft("");
      setShowRenameConfirm(false);
      onNotify({
        type: "success",
        message: `Renamed showcase slug to /projects/${res.data.showcaseSlug}.`,
      });
      router.refresh();
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to rename showcase slug."),
      });
    } finally {
      setIsRenamingSlug(false);
    }
  };

  const handleToggleMilestone = async (m: ProjectMilestoneAdminRecord) => {
    if (togglingMilestoneId) return;
    setTogglingMilestoneId(m.id);
    onNotify(null);
    setCachePurgeWarning(false);

    try {
      const res = await toggleMilestoneVisibility(
        projectId,
        m.id,
        !m.isHidden
      );
      if (!res.success) {
        onNotify({ type: "error", message: res.error });
        return;
      }
      if (res.data.cachePurged === false) {
        setCachePurgeWarning(true);
      }
      setMilestones((prev) =>
        prev.map((item) => (item.id === m.id ? { ...item, isHidden: res.data.isHidden } : item))
      );
      onNotify({
        type: "success",
        message: res.data.isHidden
          ? `Hid milestone "${m.title}" from showcase.`
          : `Restored milestone "${m.title}" on showcase.`,
      });
      router.refresh();
    } catch (err) {
      onNotify({
        type: "error",
        message: getErrorMessage(err, "Failed to update milestone visibility."),
      });
    } finally {
      setTogglingMilestoneId(null);
    }
  };

  const showcaseAllowed = savedPolicy === "PUBLIC_ALLOWED";

  return (
    <section aria-labelledby="project-public-profile-heading" className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-5 space-y-1">
        <h2
          id="project-public-profile-heading"
          className="text-sm font-semibold text-foreground flex items-center gap-2"
        >
          <Globe className="w-4 h-4 text-primary" aria-hidden="true" />
          <span>Public profile &amp; showcase</span>
        </h2>
        <p className="text-xs text-muted-foreground">
          Control member profile visibility, declare project technologies, and optionally publish a
          dedicated public showcase page at /projects/[slug].
        </p>
      </div>

      {/* Showcase Policy Section */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">Showcase policy</h3>
            <p className="text-xs text-muted-foreground">
              Sets the maximum visibility any member may choose and whether a public project
              showcase page can be published.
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
                preferences and unpublishes the project showcase if moved away from Public allowed.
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
              Declared technologies appear on contributors&apos; skills sections and on the public
              project showcase.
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

      {/* Public Showcase Page Section */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">Public showcase page</h3>
            <p className="text-xs text-muted-foreground">
              Publish a curated public page at <span className="font-mono">/projects/[slug]</span>{" "}
              for external visitors and followers.
            </p>
          </div>
          {showcase?.showcaseSlug && (
            <span
              className={`text-[11px] font-mono px-2 py-0.5 rounded border self-start ${
                showcase.isShowcasePublic && showcaseAllowed
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25"
                  : "bg-muted text-muted-foreground border-border"
              }`}
            >
              {showcase.isShowcasePublic && showcaseAllowed ? "Public" : "Unpublished"}
            </span>
          )}
        </div>

        {cachePurgeWarning && (
          <div
            role="alert"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-600 dark:text-amber-300 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Changes saved to the database, but immediate cache purge failed. Public pages may
              reflect prior cached data for up to 60 seconds.
            </span>
          </div>
        )}

        {!isProjectAdmin ? (
          <div className="rounded-lg border border-border bg-muted/40 p-3.5 flex items-start gap-2.5 text-xs text-muted-foreground">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>Only project or workspace administrators can manage the public showcase.</span>
          </div>
        ) : isLoadingShowcase ? (
          <p className="text-xs text-muted-foreground">Loading showcase settings...</p>
        ) : showcaseLoadError ? (
          <p role="alert" className="text-xs text-red-500 dark:text-red-400">
            {showcaseLoadError}
          </p>
        ) : !showcaseAllowed ? (
          <div className="rounded-lg border border-border bg-muted/40 p-3.5 flex items-start gap-2.5 text-xs text-muted-foreground">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Public showcase publishing is disabled because the workspace showcase policy is{" "}
              <strong className="text-foreground">{savedPolicy}</strong>. Set the showcase policy
              above to <strong className="text-foreground">Public allowed (PUBLIC_ALLOWED)</strong>{" "}
              to publish a public project page.
            </span>
          </div>
        ) : showcase ? (
          <div className="space-y-6">
            {/* View Public Showcase Link & Publish/Unpublish Action Bar */}
            {showcase.showcaseSlug && (
              <div className="rounded-lg border border-border bg-muted/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-medium text-foreground">Showcase URL</p>
                  <p className="text-xs font-mono text-muted-foreground truncate">
                    /projects/{showcase.showcaseSlug}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {showcase.isShowcasePublic && (
                    <Link
                      href={`/projects/${encodeURIComponent(showcase.showcaseSlug)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>View public showcase</span>
                    </Link>
                  )}
                  {showcase.isShowcasePublic ? (
                    <button
                      type="button"
                      onClick={handleUnpublish}
                      disabled={isSavingShowcase}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20 transition-colors disabled:opacity-40"
                    >
                      <span>{isSavingShowcase ? "Updating..." : "Unpublish"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowPublishConfirm(true)}
                      disabled={isSavingShowcase}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40"
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Publish showcase</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Showcase Content & Visibility Toggles Form */}
            <form onSubmit={handleSaveShowcaseSettings} className="space-y-4">
              {!showcase.showcaseSlug && (
                <div className="space-y-1.5">
                  <label htmlFor="claim-showcase-slug" className="text-xs font-medium text-foreground">
                    Claim showcase slug (claimed when publishing)
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center flex-1 min-w-0 rounded-lg border border-border bg-background px-3 py-2 focus-within:ring-2 focus-within:ring-ring">
                      <span className="text-xs font-mono text-muted-foreground shrink-0">
                        /projects/
                      </span>
                      <input
                        id="claim-showcase-slug"
                        type="text"
                        value={claimSlugDraft}
                        onChange={(e) => setClaimSlugDraft(e.target.value)}
                        placeholder="apollo-core"
                        className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-mono text-foreground focus:outline-none ml-1"
                      />
                    </div>
                  </div>
                  {claimSlugDraft.trim().length > 0 && !claimSlugCheck.valid && (
                    <p role="alert" className="text-xs text-red-500 dark:text-red-400">
                      {claimSlugCheck.error}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="showcase-summary" className="text-xs font-medium text-foreground">
                    Public summary
                  </label>
                  <span className="text-xs font-mono text-muted-foreground">
                    {summaryDraft.length}/{SHOWCASE_SUMMARY_MAX_LENGTH}
                  </span>
                </div>
                <textarea
                  id="showcase-summary"
                  rows={3}
                  maxLength={SHOWCASE_SUMMARY_MAX_LENGTH}
                  value={summaryDraft}
                  onChange={(e) => setSummaryDraft(e.target.value)}
                  placeholder="Write a concise summary for visitors..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <p className="text-xs text-muted-foreground">
                  Internal project description (<span className="font-mono">Project.description</span>
                  ) is NEVER shown on the public showcase.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="showcase-demo-url" className="text-xs font-medium text-foreground">
                  Live demo URL
                </label>
                <input
                  id="showcase-demo-url"
                  type="url"
                  value={liveDemoUrlDraft}
                  onChange={(e) => setLiveDemoUrlDraft(e.target.value)}
                  placeholder="https://demo.example.com"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <p className="text-xs text-muted-foreground">
                  Optional <span className="font-mono">https://</span> URL only.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <p className="text-xs font-medium text-foreground">Visible sections (all opt-in)</p>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-background cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRepoLinkDraft}
                    onChange={(e) => setShowRepoLinkDraft(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-xs space-y-0.5">
                    <span className="font-medium text-foreground block">Show repository link</span>
                    <span className="text-muted-foreground block">
                      Links to GitHub only when the connected repository is public.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-background cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showTeamDraft}
                    onChange={(e) => setShowTeamDraft(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-xs space-y-0.5">
                    <span className="font-medium text-foreground block">Show team</span>
                    <span className="text-muted-foreground block">
                      Lists only members who have a public profile and opted this project into Public;
                      others are counted only as hidden members.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-background cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRoadmapDraft}
                    onChange={(e) => setShowRoadmapDraft(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-xs space-y-0.5">
                    <span className="font-medium text-foreground block">Show roadmap</span>
                    <span className="text-muted-foreground block">
                      Shows active and planned cycle names, dates, and issue counts (never cycle
                      descriptions).
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-background cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMilestonesDraft}
                    onChange={(e) => setShowMilestonesDraft(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-xs space-y-0.5">
                    <span className="font-medium text-foreground block">Show milestones</span>
                    <span className="text-muted-foreground block">
                      Shows completed cycle milestone titles, counts, and dates, and notifies
                      followers when cycles ship.
                    </span>
                  </span>
                </label>
              </div>

              {/* Publish Confirm Panel (first publish or republish) */}
              {(!showcase.showcaseSlug || !showcase.isShowcasePublic) && showPublishConfirm ? (
                <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 space-y-3">
                  <p className="text-xs font-semibold text-foreground">
                    Confirm publishing this showcase
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Anyone with the link will be able to view the following information:
                  </p>
                  <ul className="text-xs space-y-1 text-foreground list-disc pl-5">
                    <li>
                      <span className="text-muted-foreground">Project name:</span> {projectName}
                    </li>
                    <li>
                      <span className="text-muted-foreground">Summary:</span>{" "}
                      {normalizedSummary || "(none set)"}
                    </li>
                    <li>
                      <span className="text-muted-foreground">Tech stack:</span>{" "}
                      {chips.length > 0 ? chips.join(", ") : "(none set)"}
                    </li>
                    <li>
                      <span className="text-muted-foreground">Repository link:</span>{" "}
                      {showRepoLinkDraft ? "ON" : "OFF"}
                    </li>
                    <li>
                      <span className="text-muted-foreground">Team section:</span>{" "}
                      {showTeamDraft ? "ON" : "OFF"}
                    </li>
                    <li>
                      <span className="text-muted-foreground">Roadmap section:</span>{" "}
                      {showRoadmapDraft ? "ON" : "OFF"}
                    </li>
                    <li>
                      <span className="text-muted-foreground">Milestones section:</span>{" "}
                      {showMilestonesDraft ? "ON" : "OFF"}
                    </li>
                  </ul>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPublishConfirm(false)}
                      disabled={isSavingShowcase}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmPublish}
                      disabled={isSavingShowcase || (!showcase.showcaseSlug && !claimSlugCheck.valid)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isSavingShowcase ? "Publishing..." : "Confirm publish"}</span>
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-1">
                {!showcase.showcaseSlug ? (
                  <button
                    type="button"
                    onClick={() => setShowPublishConfirm(true)}
                    disabled={isSavingShowcase || !claimSlugCheck.valid}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Publish showcase</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSavingShowcase}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isSavingShowcase ? "Saving..." : "Save showcase settings"}</span>
                  </button>
                )}
              </div>
            </form>

            {/* Slug Rename Section (available once initial slug exists) */}
            {showcase.showcaseSlug && (
              <div className="pt-4 border-t border-border space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold text-foreground">Rename showcase slug</h4>
                    <p className="text-xs text-muted-foreground">
                      Previous slugs permanently redirect (308) while the showcase is public.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground self-start">
                    {showcase.slugChangesRemaining}/{MAX_SLUG_RENAMES_PER_WINDOW} renames left (30d)
                  </span>
                </div>

                {showcase.previousSlugs.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-muted-foreground">Previous slugs:</span>
                    {showcase.previousSlugs.map((prevSlug) => (
                      <span
                        key={prevSlug}
                        className="px-2 py-0.5 rounded text-[11px] font-mono bg-muted border border-border text-muted-foreground"
                      >
                        /projects/{prevSlug}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={renameSlugDraft}
                    onChange={(e) => {
                      setRenameSlugDraft(e.target.value);
                      setShowRenameConfirm(false);
                    }}
                    placeholder="new-project-slug"
                    disabled={isRenamingSlug || showcase.slugChangesRemaining === 0}
                    className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm font-mono rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRenameConfirm(true)}
                    disabled={
                      isRenamingSlug ||
                      showcase.slugChangesRemaining === 0 ||
                      !renameSlugCheck.valid ||
                      renameSlugCheck.normalized === showcase.showcaseSlug
                    }
                    className="px-3.5 py-2 rounded-lg text-xs font-medium border border-border bg-muted hover:bg-muted/80 text-foreground disabled:opacity-40 shrink-0"
                  >
                    Rename slug
                  </button>
                </div>

                {renameSlugDraft.trim().length > 0 && !renameSlugCheck.valid && (
                  <p role="alert" className="text-xs text-red-500 dark:text-red-400">
                    {renameSlugCheck.error}
                  </p>
                )}

                {showRenameConfirm && renameSlugCheck.valid && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2.5">
                    <p className="text-xs text-foreground">
                      Rename <span className="font-mono">/projects/{showcase.showcaseSlug}</span> to{" "}
                      <span className="font-mono font-semibold">
                        /projects/{renameSlugCheck.normalized}
                      </span>
                      ? The old slug will redirect permanently (308) and remain reserved.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRenameConfirm(false)}
                        disabled={isRenamingSlug}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-background text-foreground"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmRename}
                        disabled={isRenamingSlug}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-primary-foreground disabled:opacity-40"
                      >
                        {isRenamingSlug ? "Renaming..." : "Confirm rename"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Milestone Hide / Show List */}
            <div className="pt-4 border-t border-border space-y-3">
              <div>
                <h4 className="text-xs font-semibold text-foreground">Shipped milestones visibility</h4>
                <p className="text-xs text-muted-foreground">
                  Hide or restore individual completed-cycle milestones shown when Milestones is enabled.
                </p>
              </div>

              {milestones.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">
                  No shipped milestones recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border bg-background">
                  {milestones.map((m) => (
                    <li
                      key={m.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-medium text-foreground">{m.title}</span>
                          <span className="text-[11px] font-mono text-muted-foreground">
                            {m.shippedIssuesCount}{" "}
                            {m.shippedIssuesCount === 1 ? "issue" : "issues"} ·{" "}
                            {formatUtcDate(m.shippedAt)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleMilestone(m)}
                        disabled={togglingMilestoneId === m.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground self-start sm:self-auto shrink-0 disabled:opacity-40"
                      >
                        {m.isHidden ? (
                          <>
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{togglingMilestoneId === m.id ? "Updating..." : "Show"}</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{togglingMilestoneId === m.id ? "Updating..." : "Hide"}</span>
                          </>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
