import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../lib/auth";
import { getProjectByIdAction } from "../../../../../actions/projectActions";
import { getBrief } from "../../../../../actions/onboardingActions";
import Day0BriefView from "../../../../../components/onboarding/Day0BriefView";
import { SettingsRouteFeedback } from "../../../../../components/settings/SettingsShared";

export const metadata = {
  title: "Onboarding | Pillar",
};

export default async function OnboardingPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ userId?: string; viewerToken?: string }>;
}) {
  const { projectId } = await props.params;
  const { userId, viewerToken } = await props.searchParams;
  const session = await getServerSession(authOptions);

  const project = await getProjectByIdAction(projectId, viewerToken);
  if (!project) notFound();

  if (!session?.user) {
    const issuesHref = viewerToken
      ? `/projects/${encodeURIComponent(projectId)}/issues?viewerToken=${encodeURIComponent(viewerToken)}`
      : `/projects/${encodeURIComponent(projectId)}/issues`;
    return (
      <SettingsRouteFeedback backHref={issuesHref} backLabel="Back to Issues" />
    );
  }

  const briefResult = await getBrief(projectId, userId);

  if (!briefResult.success && briefResult.status === 403) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 text-center space-y-2">
        <h1 className="text-base font-semibold text-foreground">Access denied</h1>
        <p className="text-xs text-muted-foreground">
          {briefResult.error || "You do not have permission to view this onboarding brief."}
        </p>
      </div>
    );
  }

  const hasProjectMemberRow = Boolean(
    Array.isArray(project.members) &&
      project.members.some(
        (m: { userId?: string; user?: { email?: string | null } }) =>
          (session.user?.id && m.userId === session.user.id) ||
          (session.user?.email && m.user?.email === session.user.email)
      )
  );

  return (
    <Day0BriefView
      projectId={projectId}
      projectSlug={project.slug || "PRJ"}
      initialBrief={briefResult.success ? briefResult.data.brief : null}
      targetUserId={userId}
      isProjectMember={hasProjectMemberRow}
    />
  );
}
