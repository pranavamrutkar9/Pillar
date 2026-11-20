"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createProjectAction } from "@/actions/projectActions";
import { Loader2, X, Plus, Sparkles, Calendar, Layers } from "lucide-react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";

interface CreateProjectModalProps {
  workspaceId: string;
  isOpen: boolean;
  onClose: () => void;
}

export function CreateProjectModal({
  workspaceId,
  isOpen,
  onClose,
}: CreateProjectModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isHackathonMode, setIsHackathonMode] = useState(false);
  const [deadline, setDeadline] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (isOpen) {
      setName("");
      setDescription("");
      setIsHackathonMode(false);
      setDeadline("");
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
      const created = await createProjectAction(
        workspaceId,
        name.trim(),
        undefined as any,
        description.trim() || undefined,
        isHackathonMode,
        deadline || undefined
      );
      setName("");
      setDescription("");
      setIsHackathonMode(false);
      setDeadline("");
      onClose();
      router.refresh();
      if (created?.id) {
        router.push(`/projects/${created.id}/issues`);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to create project");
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
      <div className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl z-10 animate-in fade-in zoom-in-95 duration-150 text-foreground">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-primary" />
              <h2 className="text-base font-bold tracking-tight text-foreground">
                Create New Project
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Initialize a tracking repository and issue board for your team.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg border border-destructive/50 bg-destructive/10 text-destructive text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              Project Name <span className="text-destructive">*</span>
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Core Engine, Stripe Billing..."
              disabled={loading}
              className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/40 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              Description <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of project scope, objectives, or milestones..."
              disabled={loading}
              className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/40 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors resize-none"
            />
          </div>

          <div className="p-3 rounded-xl border border-border bg-muted/30 flex items-start gap-3">
            <input
              type="checkbox"
              id="hackathonMode"
              checked={isHackathonMode}
              onChange={(e) => setIsHackathonMode(e.target.checked)}
              disabled={loading}
              className="mt-0.5 w-4 h-4 rounded border-border text-primary focus:ring-primary cursor-pointer accent-primary"
            />
            <div className="flex flex-col">
              <label
                htmlFor="hackathonMode"
                className="text-xs font-semibold text-foreground cursor-pointer flex items-center gap-1.5"
              >
                <span>Enable Hackathon / Crunch Mode Countdown</span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400">
                  Sprint
                </span>
              </label>
              <span className="text-[11px] text-muted-foreground mt-0.5">
                Displays real-time countdown timer banners and deadline alerts across project boards.
              </span>
            </div>
          </div>

          {isHackathonMode && (
            <div className="space-y-1.5 animate-in fade-in duration-100">
              <label className="block text-xs font-semibold text-foreground">
                Target Deadline <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <DatePicker
                  selected={deadline ? new Date(deadline) : null}
                  onChange={(date: Date | null) => setDeadline(date ? date.toISOString() : "")}
                  showTimeSelect
                  timeFormat="HH:mm"
                  timeIntervals={15}
                  timeCaption="Time"
                  dateFormat="MMMM d, yyyy h:mm aa"
                  disabled={loading}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/40 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
                  placeholderText="Select deadline date & time"
                  required={isHackathonMode}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border mt-5">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-3.5 py-2 rounded-lg border border-border bg-card text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] text-xs font-semibold disabled:opacity-50 transition-all shadow-xs cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>Create Project</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
