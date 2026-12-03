"use client";

import React, { useState, useMemo } from "react";
import { startCycleAction, completeCycleAction } from "../actions/cycleActions";
import Link from "next/link";
import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { 
  Repeat, 
  Plus, 
  Calendar, 
  ArrowRight, 
  CheckCircle2, 
  Play, 
  MoreHorizontal,
  Check
} from "lucide-react";
import CreateCycleDialog from "./CreateCycleDialog";

interface ClientCyclesPageProps {
  project: any;
  initialCycles: any[];
  projectIssues?: any[];
  isViewer: boolean;
}

function getCycleDuration(startsAt: string | Date, endsAt: string | Date): number {
  try {
    const s = new Date(startsAt);
    const e = new Date(endsAt);
    const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  } catch {
    return 14;
  }
}

function getCycleMetrics(cycle: any) {
  const issues = cycle.issues || [];
  const total = issues.length;
  const completed = issues.filter((i: any) => 
    i.status?.isDone || (i.status?.name && /done|complete|shipped/i.test(i.status.name))
  ).length;
  const remaining = Math.max(0, total - completed);
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
  const duration = getCycleDuration(cycle.startsAt, cycle.endsAt);
  return { total, completed, remaining, percentage, duration };
}

export default function ClientCyclesPage({
  project,
  initialCycles,
  projectIssues = [],
  isViewer,
}: ClientCyclesPageProps) {
  const [cycles, setCycles] = useState(initialCycles);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<'ALL' | 'ACTIVE' | 'UPCOMING' | 'COMPLETED'>('ALL');
  const router = useRouter();

  const handleStart = async (cycleId: string) => {
    try {
      await startCycleAction(project.id, cycleId);
      router.refresh();
      setCycles((current) =>
        current.map((c) => (c.id === cycleId ? { ...c, status: "ACTIVE" } : c))
      );
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleComplete = async (cycleId: string) => {
    try {
      await completeCycleAction(project.id, cycleId);
      router.refresh();
      setCycles((current) =>
        current.map((c) => (c.id === cycleId ? { ...c, status: "COMPLETED" } : c))
      );
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCycleCreated = (newCycle: any) => {
    setCycles((prev) =>
      [...prev, newCycle].sort(
        (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
      )
    );
  };

  const activeCycle = cycles.find((c) => c.status === "ACTIVE");
  const upcomingCycles = cycles.filter((c) => c.status === "PLANNED");
  const completedCycles = cycles.filter((c) => c.status === "COMPLETED");

  const displayedCycles = useMemo(() => {
    let list = [...cycles];
    if (filterTab === 'ACTIVE') {
      list = list.filter((c) => c.status === 'ACTIVE');
    } else if (filterTab === 'UPCOMING') {
      list = list.filter((c) => c.status === 'PLANNED');
    } else if (filterTab === 'COMPLETED') {
      list = list.filter((c) => c.status === 'COMPLETED');
    } else {
      // Sort: ACTIVE first, then PLANNED by startsAt asc, then COMPLETED by endsAt desc
      list.sort((a, b) => {
        const order = { ACTIVE: 0, PLANNED: 1, COMPLETED: 2 };
        const statusDiff = (order[a.status as keyof typeof order] ?? 3) - (order[b.status as keyof typeof order] ?? 3);
        if (statusDiff !== 0) return statusDiff;
        if (a.status === 'COMPLETED') {
          return new Date(b.endsAt).getTime() - new Date(a.endsAt).getTime();
        }
        return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
      });
    }
    return list;
  }, [cycles, filterTab]);

  const hasCycles = cycles.length > 0;
  const activeMetrics = activeCycle ? getCycleMetrics(activeCycle) : null;

  return (
    <div className="w-full space-y-5 pb-12">
      
      {/* Page Heading & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shadow-2xs shrink-0">
            <Repeat className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-foreground leading-tight">
              Cycles
            </h1>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Plan and track time-boxed engineering work.
            </p>
          </div>
        </div>

        {!isViewer && (
          <button
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            <span>New Cycle</span>
          </button>
        )}
      </div>

      {/* Summary Metrics Row (3 Compact Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        
        {/* Metric 1: Active Cycles */}
        <div className="px-3.5 py-2 rounded-xl border border-border bg-card shadow-2xs flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-primary/10 border border-primary/20 text-primary shrink-0">
            <Play className="w-3.5 h-3.5 fill-current" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-bold font-mono text-foreground leading-none">
              {activeCycle ? 1 : 0}
            </span>
            <span className="text-[11px] text-muted-foreground font-medium leading-none">
              Active Cycle
            </span>
          </div>
        </div>

        {/* Metric 2: Upcoming Cycles */}
        <div className="px-3.5 py-2 rounded-xl border border-border bg-card shadow-2xs flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-muted border border-border text-muted-foreground shrink-0">
            <Calendar className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-bold font-mono text-foreground leading-none">
              {upcomingCycles.length}
            </span>
            <span className="text-[11px] text-muted-foreground font-medium leading-none">
              Upcoming Cycles
            </span>
          </div>
        </div>

        {/* Metric 3: Completed Cycles */}
        <div className="px-3.5 py-2 rounded-xl border border-border bg-card shadow-2xs flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-bold font-mono text-foreground leading-none">
              {completedCycles.length}
            </span>
            <span className="text-[11px] text-muted-foreground font-medium leading-none">
              Completed Cycles
            </span>
          </div>
        </div>

      </div>

      {/* Populated State vs Empty State */}
      {!hasCycles ? (
        /* Empty State */
        <div className="p-16 text-center rounded-2xl border border-border bg-card shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-4 text-primary">
            <Repeat className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-foreground">
            No cycles yet
          </h2>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1.5 leading-relaxed">
            Cycles help you plan, organize and track time-boxed work (such as sprints) for your project.
          </p>
          {!isViewer && (
            <div className="mt-5">
              <button
                onClick={() => setIsCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span>Create your first cycle</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Populated State */
        <div className="space-y-6">

          {/* Active Cycle Hero Card */}
          {activeCycle && activeMetrics && (
            <div className="p-5 rounded-2xl border border-border bg-card shadow-xs space-y-4">
              
              {/* Top Row: Status Indicator & Action Triggers */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                  <span className="text-[11px] font-mono font-semibold tracking-wider text-primary uppercase">
                    Active Cycle
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {!isViewer && (
                    <button
                      onClick={() => handleComplete(activeCycle.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-medium text-foreground transition-colors shadow-2xs cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>Complete Cycle</span>
                    </button>
                  )}

                  <Link
                    href={`/projects/${project.id}/cycles/${activeCycle.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] text-xs font-semibold transition-all shadow-xs"
                  >
                    <span>View Board</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              {/* Title & Date Metadata */}
              <div>
                <Link
                  href={`/projects/${project.id}/cycles/${activeCycle.id}`}
                  className="text-lg font-bold text-foreground hover:text-primary transition-colors tracking-tight"
                >
                  {activeCycle.name}
                </Link>
                <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium mt-1">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>
                    {format(new Date(activeCycle.startsAt), 'MMM d, yyyy')} – {format(new Date(activeCycle.endsAt), 'MMM d, yyyy')}
                  </span>
                  <span>·</span>
                  <span>{activeMetrics.duration} days</span>
                </div>
              </div>

              {/* Progress Bar & Issue Counts */}
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-end text-xs font-mono text-muted-foreground font-medium">
                  {activeMetrics.completed} / {activeMetrics.total} issues
                </div>
                
                <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500"
                    style={{ width: `${activeMetrics.percentage}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{activeMetrics.remaining} issues remaining</span>
                  <span className="font-mono">{activeMetrics.percentage}% complete</span>
                </div>
              </div>

            </div>
          )}

          {/* All Cycles Section (lists Active, Upcoming, and Completed) */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  All Cycles
                </h3>
                <span className="text-[11px] font-mono text-muted-foreground bg-muted border border-border px-1.5 py-0.2 rounded">
                  {cycles.length}
                </span>
              </div>

              {/* Status Filter Tabs */}
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-border text-xs">
                <button
                  onClick={() => setFilterTab('ALL')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    filterTab === 'ALL'
                      ? 'bg-card text-foreground border border-border/60 shadow-2xs font-semibold'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  }`}
                >
                  All ({cycles.length})
                </button>
                <button
                  onClick={() => setFilterTab('ACTIVE')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    filterTab === 'ACTIVE'
                      ? 'bg-card text-foreground border border-border/60 shadow-2xs font-semibold'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  }`}
                >
                  Active ({activeCycle ? 1 : 0})
                </button>
                <button
                  onClick={() => setFilterTab('UPCOMING')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    filterTab === 'UPCOMING'
                      ? 'bg-card text-foreground border border-border/60 shadow-2xs font-semibold'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  }`}
                >
                  Upcoming ({upcomingCycles.length})
                </button>
                <button
                  onClick={() => setFilterTab('COMPLETED')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    filterTab === 'COMPLETED'
                      ? 'bg-card text-foreground border border-border/60 shadow-2xs font-semibold'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  }`}
                >
                  Completed ({completedCycles.length})
                </button>
              </div>
            </div>

            <div className="border border-border rounded-xl bg-card overflow-hidden shadow-2xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-muted/50 text-[11px] font-medium border-b border-border text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-normal">Cycle</th>
                    <th className="px-4 py-3 font-normal w-32">Status</th>
                    <th className="px-4 py-3 font-normal w-56">Date Range</th>
                    <th className="px-4 py-3 font-normal w-24">Duration</th>
                    <th className="px-4 py-3 font-normal w-28">Issues</th>
                    <th className="px-4 py-3 font-normal w-32 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {displayedCycles.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground text-xs">
                        No cycles found in this view.
                      </td>
                    </tr>
                  ) : (
                    displayedCycles.map((cycle) => {
                      const metrics = getCycleMetrics(cycle);
                      const isActive = cycle.status === "ACTIVE";
                      const isPlanned = cycle.status === "PLANNED";
                      const isCompleted = cycle.status === "COMPLETED";

                      return (
                        <tr
                          key={cycle.id}
                          className={`hover:bg-muted/30 transition-colors group ${
                            isActive ? 'bg-primary/[0.04]' : ''
                          }`}
                        >
                          {/* Cycle Name */}
                          <td className="px-4 py-3 font-medium text-foreground">
                            <div className="flex items-center gap-2.5">
                              <div className={`p-1.5 rounded-lg border ${
                                isActive 
                                  ? 'bg-primary/10 border-primary/25 text-primary' 
                                  : isCompleted 
                                  ? 'bg-muted border-border text-emerald-500' 
                                  : 'bg-muted border-border text-muted-foreground'
                              }`}>
                                {isActive ? (
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                ) : isCompleted ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Calendar className="w-3.5 h-3.5" />
                                )}
                              </div>
                              <Link
                                href={`/projects/${project.id}/cycles/${cycle.id}`}
                                className="hover:underline hover:text-primary transition-colors"
                              >
                                {cycle.name}
                              </Link>
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-4 py-3">
                            {isActive ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse shrink-0" />
                                <span>Active</span>
                              </span>
                            ) : isPlanned ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-500">
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                                <span>Upcoming</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                <span>Completed</span>
                              </span>
                            )}
                          </td>

                          {/* Date Range */}
                          <td className="px-4 py-3 text-muted-foreground font-medium">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                              <span>
                                {format(new Date(cycle.startsAt), 'MMM d, yyyy')} – {format(new Date(cycle.endsAt), 'MMM d, yyyy')}
                              </span>
                            </div>
                          </td>

                          {/* Duration */}
                          <td className="px-4 py-3 text-muted-foreground">
                            {metrics.duration} days
                          </td>

                          {/* Issues */}
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-foreground/90">
                                {metrics.completed} / {metrics.total}
                              </span>
                              {metrics.total > 0 && (
                                <span className="text-[10px] font-mono text-muted-foreground">
                                  ({metrics.percentage}%)
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2 justify-end">
                              {isActive ? (
                                <>
                                  {!isViewer && (
                                    <button
                                      onClick={() => handleComplete(cycle.id)}
                                      className="px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted border border-border rounded-lg transition-colors cursor-pointer"
                                    >
                                      Complete
                                    </button>
                                  )}
                                  <Link
                                    href={`/projects/${project.id}/cycles/${cycle.id}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-all shadow-2xs"
                                  >
                                    <span>Board</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </Link>
                                </>
                              ) : isPlanned ? (
                                <>
                                  {!isViewer && !activeCycle && (
                                    <button
                                      onClick={() => handleStart(cycle.id)}
                                      className="px-2.5 py-1 text-xs font-medium text-sky-500 bg-sky-500/10 border border-sky-500/25 rounded-lg hover:bg-sky-500/20 transition-colors cursor-pointer"
                                    >
                                      Start
                                    </button>
                                  )}
                                  <Link
                                    href={`/projects/${project.id}/cycles/${cycle.id}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                  >
                                    <span>Plan</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </Link>
                                </>
                              ) : (
                                <Link
                                  href={`/projects/${project.id}/cycles/${cycle.id}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                >
                                  <span>View</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* Create Cycle Modal Dialog */}
      <CreateCycleDialog
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        projectId={project.id}
        projectSlug={project.slug}
        availableIssues={projectIssues}
        onCycleCreated={handleCycleCreated}
      />

    </div>
  );
}
