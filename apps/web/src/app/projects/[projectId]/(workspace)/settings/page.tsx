import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../lib/auth";
import { getProjectByIdAction } from "../../../../../actions/projectActions";
import { getProjectSharesAction } from "../../../../../actions/shareActions";
import { getProjectPullRequestsAction } from "../../../../../actions/githubActions";
import { getProjectMembersAction } from "../../../../../actions/projectMemberActions";
import { getModulesAction } from "../../../../../actions/moduleActions";
import ProjectSettings from "../../../../../components/ProjectSettings";
import {
  normalizeSettingsTab,
  resolveSettingsPermissions,
  SettingsModuleRecord,
  SettingsProjectContext,
  SettingsPullRequestRecord,
  SettingsRouteFeedback,
  SettingsShareRecord,
} from "../../../../../components/settings/SettingsShared";

export const metadata = {
  title: "Settings | Pillar",
};

interface SessionLike {
  user?: {
    id?: string;
    email?: string | null;
    name?: string | null;
  };
}

export default async function SettingsPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ tab?: string; viewerToken?: string }>;
}) {
  const { projectId } = await props.params;
  const { tab, viewerToken } = await props.searchParams;
  const session = (await getServerSession(authOptions)) as SessionLike | null;

  const project = (await getProjectByIdAction(
    projectId,
    viewerToken
  )) as SettingsProjectContext | null;
  if (!project) notFound();

  if (!session?.user) {
    const issuesHref = viewerToken
      ? `/projects/${projectId}/issues?viewerToken=${encodeURIComponent(viewerToken)}`
      : `/projects/${projectId}/issues`;
    return <SettingsRouteFeedback backHref={issuesHref} backLabel="Back to Issues" />;
  }

  const permissions = resolveSettingsPermissions(project, session.user);
  const initialTab = normalizeSettingsTab(tab);

  const [initialShares, initialPullRequests, initialMembers, initialModules] = await Promise.all([
    permissions.isWorkspaceAdmin
      ? getProjectSharesAction(project.workspaceId, project.id)
          .then((data) => (Array.isArray(data) ? (data as SettingsShareRecord[]) : []))
          .catch(() => [] as SettingsShareRecord[])
      : Promise.resolve([] as SettingsShareRecord[]),
    project.githubRepositoryId
      ? getProjectPullRequestsAction(project.id)
          .then((res) =>
            Array.isArray(res?.data) ? (res.data as SettingsPullRequestRecord[]) : []
          )
          .catch(() => [] as SettingsPullRequestRecord[])
      : Promise.resolve([] as SettingsPullRequestRecord[]),
    getProjectMembersAction(project.id)
      .then((res) => (res.success ? res.data : []))
      .catch(() => []),
    getModulesAction(project.id)
      .then((data) =>
        Array.isArray(data)
          ? data.map((m: { id: string; name: string }): SettingsModuleRecord => ({
              id: m.id,
              name: m.name,
            }))
          : []
      )
      .catch(() => [] as SettingsModuleRecord[]),
  ]);

  return (
    <ProjectSettings
      project={project}
      initialShares={initialShares}
      initialPullRequests={initialPullRequests}
      initialMembers={initialMembers}
      initialModules={initialModules}
      permissions={permissions}
      initialTab={initialTab}
    />
  );
}
