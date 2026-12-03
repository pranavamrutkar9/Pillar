"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, Loader2, X } from "lucide-react";
import { createAdrAction } from "../actions/adrActions";
import { AdrSummary } from "./AdrShared";

interface CreateAdrDialogProps {
  isOpen: boolean;
  projectId: string;
  onClose: () => void;
  onCreated: (newAdr: AdrSummary) => void;
}

function CreateAdrDialogContent({
  projectId,
  onClose,
  onCreated,
}: Omit<CreateAdrDialogProps, "isOpen">) {
  const [title, setTitle] = useState("");
  const [context, setContext] = useState("");
  const [decision, setDecision] = useState("");
  const [alternatives, setAlternatives] = useState("");
  const [consequences, setConsequences] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose]);

  const canSubmit =
    !loading &&
    title.trim().length > 0 &&
    context.trim().length > 0 &&
    decision.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (!title.trim() || !context.trim() || !decision.trim()) {
      setError("Title, context, and decision are required.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const created = await createAdrAction(projectId, {
        title: title.trim(),
        context: context.trim(),
        decision: decision.trim(),
        alternatives: alternatives.trim() || undefined,
        consequences: consequences.trim() || undefined,
      });
      onCreated(created);
      onClose();
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "";
      const friendly =
        raw && !/internal server error|econnrefused|fetch failed/i.test(raw)
          ? raw
          : "Unable to create ADR right now. Please try again.";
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
      aria-labelledby="create-adr-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-card text-card-foreground border border-border rounded-2xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 id="create-adr-dialog-title" className="text-sm font-semibold text-foreground leading-tight">
                New Architecture Decision Record
              </h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Draft a proposed decision record capturing context, trade-offs, and outcome.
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 space-y-4">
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
              htmlFor="adr-title-input"
              className="block text-xs font-medium text-foreground/90 mb-1.5"
            >
              Title <span className="text-destructive">*</span>
            </label>
            <input
              id="adr-title-input"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={loading}
              placeholder="e.g. Adopt PostgreSQL row-level locking for sequence allocation"
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="adr-context-input"
              className="block text-xs font-medium text-foreground/90 mb-1.5"
            >
              Decision Context <span className="text-destructive">*</span>
            </label>
            <textarea
              id="adr-context-input"
              required
              rows={3}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              disabled={loading}
              placeholder="What technical forces, constraints, or problem statements motivate this decision?"
              className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="adr-decision-input"
              className="block text-xs font-medium text-foreground/90 mb-1.5"
            >
              Decision Outcome <span className="text-destructive">*</span>
            </label>
            <textarea
              id="adr-decision-input"
              required
              rows={3}
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              disabled={loading}
              placeholder="What architectural approach or standard are we choosing?"
              className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="adr-alternatives-input"
                className="block text-xs font-medium text-foreground/90 mb-1.5"
              >
                Considered Options <span className="text-muted-foreground font-normal">(Optional)</span>
              </label>
              <textarea
                id="adr-alternatives-input"
                rows={3}
                value={alternatives}
                onChange={(e) => setAlternatives(e.target.value)}
                disabled={loading}
                placeholder="Other architectures or patterns evaluated..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="adr-consequences-input"
                className="block text-xs font-medium text-foreground/90 mb-1.5"
              >
                Consequences <span className="text-muted-foreground font-normal">(Optional)</span>
              </label>
              <textarea
                id="adr-consequences-input"
                rows={3}
                value={consequences}
                onChange={(e) => setConsequences(e.target.value)}
                disabled={loading}
                placeholder="Downstream effects, risks, and operational trade-offs..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-border/60">
            <span className="text-[11px] font-mono text-muted-foreground">
              Starts in PROPOSED status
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
                <span>{loading ? "Submitting..." : "Submit ADR"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CreateAdrDialog(props: CreateAdrDialogProps) {
  if (!props.isOpen) return null;
  return (
    <CreateAdrDialogContent
      projectId={props.projectId}
      onClose={props.onClose}
      onCreated={props.onCreated}
    />
  );
}
