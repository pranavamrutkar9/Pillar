"use client";

import { useState, useMemo } from "react";
import {
  Layers,
  CheckSquare,
  GitBranch,
  Flame,
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  Sparkles,
  Loader2,
  Clock,
  AlertTriangle,
} from "lucide-react";

export type PriorityType = "NONE" | "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface ModuleItem {
  tempId: string;
  name: string;
  description?: string;
}

export interface LabelItem {
  tempId: string;
  name: string;
  color: string;
}

export interface IssueItem {
  tempId: string;
  moduleTempId: string;
  title: string;
  description: string;
  priority: PriorityType;
  estimate?: number;
  labelTempIds: string[];
  blockedByTempIds: string[];
}

export interface ProjectBreakdownData {
  projectName: string;
  projectSlug: string;
  description: string;
  isHackathonMode: boolean;
  deadline?: string | null;
  modules: ModuleItem[];
  labels: LabelItem[];
  issues: IssueItem[];
  repairedChanges?: string[];
}

interface BreakdownEditorStudioProps {
  initialData: ProjectBreakdownData;
  onCommit: (data: ProjectBreakdownData) => void;
  onBack: () => void;
  isCommitting: boolean;
}

const PRIORITY_CONFIG: Record<PriorityType, { label: string; color: string; bg: string }> = {
  NONE: { label: "None", color: "text-muted-foreground", bg: "bg-muted" },
  LOW: { label: "Low", color: "text-blue-500", bg: "bg-blue-500/10 border border-blue-500/20" },
  MEDIUM: { label: "Medium", color: "text-amber-500", bg: "bg-amber-500/10 border border-amber-500/20" },
  HIGH: { label: "High", color: "text-orange-500", bg: "bg-orange-500/10 border border-orange-500/20" },
  URGENT: { label: "Urgent", color: "text-rose-500", bg: "bg-rose-500/10 border border-rose-500/20" },
};

const ESTIMATE_OPTIONS = [1, 2, 3, 5, 8, 13];

