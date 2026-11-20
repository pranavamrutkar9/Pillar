"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { createWorkspaceAction } from "@/actions/workspaceActions";
import { Loader2, X, Plus, Sparkles } from "lucide-react";

interface CreateWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function generateSlugPreview(name: string): string {
  if (!name.trim()) return "workspace-slug";
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "workspace-slug";
}

export function CreateWorkspaceModal({ isOpen, onClose }: CreateWorkspaceModalProps) {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const slugPreview = useMemo(() => generateSlugPreview(name), [name]);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setError("");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !loading) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    setError("");

    try {
      const created = await createWorkspaceAction(name.trim());
      setName("");
      onClose();
      router.refresh();
      if (created?.id) {
        router.push(`/workspaces/${created.id}`);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to create workspace");
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
        onClick={() => !loading && onClose()}
      />

      {/* Dialog box */}
      <div className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl z-10 animate-in fade-in zoom-in-95 duration-150 text-foreground">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-primary" />
              <h2 className="text-base font-bold tracking-tight text-foreground">
                Create a new workspace
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Create an organization to manage projects, cycles, and architecture records in one place.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="text-muted-foreground hover:text-foreground transition-colors p-1 rounded-md cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 mb-4 rounded-lg bg-destructive/10 border border-destructive/40 text-destructive text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="modal-workspace-name"
              className="text-xs font-semibold text-foreground flex items-center justify-between"
            >
              <span>Workspace name</span>
              <span className="text-[11px] font-mono text-muted-foreground">Required</span>
            </label>
            <input
              ref={inputRef}
              id="modal-workspace-name"
              type="text"
              placeholder="e.g. Acme Engineering"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={loading}
              required
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-input text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary transition-all"
            />
            {/* Live Slug Preview */}
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-muted-foreground mt-0.5 px-0.5">
              <span>URL:</span>
              <span className="text-primary font-medium">/{slugPreview}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-border text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>Create workspace</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
