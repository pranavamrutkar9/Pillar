"use client";

import React, { useState } from "react";
import { Check, Lock, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import {
  createLabelAction,
  deleteLabelAction,
  updateLabelAction,
} from "../../actions/settingsActions";
import { COLOR_PRESETS, SettingsLabelRecord } from "./SettingsShared";

interface IssueLabelsTabProps {
  projectId: string;
  labels: SettingsLabelRecord[];
  canManage: boolean;
  onLabelsChange: (next: SettingsLabelRecord[]) => void;
  onNotify: (feedback: { type: "error" | "success"; message: string } | null) => void;
}

export default function IssueLabelsTab({
  projectId,
  labels,
  canManage,
  onLabelsChange,
  onNotify,
}: IssueLabelsTabProps) {
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string>(COLOR_PRESETS[1]);
  const [isCreating, setIsCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("#64748b");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const getErrorMessage = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || !canManage) return;

    setIsCreating(true);
    onNotify(null);
    try {
      const created = (await createLabelAction(projectId, {
        name: trimmed,
        color: newColor,
      })) as SettingsLabelRecord;
      onLabelsChange([...labels, created]);
      setNewName("");
      onNotify({ type: "success", message: `Created label "${created.name}".` });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to create label") });
    } finally {
      setIsCreating(false);
    }
  };

  const startEdit = (label: SettingsLabelRecord) => {
    setConfirmDeleteId(null);
    setEditingId(label.id);
    setEditName(label.name);
    setEditColor(label.color || COLOR_PRESETS[0]);
  };

  const handleSaveEdit = async (label: SettingsLabelRecord) => {
    const trimmed = editName.trim();
    if (!trimmed) return;

    setBusyId(label.id);
    onNotify(null);
    try {
      const updated = (await updateLabelAction(projectId, label.id, {
        name: trimmed,
        color: editColor,
      })) as SettingsLabelRecord;
      onLabelsChange(labels.map((item) => (item.id === label.id ? updated : item)));
      setEditingId(null);
      onNotify({ type: "success", message: `Updated label "${updated.name}".` });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to update label") });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (label: SettingsLabelRecord) => {
    setBusyId(label.id);
    onNotify(null);
    try {
      await deleteLabelAction(projectId, label.id);
      onLabelsChange(labels.filter((item) => item.id !== label.id));
      setConfirmDeleteId(null);
      onNotify({ type: "success", message: `Deleted label "${label.name}".` });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to delete label") });
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Add Label Bar */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Tag className="w-4 h-4 text-primary" />
              <span>Issue Labels</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Categorize issues by domain, subsystem, or triage type.
            </p>
          </div>
          <span className="text-[11px] font-mono text-muted-foreground px-2 py-0.5 rounded-md bg-muted border border-border self-start sm:self-auto">
            {labels.length} {labels.length === 1 ? "label" : "labels"}
          </span>
        </div>

        {canManage ? (
          <form
            onSubmit={handleCreate}
            className="pt-2 border-t border-border/60 flex flex-col gap-2.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New label name (e.g. backend, security)..."
                disabled={isCreating}
                className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
              />
              <div className="flex items-center justify-between sm:justify-end gap-2">
                <div className="flex items-center gap-1">
                  {COLOR_PRESETS.slice(0, 6).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewColor(preset)}
                      title={preset}
                      className={`w-5 h-5 rounded-full border transition-transform ${
                        newColor.toLowerCase() === preset.toLowerCase()
                          ? "scale-110 ring-2 ring-ring border-background"
                          : "border-black/15 dark:border-white/15 hover:scale-105"
                      }`}
                      style={{ backgroundColor: preset }}
                    />
                  ))}
                  <label
                    className="ml-1 relative flex items-center justify-center w-6 h-6 rounded-md border border-border bg-background cursor-pointer"
                    title="Custom hex color"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 dark:border-white/15"
                      style={{ backgroundColor: newColor }}
                    />
                    <input
                      type="color"
                      value={newColor}
                      onChange={(e) => setNewColor(e.target.value)}
                      disabled={isCreating}
                      className="sr-only"
                      aria-label="Custom label color"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isCreating || !newName.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-50 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isCreating ? "Adding..." : "Add Label"}</span>
                </button>
              </div>
            </div>

            {newName.trim() && (
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>Preview:</span>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-border bg-muted/40 text-xs font-medium text-foreground">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: newColor }}
                  />
                  <span>{newName.trim()}</span>
                </span>
              </div>
            )}
          </form>
        ) : (
          <div className="pt-2 border-t border-border/60 flex items-center gap-2 text-xs text-muted-foreground">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Only Project or Workspace Admins can create, edit, or delete labels.</span>
          </div>
        )}
      </div>

      {/* Labels List */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {labels.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-xs font-medium text-foreground">No labels created yet</p>
            <p className="text-xs text-muted-foreground">
              Add labels above to tag and filter issues across the project.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {labels.map((label) => {
              const color = label.color || "#71717a";
              const isEditing = editingId === label.id;
              const isConfirmingDelete = confirmDeleteId === label.id;
              const isBusy = busyId === label.id;

              if (isEditing && canManage) {
                return (
                  <div
                    key={label.id}
                    className="px-3.5 py-2.5 bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <label className="relative flex items-center justify-center w-7 h-7 rounded-md border border-border bg-background cursor-pointer shrink-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/15 dark:border-white/15"
                          style={{ backgroundColor: editColor }}
                        />
                        <input
                          type="color"
                          value={editColor}
                          onChange={(e) => setEditColor(e.target.value)}
                          disabled={isBusy}
                          className="sr-only"
                          aria-label={`Color for ${label.name}`}
                        />
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSaveEdit(label);
                          } else if (e.key === "Escape") {
                            setEditingId(null);
                          }
                        }}
                        disabled={isBusy}
                        autoFocus
                        className="flex-1 min-w-0 max-w-xs px-2.5 py-1 text-xs rounded-md border border-ring bg-background text-foreground focus:outline-none"
                      />
                      <div className="hidden md:flex items-center gap-1">
                        {COLOR_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setEditColor(preset)}
                            className={`w-4 h-4 rounded-full border ${
                              editColor.toLowerCase() === preset.toLowerCase()
                                ? "ring-2 ring-ring border-background"
                                : "border-black/15 dark:border-white/15"
                            }`}
                            style={{ backgroundColor: preset }}
                            title={preset}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(label)}
                        disabled={isBusy || !editName.trim()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary text-primary-foreground text-[11px] font-medium hover:opacity-90 disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={label.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-muted/25 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-muted/40 text-xs font-medium text-foreground max-w-full">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="truncate">{label.name}</span>
                    </span>
                    <span className="hidden sm:inline text-[11px] font-mono text-muted-foreground">
                      {color.toLowerCase()}
                    </span>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDelete(label)}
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
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(label)}
                            disabled={isBusy}
                            aria-label={`Edit ${label.name}`}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(label.id);
                            }}
                            disabled={isBusy}
                            aria-label={`Delete ${label.name}`}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
