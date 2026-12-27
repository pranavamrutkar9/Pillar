import { getRfcsSafeAction } from "../../../../../actions/rfcActions";
import { getProjectByIdAction } from "../../../../../actions/projectActions";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../lib/auth";
import ClientRfcsPage from "../../../../../components/ClientRfcsPage";
import {
  canUserManageRfcs,
  RfcProjectContext,
  RfcRouteFeedback,
  RfcSummary,
} from "../../../../../components/RfcShared";

export const metadata = {
  title: "RFCs | Pillar",
};

interface SessionLike {
  user?: { id?: string; email?: string | null; name?: string | null };
}

export default async function RfcsPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ viewerToken?: string }>;
}) {
  const { projectId } = await props.params;
  const { viewerToken } = await props.searchParams;
  const session = (await getServerSession(authOptions)) as SessionLike | null;

  const project = (await getProjectByIdAction(
    projectId,
    viewerToken
  )) as RfcProjectContext | null;
  if (!project) notFound();

  const isViewer = !!viewerToken && !session?.user;
  const rfcsResult = await getRfcsSafeAction<RfcSummary[]>(projectId, viewerToken);

  if (!rfcsResult.ok || !rfcsResult.data) {
    const kind =
      isViewer || rfcsResult.errorKind === "unauthorized"
        ? "unauthorized"
        : "error";
    return (
      <RfcRouteFeedback
        kind={kind}
        backHref={`/projects/${projectId}/issues`}
        backLabel="Back to Issues"
      />
    );
  }

  const canManage = canUserManageRfcs(project, session?.user, isViewer);

  return (
    <ClientRfcsPage
      project={project}
      initialRfcs={rfcsResult.data}
      canManage={canManage}
      currentUsername={session?.user?.name || null}
    />
  );
}
