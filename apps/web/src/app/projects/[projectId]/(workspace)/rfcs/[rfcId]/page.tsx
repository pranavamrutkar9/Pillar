import { getRfcSafeAction } from "../../../../../../actions/rfcActions";
import { getProjectByIdAction } from "../../../../../../actions/projectActions";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../../lib/auth";
import ClientRfcDetail from "../../../../../../components/ClientRfcDetail";
import ExplorationBeacon from "../../../../../../components/onboarding/ExplorationBeacon";
import {
  canUserManageRfcs,
  RfcDetailRecord,
  RfcProjectContext,
  RfcRouteFeedback,
} from "../../../../../../components/RfcShared";

export const metadata = {
  title: "Request for Comments | Pillar",
};

interface SessionLike {
  user?: { id?: string; email?: string | null; name?: string | null };
}

export default async function RfcDetailPage(props: {
  params: Promise<{ projectId: string; rfcId: string }>;
  searchParams: Promise<{ viewerToken?: string }>;
}) {
  const { projectId, rfcId } = await props.params;
  const { viewerToken } = await props.searchParams;
  const session = (await getServerSession(authOptions)) as SessionLike | null;

  const project = (await getProjectByIdAction(
    projectId,
    viewerToken
  )) as RfcProjectContext | null;
  if (!project) notFound();

  const isViewer = !!viewerToken && !session?.user;
  const rfcResult = await getRfcSafeAction<RfcDetailRecord>(
    projectId,
    rfcId,
    viewerToken
  );

  if (!rfcResult.ok || !rfcResult.data) {
    if (rfcResult.errorKind === "not_found") {
      notFound();
    }

    const kind =
      isViewer || rfcResult.errorKind === "unauthorized"
        ? "unauthorized"
        : "error";

    return (
      <RfcRouteFeedback
        kind={kind}
        backHref={`/projects/${projectId}/rfcs`}
        backLabel="Back to RFCs"
      />
    );
  }

  const canManage = canUserManageRfcs(project, session?.user, isViewer);

  return (
    <>
      {!isViewer && session?.user && (
        <ExplorationBeacon
          projectId={projectId}
          entityType="RFC"
          entityId={rfcResult.data.id}
        />
      )}
      <ClientRfcDetail
        project={project}
        rfc={rfcResult.data}
        canManage={canManage}
        currentUserId={session?.user?.id || null}
      />
    </>
  );
}
