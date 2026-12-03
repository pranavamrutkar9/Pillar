"use client";

import { useState } from "react";
import { createIssueAction } from "../actions/issueActions";
import TiptapEditor from "./TiptapEditor";
import { Loader2, Plus, X } from "lucide-react";

interface IssueFormProps {
  projectId: string;
  statuses: any[];
  members?: any[];
  labels?: any[];
  cycles?: any[];
  modules?: any[];
  defaultCycleId?: string;
  defaultModuleId?: string;
  onClose?: () => void;
  onSuccess?: (createdIssue?: any) => void;
}

export default function IssueForm({ 
  projectId, 
  statuses, 
  members = [], 
  labels = [], 
  cycles = [], 
  modules = [],
  defaultCycleId = "",
  defaultModuleId = "",
  onClose,
  onSuccess
}: IssueFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState<any>(null);
  const [statusId, setStatusId] = useState(statuses[0]?.id || "");
  const [priority, setPriority] = useState("NONE");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estimate, setEstimate] = useState<number | "">("");
  const [cycleId, setCycleId] = useState(defaultCycleId);
  const [moduleId, setModuleId] = useState(defaultModuleId);
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess(false);

    try {
      const createdIssue = await createIssueAction(projectId, {
        title,
        description,
        statusId,
        priority,
        assigneeId: assigneeId || undefined,
        dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
        estimate: estimate === "" ? undefined : estimate,
        cycleId: cycleId || undefined,
        moduleId: moduleId || undefined,
        labelIds,
      });
      setTitle("");
      setDescription(null);
      setStatusId(statuses[0]?.id || "");
      setPriority("NONE");
      setAssigneeId("");
      setDueDate("");
      setEstimate("");
      setCycleId(defaultCycleId);
      setModuleId(defaultModuleId);
      setLabelIds([]);
      
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2000);
      if (onSuccess) onSuccess(createdIssue);
      if (onClose) setTimeout(onClose, 600);
    } catch (err: any) {
      setError(err.message || "Failed to create issue");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl bg-card text-card-foreground p-6 rounded-2xl shadow-xl border border-border">
      <div className="flex items-center justify-between pb-3 border-b border-border">
        <div>
          <h3 className="text-base font-semibold text-foreground">Create New Issue</h3>
          <p className="text-xs text-muted-foreground">Capture a new task, bug, or feature request.</p>
        </div>
        {onClose && (
          <button 
            type="button" 
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      
      {error && (
        <div className="text-destructive text-xs bg-destructive/10 p-2.5 rounded-lg border border-destructive/30">
          {error}
        </div>
      )}
      {success && (
        <div className="text-emerald-500 text-xs bg-emerald-500/10 p-2.5 rounded-lg border border-emerald-500/25">
          Issue created successfully!
        </div>
      )}
      
      <div>
        <label className="block text-xs font-medium text-foreground/90 mb-1">Issue Title</label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Implement WebSocket heartbeat reconnection"
          className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
          required
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-foreground/90 mb-1">Description</label>
        <TiptapEditor value={description} onChange={setDescription} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-xs font-medium text-foreground/90 mb-1">Status</label>
          <select
            value={statusId}
            onChange={(e) => setStatusId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
            required
          >
            {statuses.map(s => (
              <option key={s.id} value={s.id} className="bg-popover text-popover-foreground">{s.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-foreground/90 mb-1">Priority</label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
          >
            <option value="NONE" className="bg-popover text-popover-foreground">None</option>
            <option value="LOW" className="bg-popover text-popover-foreground">Low</option>
            <option value="MEDIUM" className="bg-popover text-popover-foreground">Medium</option>
            <option value="HIGH" className="bg-popover text-popover-foreground">High</option>
            <option value="URGENT" className="bg-popover text-popover-foreground">Urgent</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-xs font-medium text-foreground/90 mb-1">Assignee</label>
          <select
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
          >
            <option value="" className="bg-popover text-popover-foreground">Unassigned</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId} className="bg-popover text-popover-foreground">{m.user?.username || m.user?.email}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-foreground/90 mb-1">Due Date</label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div>
          <label className="block text-xs font-medium text-foreground/90 mb-1">Estimate (Points)</label>
          <input
            type="number"
            min="0"
            value={estimate}
            onChange={(e) => setEstimate(e.target.value === "" ? "" : parseInt(e.target.value, 10))}
            className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
            placeholder="e.g. 3"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-foreground/90 mb-1">Cycle</label>
          <select
            value={cycleId}
            onChange={(e) => setCycleId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
          >
            <option value="" className="bg-popover text-popover-foreground">No Cycle</option>
            {cycles.map((c) => (
              <option key={c.id} value={c.id} className="bg-popover text-popover-foreground">{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-foreground/90 mb-1">Module</label>
          <select
            value={moduleId}
            onChange={(e) => setModuleId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
          >
            <option value="" className="bg-popover text-popover-foreground">No Module</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id} className="bg-popover text-popover-foreground">{m.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-foreground/90 mb-1.5">Labels</label>
        <div className="flex flex-wrap gap-1.5">
          {labels.map(label => {
            const isSelected = labelIds.includes(label.id);
            return (
              <button
                key={label.id}
                type="button"
                onClick={() => {
                  if (isSelected) {
                    setLabelIds(labelIds.filter(id => id !== label.id));
                  } else {
                    setLabelIds([...labelIds, label.id]);
                  }
                }}
                className={`px-2.5 py-0.5 text-xs rounded-md border transition-colors cursor-pointer ${
                  isSelected 
                    ? 'bg-primary text-primary-foreground border-primary font-medium' 
                    : 'bg-muted/50 border-border text-muted-foreground hover:text-foreground hover:border-primary/40'
                }`}
              >
                {label.name}
              </button>
            );
          })}
          {labels.length === 0 && <span className="text-xs text-muted-foreground">No labels configured</span>}
        </div>
      </div>

      <div className="pt-2 flex items-center justify-end gap-2 border-t border-border/60">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !title.trim()}
          className="flex items-center gap-1.5 py-2 px-4 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs disabled:opacity-50 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Creating...</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
              <span>Create Issue</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
