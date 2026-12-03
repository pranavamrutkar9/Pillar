"use client";

import { useProjectStore } from "./ProjectStore";
import BoardView from "./BoardView";
import ListView from "./ListView";
import HackathonTimer from "./HackathonTimer";
import IssueForm from "./IssueForm";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useState } from "react";
import { 
  LayoutGrid, 
  List, 
  Search, 
  Plus, 
  Layers
} from "lucide-react";

interface ClientIssuesPageProps {
  cycles?: any[];
  modules?: any[];
  statuses?: any[];
  members?: any[];
  labels?: any[];
  isViewer?: boolean;
  compact?: boolean;
  hideCycleFilter?: boolean;
  hideModuleFilter?: boolean;
  hideInlineCounts?: boolean;
  minimalCards?: boolean;
  emptyStateMode?: "default" | "module";
  defaultCycleId?: string;
  defaultModuleId?: string;
}

export default function ClientIssuesPage({ 
  cycles = [], 
  modules = [], 
  statuses, 
  members = [], 
  labels = [],
  isViewer = false,
  compact = false,
  hideCycleFilter = false,
  hideModuleFilter = false,
  hideInlineCounts = false,
  minimalCards = false,
  emptyStateMode = "default",
  defaultCycleId = "",
  defaultModuleId = ""
}: ClientIssuesPageProps) {
  const { project, issues, setIssues, activeUsers } = useProjectStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const [showAllCrunch, setShowAllCrunch] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const resolvedStatuses = statuses || project?.issueStatuses || [];
  const resolvedMembers = members.length > 0 ? members : (project?.workspace?.members || project?.members || []);
  const resolvedLabels = labels.length > 0 ? labels : (project?.issueLabels || []);

  const view = searchParams.get('view') || 'board';
  const searchQuery = searchParams.get('search') || '';
  const statusFilter = searchParams.getAll('status');
  const cycleFilter = searchParams.get('cycleId') || '';
  const moduleFilter = searchParams.get('moduleId') || '';

  const updateUrl = (key: string, value: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === null || value === '') {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  // Crunch Mode logic
  const isHackathon = project?.isHackathonMode && project?.deadline;
  let isCrunchMode = false;
  if (isHackathon) {
    const timeLeft = new Date(project.deadline).getTime() - new Date().getTime();
    isCrunchMode = timeLeft > 0 && timeLeft <= 6 * 60 * 60 * 1000;
  }

  // Derive 4 metrics dynamically from real issue collection
  const totalIssuesCount = issues.length;

  const doneCount = issues.filter(i => {
    const status = resolvedStatuses.find((s: any) => s.id === i.statusId);
    return status?.isDone || (status?.name && /done|complete|shipped/i.test(status.name));
  }).length;

  const inProgressCount = issues.filter(i => {
    const status = resolvedStatuses.find((s: any) => s.id === i.statusId);
    return status?.name && /progress|doing|active|review|testing/i.test(status.name);
  }).length;

  const todoCount = issues.filter(i => {
    const status = resolvedStatuses.find((s: any) => s.id === i.statusId);
    if (!status) return false;
    if (status.isDone || (status.name && /done|complete|shipped/i.test(status.name))) return false;
    if (status.name && /progress|doing|active|review|testing/i.test(status.name)) return false;
    return true;
  }).length;

  // Filtered collection consumed by both Board and List views
  const filteredIssues = issues.filter(issue => {
    if (searchQuery && !issue.title.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    if (statusFilter.length > 0 && !statusFilter.includes(issue.statusId)) return false;
    if (cycleFilter && issue.cycleId !== cycleFilter) return false;
    if (moduleFilter && issue.moduleId !== moduleFilter) return false;
    
    if (isCrunchMode && !showAllCrunch) {
      const isCritical = ['HIGH', 'URGENT'].includes(issue.priority);
      const status = resolvedStatuses.find((s: any) => s.id === issue.statusId);
      if (!isCritical || status?.isDone) return false;
    }

    return true;
  });

  const getInitials = (userId: string) => {
    const member = (project?.workspace?.members || project?.members)?.find((m: any) => m.userId === userId);
    if (!member || !member.user) return "?";
    const name = member.user.username || member.user.email || "?";
    return name.substring(0, 2).toUpperCase();
  };

  return (
    <div className="w-full h-full flex flex-col flex-1 min-h-0 gap-2">
      
      {/* Page Introduction & Real-time Metrics Header */}
      {!compact && (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        
        {/* Left Side: Route Title & Context */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shadow-2xs shrink-0">
            <Layers className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-foreground leading-tight">
              Issues
            </h1>
            <p className="text-[11px] text-muted-foreground">
              Track and execute work for {project?.name || "this project"}.
            </p>
          </div>
        </div>

        {/* Right Side: 4 Compact Metrics Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          
          {/* Metric 1: Total Issues */}
          <div className="bg-card border border-border rounded-xl px-3 py-1.5 min-w-[95px] shadow-2xs">
            <div className="text-base font-bold tracking-tight text-foreground font-mono leading-tight">
              {totalIssuesCount}
            </div>
            <div className="text-[10px] text-muted-foreground font-medium">
              Total Issues
            </div>
          </div>

          {/* Metric 2: Todo */}
          <div className="bg-card border border-border rounded-xl px-3 py-1.5 min-w-[95px] shadow-2xs">
            <div className="flex items-center gap-1.5 leading-tight">
              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground shrink-0" />
              <span className="text-base font-bold tracking-tight text-foreground font-mono">
                {todoCount}
              </span>
            </div>
            <div className="text-[10px] text-muted-foreground font-medium">
              Todo
            </div>
          </div>

          {/* Metric 3: In Progress */}
          <div className="bg-card border border-border rounded-xl px-3 py-1.5 min-w-[95px] shadow-2xs">
            <div className="flex items-center gap-1.5 leading-tight">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
              <span className="text-base font-bold tracking-tight text-foreground font-mono">
                {inProgressCount}
              </span>
            </div>
            <div className="text-[10px] text-muted-foreground font-medium">
              In Progress
            </div>
          </div>

          {/* Metric 4: Done */}
          <div className="bg-card border border-border rounded-xl px-3 py-1.5 min-w-[95px] shadow-2xs">
            <div className="flex items-center gap-1.5 leading-tight">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="text-base font-bold tracking-tight text-foreground font-mono">
                {doneCount}
              </span>
            </div>
            <div className="text-[10px] text-muted-foreground font-medium">
              Done
            </div>
          </div>

        </div>
      </div>
      )}

      {/* Unified Action & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-1.5 sm:p-2 bg-card border border-border rounded-xl shadow-2xs shrink-0">
        
        {/* Left: View Switcher (Board / List Segmented Control) */}
        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 bg-muted rounded-lg border border-border">
            <button 
              onClick={() => updateUrl('view', 'board')} 
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                view === 'board' 
                  ? 'bg-card text-foreground shadow-2xs font-semibold border border-border/60' 
                  : 'text-muted-foreground hover:text-foreground border border-transparent'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Board</span>
            </button>
            <button 
              onClick={() => updateUrl('view', 'list')} 
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                view === 'list' 
                  ? 'bg-card text-foreground shadow-2xs font-semibold border border-border/60' 
                  : 'text-muted-foreground hover:text-foreground border border-transparent'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>

          {/* Hackathon Timer */}
          {compact && !hideInlineCounts && (
            <div className="hidden 2xl:flex items-center gap-1.5 pl-2 border-l border-border text-[11px] font-mono text-muted-foreground shrink-0">
              <span className="font-semibold text-foreground">{totalIssuesCount}</span>
              <span>total ·</span>
              <span className="text-sky-500">{inProgressCount} active</span>
              <span>·</span>
              <span className="text-emerald-500">{doneCount} done</span>
            </div>
          )}

          {isHackathon && (
            <div className="flex items-center gap-2 pl-2 border-l border-border">
              <HackathonTimer deadline={project.deadline} />
              {isCrunchMode && (
                <button 
                  onClick={() => setShowAllCrunch(!showAllCrunch)}
                  className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/25 cursor-pointer"
                >
                  {showAllCrunch ? "Apply Crunch Filter" : "Show All"}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Search, Filters & New Issue Button */}
        <div className="flex flex-wrap items-center gap-2">
          
          {/* Search Box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input 
              type="text" 
              placeholder="Filter issues..." 
              value={searchQuery}
              onChange={(e) => updateUrl('search', e.target.value)}
              className={`text-xs pl-8 pr-2.5 py-1.5 ${compact ? 'w-32 sm:w-36' : 'w-40 sm:w-48'} rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors`}
            />
          </div>
          
          {/* Status Filter */}
          <select 
            value={statusFilter[0] || ""}
            onChange={(e) => updateUrl('status', e.target.value)}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
          >
            <option value="" className="bg-popover text-popover-foreground">All Statuses</option>
            {resolvedStatuses.map((s: any) => (
              <option key={s.id} value={s.id} className="bg-popover text-popover-foreground">{s.name}</option>
            ))}
          </select>

          {/* Module Filter */}
          {!hideModuleFilter && modules && modules.length > 0 && (
            <select 
              value={moduleFilter}
              onChange={(e) => updateUrl('moduleId', e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
            >
              <option value="" className="bg-popover text-popover-foreground">All Modules</option>
              {modules.map((m: any) => (
                <option key={m.id} value={m.id} className="bg-popover text-popover-foreground">{m.name}</option>
              ))}
            </select>
          )}

          {/* Cycle Filter (If project uses cycles) */}
          {!hideCycleFilter && cycles && cycles.length > 0 && (
            <select 
              value={cycleFilter}
              onChange={(e) => updateUrl('cycleId', e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
            >
              <option value="" className="bg-popover text-popover-foreground">All Cycles</option>
              {cycles.map((c: any) => (
                <option key={c.id} value={c.id} className="bg-popover text-popover-foreground">{c.name}</option>
              ))}
            </select>
          )}

          {/* Active Presence */}
          {activeUsers.length > 0 && (
            <div className="flex items-center gap-1 pl-1 border-l border-border">
              <div className="flex -space-x-1.5">
                {activeUsers.map(user => (
                  <div 
                    key={user.id} 
                    className="w-5 h-5 rounded-full bg-primary/15 text-primary flex items-center justify-center text-[9px] font-mono font-bold border border-primary/30 shadow-2xs" 
                    title="Active now"
                  >
                    {getInitials(user.id)}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Create Issue Action Button */}
          {!isViewer && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
              <span>New Issue</span>
            </button>
          )}

        </div>
      </div>

      {/* Crunch Notice */}
      {isCrunchMode && !showAllCrunch && filteredIssues.length === 0 && (
        <div className="p-2.5 bg-amber-500/10 text-amber-500 rounded-lg text-xs border border-amber-500/25 flex items-center justify-between shrink-0">
          <span><strong>Crunch Mode Active:</strong> Non-critical issues are filtered out. Click Show All to reveal full board.</span>
          <button 
            onClick={() => setShowAllCrunch(true)}
            className="underline font-medium text-amber-400 ml-2 cursor-pointer"
          >
            Show All
          </button>
        </div>
      )}

      {/* Main View: Board or List (Occupies 100% remaining height) */}
      <div className="flex-1 min-h-0 h-full w-full flex flex-col overflow-hidden">
        {emptyStateMode === "module" && issues.length === 0 ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-6 text-center border border-border rounded-xl bg-card shadow-2xs">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mb-2.5">
              <Layers className="w-4.5 h-4.5" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">No issues in this module yet</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-md leading-relaxed">
              Assign existing issues to this module from the Issues page or create a new issue directly here.
            </p>
            {!isViewer && (
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="mt-3.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span>Create Issue</span>
              </button>
            )}
          </div>
        ) : view === 'board' ? (
          <BoardView issues={filteredIssues} compact={compact} minimalCard={minimalCards} />
        ) : (
          <ListView issues={filteredIssues} hideModuleColumn={hideModuleFilter} />
        )}
      </div>

      {/* New Issue Modal Dialog */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <IssueForm
              projectId={project.id}
              statuses={resolvedStatuses}
              members={resolvedMembers}
              labels={resolvedLabels}
              cycles={cycles}
              modules={modules}
              defaultCycleId={defaultCycleId}
              defaultModuleId={defaultModuleId}
              onClose={() => setIsCreateOpen(false)}
              onSuccess={(createdIssue) => {
                if (createdIssue && (!defaultModuleId || createdIssue.moduleId === defaultModuleId)) {
                  setIssues((current) => {
                    if (current.some((i) => i.id === createdIssue.id)) return current;
                    return [
                      {
                        ...createdIssue,
                        status: resolvedStatuses.find((s: any) => s.id === createdIssue.statusId),
                      },
                      ...current,
                    ];
                  });
                }
                router.refresh();
              }}
            />
          </div>
        </div>
      )}

    </div>
  );
}
