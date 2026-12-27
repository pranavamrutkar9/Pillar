import { getModulesAction } from "../../../../../actions/moduleActions";
import { getProjectByIdAction } from "../../../../../actions/projectActions";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../lib/auth";
import ClientModulesPage from "../../../../../components/ClientModulesPage";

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

export default async function ModulesPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ viewerToken?: string }>;
}) {
  const { projectId } = await props.params;
  const { viewerToken } = await props.searchParams;
  const session = (await getServerSession(authOptions)) as SessionLike | null;

  const [project, modules] = await Promise.all([
    getProjectByIdAction(projectId, viewerToken) as Promise<ProjectWithMembers | null>,
    getModulesAction(projectId, viewerToken),
  ]);

  if (!project) notFound();

  const isViewer = !!viewerToken && !session?.user;
  const canManage = canUserManageModules(project, session, isViewer);

  return (
    <ClientModulesPage
      project={project}
      initialModules={modules}
      canManage={canManage}
      viewerToken={viewerToken}
    />
  );
}
