import { getIssueBySequenceIdAction } from "../../../../../../actions/issueActions";
import { getCommentsAction } from "../../../../../../actions/commentActions";
import { getProjectByIdAction } from "../../../../../../actions/projectActions";
import { getCyclesAction } from "../../../../../../actions/cycleActions";
import { getModulesAction } from "../../../../../../actions/moduleActions";
import IssueDetail from "../../../../../../components/IssueDetail";
import CommentThread from "../../../../../../components/CommentThread";
import ActivityLog from "../../../../../../components/ActivityLog";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export default async function IssueDetailPage({ params }: { params: Promise<{ projectId: string, sequenceId: string }> }) {
  const { projectId, sequenceId } = await params;
  
  const project = await getProjectByIdAction(projectId);
  const cycles = await getCyclesAction(projectId);
  const modules = await getModulesAction(projectId);
  if (!project) notFound();

  const issue = await getIssueBySequenceIdAction(projectId, sequenceId);
  if (!issue) notFound();

  const comments = await getCommentsAction(issue.id);

  return (
    <div className="space-y-5 pb-10">
      <div>
        <Link
          href={`/projects/${projectId}/issues`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card/60 hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-all group shadow-2xs"
        >
          <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
          <span>Back to Issues</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-6">
          <IssueDetail issue={issue} project={project} cycles={cycles} modules={modules} />
          <CommentThread issueId={issue.id} projectId={projectId} comments={comments} />
        </div>
        
        <div>
          <ActivityLog activities={issue.activities || []} statuses={project.issueStatuses || []} />
        </div>
      </div>
    </div>
  );
}
