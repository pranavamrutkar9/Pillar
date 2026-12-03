"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Layers,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  createStatusAction,
  deleteStatusAction,
  reorderStatusesAction,
  updateStatusAction,
} from "../../actions/settingsActions";
import { COLOR_PRESETS, SettingsStatusRecord } from "./SettingsShared";

interface WorkflowStatusesTabProps {
  projectId: string;
  statuses: SettingsStatusRecord[];
  canManage: boolean;
  onStatusesChange: (next: SettingsStatusRecord[]) => void;
  onNotify: (feedback: { type: "error" | "success"; message: string } | null) => void;
}

export default function WorkflowStatusesTab({
  projectId,
  statuses,
  canManage,
  onStatusesChange,
  onNotify,
}: WorkflowStatusesTabProps) {
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [colorPickerId, setColorPickerId] = useState<string | null>(null);
  const [customColorDraft, setCustomColorDraft] = useState<string>("#64748b");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState(false);
  const colorPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!colorPickerId) return;
    const onPointerDown = (event: MouseEvent) => {
      if (colorPopoverRef.current && !colorPopoverRef.current.contains(event.target as Node)) {
        setColorPickerId(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setColorPickerId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [colorPickerId]);

  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string>(COLOR_PRESETS[0]);
  const [newIsDone, setNewIsDone] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const getErrorMessage = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  const commitName = async (status: SettingsStatusRecord) => {
    const draft = draftNames[status.id];
    if (draft === undefined) return;
    const trimmed = draft.trim();
    if (!trimmed || trimmed === status.name) {
      setDraftNames((prev) => {
        const next = { ...prev };
        delete next[status.id];
        return next;
      });
      return;
    }

    setBusyId(status.id);
    onNotify(null);
    try {
      const updated = (await updateStatusAction(projectId, status.id, {
        name: trimmed,
      })) as SettingsStatusRecord;
      onStatusesChange(statuses.map((s) => (s.id === status.id ? updated : s)));
      setDraftNames((prev) => {
        const next = { ...prev };
        delete next[status.id];
        return next;
      });
      onNotify({ type: "success", message: `Renamed stage to "${updated.name}".` });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to rename status") });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateFlags = async (
    status: SettingsStatusRecord,
    updates: Partial<Pick<SettingsStatusRecord, "color" | "isDefault" | "isDone">>
  ) => {
    setBusyId(status.id);
    onNotify(null);
    try {
      const updated = (await updateStatusAction(
        projectId,
        status.id,
        updates
      )) as SettingsStatusRecord;
      onStatusesChange(statuses.map((s) => (s.id === status.id ? updated : s)));
      setColorPickerId(null);
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to update status") });
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= statuses.length || isReordering) return;

    const previous = statuses;
    const nextList = [...statuses];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIndex, 0, moved);

    const normalized = nextList.map((item, idx) => ({
      ...item,
      position: idx + 1,
    }));

    onStatusesChange(normalized);
    setIsReordering(true);
    onNotify(null);

    try {
      await reorderStatusesAction(
        projectId,
        normalized.map((item) => ({ id: item.id, position: item.position }))
      );
      onNotify({ type: "success", message: "Updated workflow stage order." });
    } catch (err) {
      onStatusesChange(previous);
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to reorder statuses") });
    } finally {
      setIsReordering(false);
    }
  };

  const handleDelete = async (status: SettingsStatusRecord) => {
    setBusyId(status.id);
    onNotify(null);
    try {
      await deleteStatusAction(projectId, status.id);
      onStatusesChange(statuses.filter((s) => s.id !== status.id));
      setConfirmDeleteId(null);
      onNotify({ type: "success", message: `Deleted "${status.name}".` });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to delete status") });
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || !canManage) return;

    setIsCreating(true);
    onNotify(null);
    try {
      const created = (await createStatusAction(projectId, {
        name: trimmed,
        color: newColor,
        isDone: newIsDone,
      })) as SettingsStatusRecord;
      onStatusesChange([...statuses, created]);
      setNewName("");
      setNewIsDone(false);
      onNotify({ type: "success", message: `Added status "${created.name}".` });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to create status") });
    } finally {
      setIsCreating(false);
    }
  };

  const doneCount = statuses.filter((s) => s.isDone).length;

  return (
    <div className="space-y-4">
      {/* Section Overview + Add Form */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              <span>Pipeline Stages</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Define workflow columns, ordering, default entry stage, and completion states for issues.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground shrink-0">
            <span className="px-2 py-0.5 rounded-md bg-muted border border-border">
              {statuses.length} {statuses.length === 1 ? "stage" : "stages"}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-muted border border-border">
              {doneCount} done
            </span>
          </div>
        </div>

        {canManage ? (
          <form
            onSubmit={handleCreate}
            className="pt-2 border-t border-border/60 flex flex-col sm:flex-row sm:items-center gap-2"
          >
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <label
                className="relative flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-background cursor-pointer shrink-0 hover:border-primary/40 transition-colors"
                title="Choose status color"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-black/15 dark:border-white/15"
                  style={{ backgroundColor: newColor }}
                />
                <input
                  type="color"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  disabled={isCreating}
                  className="sr-only"
                  aria-label="New status color"
                />
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New stage name (e.g. In QA)..."
                disabled={isCreating}
                className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
              />
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-muted/40 text-xs text-muted-foreground hover:text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newIsDone}
                  onChange={(e) => setNewIsDone(e.target.checked)}
                  disabled={isCreating}
                  className="rounded border-border accent-primary"
                />
                <span>Done stage</span>
              </label>

              <button
                type="submit"
                disabled={isCreating || !newName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-50 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isCreating ? "Adding..." : "Add Status"}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="pt-2 border-t border-border/60 flex items-center gap-2 text-xs text-muted-foreground">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Only Project or Workspace Admins can add, edit, reorder, or delete workflow statuses.</span>
          </div>
        )}
      </div>

      {/* Status Rows */}
      <div className="rounded-xl border border-border bg-card overflow-visible">
        {statuses.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-xs font-medium text-foreground">No workflow statuses configured</p>
            <p className="text-xs text-muted-foreground">
              Add a status stage above to organize how issues progress in this project.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {statuses.map((status, index) => {
              const draftValue = draftNames[status.id];
              const displayedName = draftValue !== undefined ? draftValue : status.name;
              const isDirty = draftValue !== undefined && draftValue.trim() !== status.name;
              const isBusy = busyId === status.id;
              const isColorOpen = colorPickerId === status.id;
              const isConfirmingDelete = confirmDeleteId === status.id;
              const swatchColor = status.color || "#71717a";

              return (
                <div
                  key={status.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-muted/25 transition-colors"
                >
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    {/* Reorder arrows */}
                    {canManage && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMove(index, -1)}
                          disabled={index === 0 || isReordering || isBusy}
                          title="Move up"
                          aria-label={`Move ${status.name} up`}
                          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(index, 1)}
                          disabled={index === statuses.length - 1 || isReordering || isBusy}
                          title="Move down"
                          aria-label={`Move ${status.name} down`}
                          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Color Swatch + Picker */}
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        disabled={!canManage || isBusy}
                        onClick={() => {
                          if (isColorOpen) {
                            setColorPickerId(null);
                          } else {
                            setCustomColorDraft(swatchColor);
                            setColorPickerId(status.id);
                          }
                        }}
                        title={canManage ? "Change stage color" : swatchColor}
                        aria-label={`Color for ${status.name}`}
                        className="w-6 h-6 rounded-md border border-border bg-background flex items-center justify-center hover:border-primary/40 disabled:cursor-default transition-colors"
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/15 dark:border-white/15"
                          style={{ backgroundColor: swatchColor }}
                        />
                      </button>

                      {isColorOpen && canManage && (
                        <div
                          ref={colorPopoverRef}
                          className="absolute left-0 top-8 z-20 w-48 rounded-lg border border-border bg-popover p-2.5 shadow-md space-y-2"
                        >
                          <div className="grid grid-cols-4 gap-1.5">
                            {COLOR_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => handleUpdateFlags(status, { color: preset })}
                                className="h-6 rounded border border-border/80 flex items-center justify-center hover:scale-105 transition-transform"
                                style={{ backgroundColor: preset }}
                                title={preset}
                              >
                                {swatchColor.toLowerCase() === preset.toLowerCase() && (
                                  <Check className="w-3 h-3 text-white drop-shadow" />
                                )}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5 pt-1.5 border-t border-border/60">
                            <input
                              type="color"
                              value={customColorDraft}
                              onChange={(e) => setCustomColorDraft(e.target.value)}
                              className="w-7 h-6 rounded border border-border bg-transparent cursor-pointer shrink-0"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateFlags(status, { color: customColorDraft })
                              }
                              className="flex-1 px-2 py-1 rounded bg-primary text-primary-foreground text-[11px] font-medium hover:opacity-90"
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => setColorPickerId(null)}
                              className="p-1 rounded text-muted-foreground hover:text-foreground"
                              aria-label="Close color picker"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Editable Name */}
                    {canManage ? (
                      <div className="flex items-center gap-1.5 flex-1 min-w-0 max-w-xs">
                        <input
                          type="text"
                          value={displayedName}
                          disabled={isBusy}
                          onChange={(e) =>
                            setDraftNames((prev) => ({ ...prev, [status.id]: e.target.value }))
                          }
                          onBlur={() => commitName(status)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitName(status);
                            } else if (e.key === "Escape") {
                              setDraftNames((prev) => {
                                const next = { ...prev };
                                delete next[status.id];
                                return next;
                              });
                              e.currentTarget.blur();
                            }
                          }}
                          aria-label={`Stage name for ${status.name}`}
                          className="w-full min-w-0 px-2 py-1 rounded-md text-xs font-medium text-foreground bg-transparent border border-transparent hover:border-border focus:border-ring focus:bg-background focus:outline-none transition-colors"
                        />
                        {isDirty && (
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              void commitName(status);
                            }}
                            disabled={isBusy}
                            className="p-1 rounded bg-primary/15 text-primary hover:bg-primary/25 transition-colors shrink-0"
                            title="Save name"
                            aria-label="Save status name"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs font-medium text-foreground truncate">
                        {status.name}
                      </span>
                    )}
                  </div>

                  {/* Flags + Delete Controls */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!canManage || isBusy}
                        onClick={() =>
                          handleUpdateFlags(status, { isDefault: !status.isDefault })
                        }
                        title="Toggle default initial stage for new issues"
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                          status.isDefault
                            ? "bg-muted text-foreground border-border"
                            : "bg-transparent text-muted-foreground border-border/60 hover:text-foreground hover:border-border"
                        } disabled:cursor-default`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Default</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canManage || isBusy}
                        onClick={() => handleUpdateFlags(status, { isDone: !status.isDone })}
                        title="Toggle completion stage for velocity and cycle metrics"
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                          status.isDone
                            ? "bg-primary/10 text-primary border-primary/25"
                            : "bg-transparent text-muted-foreground border-border/60 hover:text-foreground hover:border-border"
                        } disabled:cursor-default`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Done</span>
                      </button>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1 pl-1 border-l border-border/60">
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDelete(status)}
                              disabled={isBusy}
                              className="px-2 py-1 rounded-md bg-destructive text-destructive-foreground text-[11px] font-medium hover:opacity-90 disabled:opacity-50"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={isBusy}
                              className="px-2 py-1 rounded-md border border-border text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(status.id)}
                            disabled={isBusy}
                            aria-label={`Delete ${status.name}`}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
