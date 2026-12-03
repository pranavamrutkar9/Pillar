"use client";

import React, { useEffect, useState } from "react";
import { FileText, Loader2, X } from "lucide-react";
import { createRfcAction } from "../actions/rfcActions";
import { RfcSummary } from "./RfcShared";

interface CreateRfcDialogProps {
  isOpen: boolean;
  projectId: string;
  onClose: () => void;
  onCreated: (newRfc: RfcSummary) => void;
}

function CreateRfcDialogContent({
  projectId,
  onClose,
  onCreated,
}: Omit<CreateRfcDialogProps, "isOpen">) {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose]);

  const canSubmit = !loading && title.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (!title.trim()) {
      setError("RFC title is required.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const created = await createRfcAction(projectId, {
        title: title.trim(),
        summary: summary.trim() || undefined,
      });
      onCreated(created);
      onClose();
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "";
      const friendly =
        raw && !/internal server error|econnrefused|fetch failed/i.test(raw)
          ? raw
          : "Unable to create RFC right now. Please try again.";
      setError(friendly);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-rfc-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col bg-card text-card-foreground border border-border rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 id="create-rfc-dialog-title" className="text-sm font-semibold text-foreground leading-tight">
                Draft Request for Comments
              </h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Start a technical proposal to align on design before implementation.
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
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
              htmlFor="rfc-title-input"
              className="block text-xs font-medium text-foreground/90 mb-1.5"
            >
              RFC Title <span className="text-destructive">*</span>
            </label>
            <input
              id="rfc-title-input"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={loading}
              placeholder="e.g. Multi-Workspace Support"
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="rfc-summary-input"
              className="block text-xs font-medium text-foreground/90 mb-1.5"
            >
              Executive Summary <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <textarea
              id="rfc-summary-input"
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              disabled={loading}
              placeholder="High-level overview of the proposal, system impact, and expected outcomes..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors resize-none disabled:opacity-60"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-border/60">
            <span className="text-[11px] text-muted-foreground">
              Starts in Draft status
            </span>
            <div className="flex items-center gap-2">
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
                disabled={!canSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{loading ? "Creating..." : "Create Draft RFC"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CreateRfcDialog(props: CreateRfcDialogProps) {
  if (!props.isOpen) return null;
  return (
    <CreateRfcDialogContent
      projectId={props.projectId}
      onClose={props.onClose}
      onCreated={props.onCreated}
    />
  );
}
