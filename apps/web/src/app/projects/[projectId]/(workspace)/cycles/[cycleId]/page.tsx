import { getCycleByIdAction, getCycleAnalyticsAction, getCyclesAction } from "../../../../../../actions/cycleActions";
import { getProjectByIdAction } from "../../../../../../actions/projectActions";
import { getModulesAction } from "../../../../../../actions/moduleActions";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../../lib/auth";
import ClientIssuesPage from "../../../../../../components/ClientIssuesPage";
import CycleAnalytics from "../../../../../../components/CycleAnalytics";
import { ProjectStoreProvider } from "../../../../../../components/ProjectStore";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowLeft, Calendar, Repeat } from "lucide-react";

export default async function CycleDetailPage(props: { params: Promise<{ projectId: string, cycleId: string }>, searchParams: Promise<{ viewerToken?: string }> }) {
  const { projectId, cycleId } = await props.params;
  const { viewerToken } = await props.searchParams;
  const session = await getServerSession(authOptions);
  
  const [project, cycle, analytics, cycles, modules] = await Promise.all([
    getProjectByIdAction(projectId, viewerToken),
    getCycleByIdAction(projectId, cycleId),
    getCycleAnalyticsAction(projectId, cycleId),
    getCyclesAction(projectId),
    getModulesAction(projectId),
  ]);
  
  if (!project || !cycle) notFound();

  const isViewer = !!viewerToken && !session?.user;
  const hasAnalytics = Boolean(analytics?.summary && analytics?.burndown && analytics.burndown.length > 0);

  return (
    <div className="w-full flex-1 min-h-0 flex flex-col gap-2.5 lg:h-full lg:overflow-hidden">
      {/* Compact Cycle Header Bar */}
      <div className="bg-card text-card-foreground border border-border rounded-xl px-3.5 py-2 shadow-xs shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href={`/projects/${projectId}/cycles`}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-all group shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
              <span>Cycles</span>
            </Link>

            <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <Repeat className="w-3.5 h-3.5" />
            </div>

            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-foreground truncate">
                {cycle.name}
              </h1>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold border shrink-0 ${
                cycle.status === "ACTIVE" ? 'bg-primary/10 text-primary border-primary/25' :
                cycle.status === "COMPLETED" ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25' :
                'bg-sky-500/10 text-sky-500 border-sky-500/25'
              }`}>
                {cycle.status}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground font-medium shrink-0">
                <Calendar className="w-3 h-3 text-muted-foreground" />
                <span>
                  {format(new Date(cycle.startsAt), 'MMM d')} – {format(new Date(cycle.endsAt), 'MMM d, yyyy')}
                </span>
              </span>
              {cycle.description && (
                <span
                  className="hidden xl:inline text-[11px] text-muted-foreground truncate max-w-sm border-l border-border pl-2"
                  title={cycle.description}
                >
                  {cycle.description}
                </span>
              )}
            </div>
          </div>

          {!hasAnalytics && analytics?.summary && (
            <div className="flex items-center gap-2 shrink-0 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-lg border border-border bg-muted/40 text-foreground">
                Completion: <strong>{analytics.summary.completionRate}%</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg border border-border bg-muted/40 text-primary">
                Velocity: <strong>{analytics.summary.velocity} pts</strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: 36:64 Left-Right ratio (Cycle Analytics on left, Issues on right) */}
      <div
        className={`flex-1 min-h-0 flex flex-col gap-3 lg:overflow-hidden ${
          hasAnalytics ? "lg:grid lg:grid-cols-[36fr_64fr]" : ""
        }`}
      >
        {hasAnalytics && (
          <div className="min-w-0 min-h-0 flex flex-col">
            <CycleAnalytics
              summary={analytics?.summary}
              burndown={analytics?.burndown}
              layout="vertical"
            />
          </div>
        )}

        <div className="min-w-0 min-h-[420px] lg:min-h-0 flex-1 flex flex-col">
          <ProjectStoreProvider project={project} initialIssues={cycle.issues || []} currentUser={session?.user} isViewer={isViewer}>
            <ClientIssuesPage
              cycles={cycles}
              modules={modules}
              statuses={project.issueStatuses || []}
              members={project.workspace?.members || project.members || []}
              labels={project.issueLabels || []}
              isViewer={isViewer}
              compact
              hideCycleFilter
              defaultCycleId={cycle.id}
            />
          </ProjectStoreProvider>
        </div>
      </div>
    </div>
  );
}
