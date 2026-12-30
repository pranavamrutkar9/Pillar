import { Suspense } from "react";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../../lib/auth";
import { getIssueBySequenceIdAction } from "../../../../../../actions/issueActions";
import { getCommentsAction } from "../../../../../../actions/commentActions";
import { getProjectByIdAction } from "../../../../../../actions/projectActions";
import { getCyclesAction } from "../../../../../../actions/cycleActions";
import { getModulesAction } from "../../../../../../actions/moduleActions";
import { getIssueContext } from "../../../../../../actions/onboardingActions";
import IssueDetail from "../../../../../../components/IssueDetail";
import CommentThread from "../../../../../../components/CommentThread";
import ActivityLog from "../../../../../../components/ActivityLog";
import IssueContextSidebar from "../../../../../../components/onboarding/IssueContextSidebar";
import ExplorationBeacon from "../../../../../../components/onboarding/ExplorationBeacon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

async function IssueContextSidebarLoader({
  projectId,
  issueId,
}: {
  projectId: string;
  issueId: string;
}) {
  const contextResult = await getIssueContext(projectId, issueId).catch(() => null);
  if (!contextResult || !contextResult.success) return null;
  return (
    <IssueContextSidebar
      projectId={projectId}
      issueId={issueId}
      initialContext={contextResult.data}
    />
  );
}

function IssueContextSidebarFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading issue context"
      className="rounded-xl border border-border bg-card p-4 space-y-3 animate-pulse"
    >
      <div className="h-3 w-28 rounded bg-muted" />
      <div className="h-10 rounded-lg bg-muted/60" />
      <div className="h-3 w-24 rounded bg-muted" />
      <div className="h-8 rounded-lg bg-muted/60" />
    </div>
  );
}

export default async function IssueDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; sequenceId: string }>;
  searchParams: Promise<{ viewerToken?: string }>;
}) {
  const { projectId, sequenceId } = await params;
  const { viewerToken } = await searchParams;
  const session = await getServerSession(authOptions);
  const isViewer = !session?.user || Boolean(viewerToken && !session?.user);

  const project = await getProjectByIdAction(projectId, viewerToken);
  const cycles = await getCyclesAction(projectId);
  const modules = await getModulesAction(projectId);
  if (!project) notFound();

  const issue = await getIssueBySequenceIdAction(projectId, sequenceId);
  if (!issue) notFound();

  const comments = await getCommentsAction(issue.id);

  return (
    <div className="space-y-5 pb-10 min-w-0">
      {!isViewer && (
        <ExplorationBeacon
          projectId={projectId}
          entityType="ISSUE"
          entityId={issue.id}
        />
      )}
      <div>
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/issues`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card/60 hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-all group shadow-2xs"
        >
          <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
          <span>Back to Issues</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start min-w-0">
        {!isViewer && (
          <div className="order-first lg:order-none lg:col-start-3 lg:row-start-1 lg:sticky lg:top-4 space-y-5 min-w-0">
            <Suspense fallback={<IssueContextSidebarFallback />}>
              <IssueContextSidebarLoader projectId={projectId} issueId={issue.id} />
            </Suspense>
            <div className="hidden lg:block">
              <ActivityLog
                activities={issue.activities || []}
                statuses={project.issueStatuses || []}
              />
            </div>
          </div>
        )}

        <div className="lg:col-span-2 lg:col-start-1 lg:row-start-1 space-y-6 min-w-0">
          <IssueDetail issue={issue} project={project} cycles={cycles} modules={modules} />
          <CommentThread issueId={issue.id} projectId={projectId} comments={comments} />
        </div>

        <div className={!isViewer ? "lg:hidden min-w-0" : "min-w-0"}>
          <ActivityLog
            activities={issue.activities || []}
            statuses={project.issueStatuses || []}
          />
        </div>
      </div>
    </div>
  );
}
