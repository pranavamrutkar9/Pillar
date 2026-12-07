"use client";

import React, { useEffect, useState } from "react";
import { Layers, Loader2, X } from "lucide-react";
import { createModuleAction, updateModuleAction } from "../actions/moduleActions";

export interface ModuleRecord {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  ownerId?: string | null;
  owner?: {
    id: string;
    name?: string | null;
    username?: string | null;
    email?: string | null;
  } | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

interface ModuleFormDialogProps {
  isOpen: boolean;
  mode: "create" | "edit";
  projectId: string;
  initialModule?: ModuleRecord | null;
  onClose: () => void;
  onSuccess: (savedModule: ModuleRecord) => void;
}

function ModuleFormDialogContent({
  mode,
  projectId,
  initialModule,
  onClose,
  onSuccess,
}: Omit<ModuleFormDialogProps, "isOpen">) {
  const isEdit = mode === "edit";
  const [name, setName] = useState(isEdit && initialModule ? initialModule.name : "");
  const [description, setDescription] = useState(
    isEdit && initialModule ? initialModule.description || "" : ""
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose]);

  const trimmedName = name.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (!trimmedName) {
      setError("Module name is required.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const trimmedDescription = description.trim();
      const saved =
        isEdit && initialModule
          ? await updateModuleAction(projectId, initialModule.id, {
              name: trimmedName,
              description: trimmedDescription ? trimmedDescription : null,
            })
          : await createModuleAction(projectId, {
              name: trimmedName,
              description: trimmedDescription || undefined,
            });

      onSuccess(saved);
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : `Failed to ${isEdit ? "update" : "create"} module`;
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="module-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-card text-card-foreground border border-border rounded-2xl shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/20">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 id="module-dialog-title" className="text-sm font-semibold text-foreground leading-tight">
                {isEdit ? "Edit Module" : "Create Module"}
              </h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {isEdit
                  ? "Update this module's name or architectural scope."
                  : "Group related issues into a focused feature or architectural area."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-xs"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="module-name-input"
              className="block text-xs font-medium text-foreground/90 mb-1.5"
            >
              Module Name <span className="text-destructive">*</span>
            </label>
            <input
              id="module-name-input"
              type="text"
              required
              autoFocus
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={loading}
              placeholder="e.g. Authentication & RBAC"
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="module-description-input"
              className="block text-xs font-medium text-foreground/90 mb-1.5"
            >
              Description <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <textarea
              id="module-description-input"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={loading}
              placeholder="Scope, boundaries, or architectural notes..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors resize-none disabled:opacity-60"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !trimmedName}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {loading
                  ? isEdit
                    ? "Saving..."
                    : "Creating..."
                  : isEdit
                  ? "Save Changes"
                  : "Create Module"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ModuleFormDialog(props: ModuleFormDialogProps) {
  if (!props.isOpen) return null;
  const dialogKey = `${props.mode}-${props.initialModule?.id ?? "new"}`;
  return (
    <ModuleFormDialogContent
      key={dialogKey}
      mode={props.mode}
      projectId={props.projectId}
      initialModule={props.initialModule}
      onClose={props.onClose}
      onSuccess={props.onSuccess}
    />
  );
}
