import { getAdrSafeAction, getAdrsSafeAction } from "../../../../../../actions/adrActions";
import { getProjectByIdAction } from "../../../../../../actions/projectActions";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../../../lib/auth";
import ClientAdrDetail from "../../../../../../components/ClientAdrDetail";
import ExplorationBeacon from "../../../../../../components/onboarding/ExplorationBeacon";
import {
  AdrDetailRecord,
  AdrProjectContext,
  AdrRouteFeedback,
  AdrSummary,
  canUserManageAdrs,
} from "../../../../../../components/AdrShared";

export const metadata = {
  title: "Architecture Decision Record | Pillar",
};

interface SessionLike {
  user?: { id?: string; email?: string | null; name?: string | null };
}

export default async function AdrDetailPage(props: {
  params: Promise<{ projectId: string; adrId: string }>;
  searchParams: Promise<{ viewerToken?: string }>;
}) {
  const { projectId, adrId } = await props.params;
  const { viewerToken } = await props.searchParams;
  const session = (await getServerSession(authOptions)) as SessionLike | null;

  const project = (await getProjectByIdAction(
    projectId,
    viewerToken
  )) as AdrProjectContext | null;
  if (!project) notFound();

  const isViewer = !!viewerToken && !session?.user;

  const [adrResult, allAdrsResult] = await Promise.all([
    getAdrSafeAction<AdrDetailRecord>(projectId, adrId, viewerToken),
    getAdrsSafeAction<AdrSummary[]>(projectId, viewerToken),
  ]);

  if (!adrResult.ok || !adrResult.data) {
    if (adrResult.errorKind === "not_found") {
      notFound();
    }

    const kind =
      isViewer || adrResult.errorKind === "unauthorized"
        ? "unauthorized"
        : "error";

    return (
      <AdrRouteFeedback
        kind={kind}
        backHref={`/projects/${projectId}/adrs`}
        backLabel="Back to ADRs"
      />
    );
  }

  const canManage = canUserManageAdrs(project, session?.user, isViewer);

  return (
    <>
      {!isViewer && session?.user && (
        <ExplorationBeacon
          projectId={projectId}
          entityType="ADR"
          entityId={adrResult.data.id}
        />
      )}
      <ClientAdrDetail
        project={project}
        adr={adrResult.data}
        allAdrs={allAdrsResult.ok && allAdrsResult.data ? allAdrsResult.data : []}
        canManage={canManage}
      />
    </>
  );
}
