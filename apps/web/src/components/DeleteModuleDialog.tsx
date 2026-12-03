"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { deleteModuleAction } from "../actions/moduleActions";

interface DeleteModuleDialogProps {
  isOpen: boolean;
  projectId: string;
  module: { id: string; name: string } | null;
  onClose: () => void;
  onDeleted: (deletedModuleId: string) => void;
}

function DeleteModuleDialogContent({
  projectId,
  module,
  onClose,
  onDeleted,
}: {
  projectId: string;
  module: { id: string; name: string };
  onClose: () => void;
  onDeleted: (deletedModuleId: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose]);

  const handleConfirmDelete = async () => {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      await deleteModuleAction(projectId, module.id);
      onDeleted(module.id);
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to delete module";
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
      aria-labelledby="delete-module-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-card text-card-foreground border border-border rounded-2xl shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/20">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-destructive/15 border border-destructive/30 text-destructive flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h2 id="delete-module-dialog-title" className="text-sm font-semibold text-foreground">
              Delete Module
            </h2>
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

        <div className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-xs"
            >
              {error}
            </div>
          )}

          <p className="text-xs text-foreground/90 leading-relaxed">
            Are you sure you want to delete{" "}
            <span className="font-semibold text-foreground">&ldquo;{module.name}&rdquo;</span>? This
            action cannot be undone.
          </p>

          <div className="p-3 rounded-xl bg-muted/50 border border-border text-xs text-muted-foreground leading-relaxed">
            Issues assigned to this module will <strong className="text-foreground font-medium">not</strong> be
            deleted &mdash; they will remain in the project as unassigned (no module).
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
              type="button"
              onClick={handleConfirmDelete}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Module</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DeleteModuleDialog({
  isOpen,
  projectId,
  module,
  onClose,
  onDeleted,
}: DeleteModuleDialogProps) {
  if (!isOpen || !module) return null;
  return (
    <DeleteModuleDialogContent
      key={module.id}
      projectId={projectId}
      module={module}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}
