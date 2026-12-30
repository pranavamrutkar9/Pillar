import { getModuleByIdAction, getModulesAction } from "../../../../../../actions/moduleActions";
import { getProjectByIdAction } from "../../../../../../actions/projectActions";
import { getCyclesAction } from "../../../../../../actions/cycleActions";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../../lib/auth";
import { ProjectStoreProvider } from "../../../../../../components/ProjectStore";
import ClientModuleDetailPage from "../../../../../../components/ClientModuleDetailPage";
import ExplorationBeacon from "../../../../../../components/onboarding/ExplorationBeacon";
import {
  resolveSettingsPermissions,
  type SettingsProjectContext,
} from "../../../../../../components/settings/SettingsShared";

interface MemberRecord {
  userId: string;
  role?: string;
  user?: { email?: string | null };
}

interface ProjectWithMembers {
  id: string;
  name?: string;
  slug?: string;
  members?: MemberRecord[];
  workspace?: { members?: MemberRecord[] };
}

interface SessionLike {
  user?: { id?: string; email?: string | null };
}

const ROLE_WEIGHT: Record<string, number> = {
  ADMIN: 3,
  MEMBER: 2,
  VIEWER: 1,
};

function canUserManageModules(
  project: ProjectWithMembers,
  session: SessionLike | null,
  isViewer: boolean
): boolean {
  if (isViewer || !session?.user) return false;
  const userId = session.user.id;
  const userEmail = session.user.email;

  const pMember = project.members?.find(
    (m) => m.userId === userId || (userEmail && m.user?.email === userEmail)
  );
  const wMember = project.workspace?.members?.find(
    (m) => m.userId === userId || (userEmail && m.user?.email === userEmail)
  );

  if (!pMember && !wMember) return true;

  const pWeight = pMember?.role ? ROLE_WEIGHT[pMember.role] ?? 0 : 0;
  const wWeight = wMember?.role ? ROLE_WEIGHT[wMember.role] ?? 0 : 0;
  return Math.max(pWeight, wWeight) >= ROLE_WEIGHT.MEMBER;
}

export default async function ModuleDetailPage(props: {
  params: Promise<{ projectId: string; moduleId: string }>;
  searchParams: Promise<{ viewerToken?: string }>;
}) {
  const { projectId, moduleId } = await props.params;
  const { viewerToken } = await props.searchParams;
  const session = (await getServerSession(authOptions)) as SessionLike | null;

  const [project, mod, cycles, modules] = await Promise.all([
    getProjectByIdAction(projectId, viewerToken) as Promise<ProjectWithMembers | null>,
    getModuleByIdAction(projectId, moduleId, viewerToken),
    getCyclesAction(projectId),
    getModulesAction(projectId, viewerToken),
  ]);

  if (!project || !mod) notFound();

  const isViewer = !!viewerToken && !session?.user;
  const canManage = canUserManageModules(project, session, isViewer);
  const permissions = resolveSettingsPermissions(
    project as unknown as SettingsProjectContext,
    session?.user
  );
  const isProjectAdmin = !isViewer && permissions.isProjectAdmin;

  return (
    <ProjectStoreProvider
      project={project}
      initialIssues={mod.issues || []}
      currentUser={session?.user}
      isViewer={!canManage}
      scopedModuleId={mod.id}
    >
      {!isViewer && session?.user && (
        <ExplorationBeacon
          projectId={projectId}
          entityType="MODULE"
          entityId={mod.id}
        />
      )}
      <ClientModuleDetailPage
        initialModule={mod}
        cycles={cycles}
        modules={modules}
        canManage={canManage}
        isProjectAdmin={isProjectAdmin}
        viewerToken={viewerToken}
      />
    </ProjectStoreProvider>
  );
}