export default function BreakdownEditorStudio({
  initialData,
  onCommit,
  onBack,
  isCommitting,
}: BreakdownEditorStudioProps) {
  const [data, setData] = useState<ProjectBreakdownData>(initialData);
  const [collapsedModules, setCollapsedModules] = useState<Record<string, boolean>>({});

  // Cycle detection warning in preview
  const cycleWarning = useMemo(() => {
    const inDegree = new Map<string, number>();
    const adj = new Map<string, string[]>();

    for (const issue of data.issues) {
      inDegree.set(issue.tempId, 0);
      adj.set(issue.tempId, []);
    }

    for (const issue of data.issues) {
      for (const blockerId of issue.blockedByTempIds) {
        if (!adj.has(blockerId)) adj.set(blockerId, []);
        adj.get(blockerId)!.push(issue.tempId);
        inDegree.set(issue.tempId, (inDegree.get(issue.tempId) || 0) + 1);
      }
    }

    const queue: string[] = [];
    for (const [id, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(id);
    }

    let visitedCount = 0;
    while (queue.length > 0) {
      const curr = queue.shift()!;
      visitedCount++;
      for (const neighbor of adj.get(curr) || []) {
        const nextDeg = inDegree.get(neighbor)! - 1;
        inDegree.set(neighbor, nextDeg);
        if (nextDeg === 0) queue.push(neighbor);
      }
    }

    return visitedCount < data.issues.length;
  }, [data.issues]);

  // Derived Metrics
  const totalPoints = useMemo(
    () => data.issues.reduce((acc, iss) => acc + (iss.estimate || 0), 0),
    [data.issues]
  );

  const totalDependencies = useMemo(
    () => data.issues.reduce((acc, iss) => acc + (iss.blockedByTempIds?.length || 0), 0),
    [data.issues]
  );

  const toggleModuleCollapse = (moduleId: string) => {
    setCollapsedModules((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }));
  };

  const handleUpdateProjectMeta = (key: keyof ProjectBreakdownData, val: any) => {
    setData((prev) => ({ ...prev, [key]: val }));
  };

  const handleUpdateIssue = (tempId: string, updates: Partial<IssueItem>) => {
    setData((prev) => ({
      ...prev,
      issues: prev.issues.map((i) => (i.tempId === tempId ? { ...i, ...updates } : i)),
    }));
  };

  const handleDeleteIssue = (tempId: string) => {
    setData((prev) => ({
      ...prev,
      issues: prev.issues
        .filter((i) => i.tempId !== tempId)
        .map((i) => ({
          ...i,
          blockedByTempIds: (i.blockedByTempIds || []).filter((b) => b !== tempId),
        })),
    }));
  };

  const handleAddIssue = (moduleTempId: string) => {
    const nextIdx = data.issues.length + 1;
    const newIssue: IssueItem = {
      tempId: `iss-new-${Date.now()}`,
      moduleTempId,
      title: `New task ${nextIdx}`,
      description: "Implementation details...",
      priority: "MEDIUM",
      estimate: 2,
      labelTempIds: [],
      blockedByTempIds: [],
    };
    setData((prev) => ({ ...prev, issues: [...prev.issues, newIssue] }));
  };

  const handleAddModule = () => {
    const nextIdx = data.modules.length + 1;
    const newModule: ModuleItem = {
      tempId: `mod-new-${Date.now()}`,
      name: `Module ${nextIdx}`,
      description: "Description of module responsibilities",
    };
    setData((prev) => ({ ...prev, modules: [...prev.modules, newModule] }));
  };

  const handleDeleteModule = (moduleTempId: string) => {
    if (data.modules.length <= 1) {
      alert("A project must have at least one module.");
      return;
    }
    const remainingModules = data.modules.filter((m) => m.tempId !== moduleTempId);
    const fallbackModuleId = remainingModules[0].tempId;

    setData((prev) => ({
      ...prev,
      modules: remainingModules,
      issues: prev.issues.map((i) =>
        i.moduleTempId === moduleTempId ? { ...i, moduleTempId: fallbackModuleId } : i
      ),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCommit(data);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 w-full pb-16">
      {/* Metrics Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-card border border-border shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg border border-primary/20 bg-primary/10 text-primary">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-foreground font-sans leading-none">
              {data.modules.length}
            </div>
            <div className="text-[11px] text-muted-foreground mt-1">Modules</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg border border-border bg-muted/40 text-muted-foreground">
            <CheckSquare className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-foreground font-sans leading-none">
              {data.issues.length}
            </div>
            <div className="text-[11px] text-muted-foreground mt-1">Issues</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg border border-amber-500/20 bg-amber-500/10 text-amber-500">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-foreground font-sans leading-none">
              {totalPoints}
            </div>
            <div className="text-[11px] text-muted-foreground mt-1">Story Points</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
            <GitBranch className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-foreground font-sans leading-none">
              {totalDependencies}
            </div>
            <div className="text-[11px] text-muted-foreground mt-1">Dependencies</div>
          </div>
        </div>
      </div>

      {/* Repaired Changes Banner */}
      {data.repairedChanges && data.repairedChanges.length > 0 && (
        <div className="p-4 rounded-xl border border-blue-500/20 bg-blue-500/10 text-foreground text-xs space-y-1.5 shadow-xs">
          <div className="font-semibold flex items-center gap-2 text-blue-500">
            <span>⚡ Automated Graph & Cycle Repairs ({data.repairedChanges.length})</span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-muted-foreground">
            {data.repairedChanges.map((change, idx) => (
              <li key={idx}>{change}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Cycle Warning Banner */}
      {cycleWarning && (
        <div className="p-4 rounded-xl border border-amber-500/20 bg-amber-500/10 text-foreground text-xs flex items-center gap-3 shadow-xs">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 text-amber-500" />
          <div className="text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground font-medium">Circular dependency detected in issue links.</strong> Pillar will
            automatically prune circular dependency loops upon 1-click creation to ensure a clean
            acyclic workflow graph.
          </div>
        </div>
      )}

      {/* Project Meta Editor */}
      <div className="p-5 rounded-xl bg-card border border-border shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Stage 3 · Editable Project Preview
          </span>
          <div className="flex items-center gap-2">
            <label
              htmlFor="hackathonToggle"
              className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span>Hackathon Mode</span>
            </label>
            <input
              type="checkbox"
              id="hackathonToggle"
              checked={data.isHackathonMode}
              onChange={(e) => handleUpdateProjectMeta("isHackathonMode", e.target.checked)}
              className="rounded accent-primary cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="sm:col-span-3 space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Project Name</label>
            <input
              type="text"
              value={data.projectName}
              onChange={(e) => handleUpdateProjectMeta("projectName", e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-input/40 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Project Slug (Prefix)</label>
            <input
              type="text"
              value={data.projectSlug}
              onChange={(e) =>
                handleUpdateProjectMeta("projectSlug", e.target.value.toUpperCase())
              }
              className="w-full px-3 py-2 rounded-lg border border-border bg-input/40 text-xs font-mono font-bold text-primary focus:outline-none focus:ring-1 focus:ring-primary uppercase"
              maxLength={10}
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground">Description</label>
          <textarea
            rows={2}
            value={data.description}
            onChange={(e) => handleUpdateProjectMeta("description", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border bg-input/40 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary leading-relaxed"
          />
        </div>
      </div>

      {/* Modules and Issues Hierarchy */}
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <span>Modules & Issues Structure</span>
            <span className="text-xs font-normal text-muted-foreground hidden sm:inline">
              (All issues will be created in default &apos;Todo&apos; status)
            </span>
          </h3>
          <button
            type="button"
            onClick={handleAddModule}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors cursor-pointer shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Module</span>
          </button>
        </div>

        {data.modules.map((mod, modIdx) => {
          const moduleIssues = data.issues.filter((i) => i.moduleTempId === mod.tempId);
          const isCollapsed = collapsedModules[mod.tempId];

          return (
            <div
              key={mod.tempId}
              className="rounded-xl border border-border bg-card overflow-hidden shadow-xs"
            >
              {/* Module Accordion Header */}
              <div className="flex items-center justify-between p-3.5 bg-muted/20 border-b border-border">
                <div className="flex items-center gap-3 flex-1 mr-4">
                  <button
                    type="button"
                    onClick={() => toggleModuleCollapse(mod.tempId)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="text"
                    value={mod.name}
                    onChange={(e) => {
                      const updated = data.modules.map((m) =>
                        m.tempId === mod.tempId ? { ...m, name: e.target.value } : m
                      );
                      setData((prev) => ({ ...prev, modules: updated }));
                    }}
                    className="font-semibold text-xs text-foreground bg-transparent border-b border-transparent hover:border-border focus:border-primary outline-none w-full max-w-sm"
                  />
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-border bg-muted text-muted-foreground font-semibold shrink-0">
                    {moduleIssues.length} issues
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddIssue(mod.tempId)}
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline font-medium px-2 py-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Issue</span>
                  </button>
                  {data.modules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteModule(mod.tempId)}
                      className="text-muted-foreground hover:text-rose-500 p-1 cursor-pointer transition-colors"
                      title="Delete module"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Module Issues List */}
              {!isCollapsed && (
                <div className="divide-y divide-border/60">
                  {moduleIssues.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                      No issues in this module. Click &quot;Add Issue&quot; above to add one.
                    </div>
                  ) : (
                    moduleIssues.map((issue, issueIdx) => {
                      const priorityCfg =
                        PRIORITY_CONFIG[issue.priority] || PRIORITY_CONFIG.MEDIUM;
                      const otherIssues = data.issues.filter((i) => i.tempId !== issue.tempId);

                      return (
                        <div
                          key={issue.tempId}
                          className="p-3.5 hover:bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs transition-colors"
                        >
                          {/* Issue Sequence and Title */}
                          <div className="flex items-center gap-3 flex-1 w-full sm:w-auto">
                            <span className="font-mono text-muted-foreground text-[11px] w-8 shrink-0">
                              #{modIdx + 1}.{issueIdx + 1}
                            </span>
                            <input
                              type="text"
                              value={issue.title}
                              onChange={(e) =>
                                handleUpdateIssue(issue.tempId, { title: e.target.value })
                              }
                              className="font-medium text-foreground bg-transparent border-b border-transparent hover:border-border focus:border-primary outline-none w-full text-xs"
                              required
                            />
                          </div>

                          {/* Control Pills Strip */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {/* Priority Dropdown */}
                            <select
                              value={issue.priority}
                              onChange={(e) =>
                                handleUpdateIssue(issue.tempId, {
                                  priority: e.target.value as PriorityType,
                                })
                              }
                              className={`text-[11px] font-semibold px-2 py-1 rounded border border-border/80 cursor-pointer outline-none ${priorityCfg.bg} ${priorityCfg.color}`}
                            >
                              <option value="NONE">None</option>
                              <option value="LOW">Low</option>
                              <option value="MEDIUM">Medium</option>
                              <option value="HIGH">High</option>
                              <option value="URGENT">Urgent</option>
                            </select>

                            {/* Estimate Points */}
                            <select
                              value={issue.estimate || 2}
                              onChange={(e) =>
                                handleUpdateIssue(issue.tempId, {
                                  estimate: parseInt(e.target.value, 10),
                                })
                              }
                              className="text-[11px] px-2 py-1 rounded bg-muted/40 border border-border text-foreground font-mono cursor-pointer outline-none"
                            >
                              {ESTIMATE_OPTIONS.map((pt) => (
                                <option key={pt} value={pt}>
                                  {pt} pt
                                </option>
                              ))}
                            </select>

                            {/* Dependency Selector ("Blocked by") */}
                            <div className="relative">
                              <select
                                value={issue.blockedByTempIds[0] || ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  handleUpdateIssue(issue.tempId, {
                                    blockedByTempIds: val ? [val] : [],
                                  });
                                }}
                                className={`text-[11px] px-2 py-1 rounded cursor-pointer outline-none border ${
                                  issue.blockedByTempIds.length > 0
                                    ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30 font-medium"
                                    : "bg-muted/40 text-muted-foreground border-border"
                                }`}
                              >
                                <option value="">No blocker</option>
                                {otherIssues.map((other) => (
                                  <option key={other.tempId} value={other.tempId}>
                                    Blocked by: {other.title.substring(0, 25)}...
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Delete Issue */}
                            <button
                              type="button"
                              onClick={() => handleDeleteIssue(issue.tempId)}
                              className="text-muted-foreground hover:text-rose-500 p-1 cursor-pointer transition-colors"
                              title="Delete issue"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Floating Action Bar */}
      <div className="sticky bottom-6 z-20 flex items-center justify-between p-4 rounded-xl bg-card/90 backdrop-blur-md border border-border shadow-xl">
        <button
          type="button"
          onClick={onBack}
          disabled={isCommitting}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card/60 hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-all cursor-pointer shadow-2xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Clarifications</span>
        </button>

        <button
          type="submit"
          disabled={isCommitting || data.issues.length === 0}
          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] disabled:opacity-50 text-xs font-semibold shadow-xs transition-all cursor-pointer"
        >
          {isCommitting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Creating Project...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Commit Project & Issues</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
