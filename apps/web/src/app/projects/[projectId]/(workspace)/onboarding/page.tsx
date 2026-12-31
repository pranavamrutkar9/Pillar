import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../lib/auth";
import { getProjectByIdAction } from "../../../../../actions/projectActions";
import {
  getBrief,
  getOnboardingTeam,
  getReadiness,
} from "../../../../../actions/onboardingActions";
import Day0BriefView from "../../../../../components/onboarding/Day0BriefView";
import Day7ReadinessView from "../../../../../components/onboarding/Day7ReadinessView";
import LeadOnboardingOverview from "../../../../../components/onboarding/LeadOnboardingOverview";
import OnboardingTabsShell, {
  type OnboardingTabId,
} from "../../../../../components/onboarding/OnboardingTabsShell";
import {
  resolveSettingsPermissions,
  SettingsRouteFeedback,
  type SettingsProjectContext,
} from "../../../../../components/settings/SettingsShared";

export const metadata = {
  title: "Onboarding | Pillar",
};

function normalizeOnboardingTab(raw?: string): OnboardingTabId {
  if (raw === "readiness" || raw === "team") return raw;
  return "brief";
}

export default async function OnboardingPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ userId?: string; viewerToken?: string; tab?: string }>;
}) {
  const { projectId } = await props.params;
  const { userId, viewerToken, tab } = await props.searchParams;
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

  const activeTab = normalizeOnboardingTab(tab);
  const permissions = resolveSettingsPermissions(
    project as SettingsProjectContext,
    session.user
  );

  const [briefResult, readinessResult, teamResult] = await Promise.all([
    activeTab === "brief"
      ? getBrief(projectId, userId)
      : Promise.resolve(null),
    activeTab === "readiness"
      ? getReadiness(projectId, userId)
      : Promise.resolve(null),
    getOnboardingTeam(projectId).catch(() => null),
  ]);

  const showTeamTab = Boolean(teamResult && teamResult.success);

  if (
    (activeTab === "brief" && briefResult && !briefResult.success && briefResult.status === 403) ||
    (activeTab === "readiness" && readinessResult && !readinessResult.success && readinessResult.status === 403) ||
    (activeTab === "team" && !showTeamTab)
  ) {
    return (
      <OnboardingTabsShell
        projectId={projectId}
        activeTab={activeTab}
        targetUserId={userId}
        showTeamTab={showTeamTab}
      >
        <div className="max-w-xl mx-auto py-12 px-4 text-center space-y-2">
          <h1 className="text-base font-semibold text-foreground">Access denied</h1>
          <p className="text-xs text-muted-foreground">
            You do not have permission to view this onboarding section.
          </p>
        </div>
      </OnboardingTabsShell>
    );
  }

  const currentProjectMember = Array.isArray(project.members)
    ? project.members.find(
        (m: {
          userId?: string;
          onboardingEnabled?: boolean;
          joinedAt?: string;
          user?: { email?: string | null };
        }) =>
          (session.user?.id && m.userId === session.user.id) ||
          (session.user?.email && m.user?.email === session.user.email)
      )
    : undefined;

  const hasProjectMemberRow = Boolean(currentProjectMember);
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const joinedAtMs = currentProjectMember?.joinedAt
    ? new Date(currentProjectMember.joinedAt).getTime()
    : NaN;
  const showTelemetryNotice = Boolean(
    !userId &&
      currentProjectMember?.onboardingEnabled === true &&
      Number.isFinite(joinedAtMs) &&
      Date.now() >= joinedAtMs &&
      Date.now() <= joinedAtMs + SEVEN_DAYS_MS
  );

  return (
    <OnboardingTabsShell
      projectId={projectId}
      activeTab={activeTab}
      targetUserId={userId}
      showTeamTab={showTeamTab}
    >
      {activeTab === "brief" && (
        <Day0BriefView
          projectId={projectId}
          projectSlug={project.slug || "PRJ"}
          initialBrief={briefResult?.success ? briefResult.data.brief : null}
          targetUserId={userId}
          isProjectMember={hasProjectMemberRow}
          showTelemetryNotice={showTelemetryNotice}
        />
      )}

      {activeTab === "readiness" && (
        <Day7ReadinessView
          projectId={projectId}
          projectSlug={project.slug || "PRJ"}
          initialData={readinessResult?.success ? readinessResult.data : null}
          targetUserId={userId}
          isProjectAdmin={permissions.isProjectAdmin}
        />
      )}

      {activeTab === "team" && teamResult && teamResult.success && (
        <LeadOnboardingOverview
          projectId={projectId}
          members={teamResult.data.members}
        />
      )}
    </OnboardingTabsShell>
  );
}
