import { getAdrsSafeAction } from "../../../../../actions/adrActions";
import { getProjectByIdAction } from "../../../../../actions/projectActions";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../lib/auth";
import ClientAdrsPage from "../../../../../components/ClientAdrsPage";
import {
  AdrProjectContext,
  AdrRouteFeedback,
  AdrSummary,
  canUserManageAdrs,
} from "../../../../../components/AdrShared";

export const metadata = {
  title: "ADRs | Pillar",
};

interface SessionLike {
  user?: { id?: string; email?: string | null; name?: string | null };
}

export default async function AdrsPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ viewerToken?: string }>;
}) {
  const { projectId } = await props.params;
  const { viewerToken } = await props.searchParams;
  const session = (await getServerSession(authOptions)) as SessionLike | null;

  const project = (await getProjectByIdAction(
    projectId,
    viewerToken
  )) as AdrProjectContext | null;
  if (!project) notFound();

  const isViewer = !!viewerToken && !session?.user;
  const adrsResult = await getAdrsSafeAction<AdrSummary[]>(projectId, viewerToken);

  if (!adrsResult.ok || !adrsResult.data) {
    const kind =
      isViewer || adrsResult.errorKind === "unauthorized"
        ? "unauthorized"
        : "error";
    return (
      <AdrRouteFeedback
        kind={kind}
        backHref={`/projects/${projectId}/issues`}
        backLabel="Back to Issues"
      />
    );
  }

  const canManage = canUserManageAdrs(project, session?.user, isViewer);

  return (
    <ClientAdrsPage
      project={project}
      initialAdrs={adrsResult.data}
      canManage={canManage}
      currentUsername={session?.user?.name || null}
    />
  );
}
