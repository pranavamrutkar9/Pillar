import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import ClientBreakdownFlow from "@/components/breakdown/ClientBreakdownFlow";
import PillarLogo from "@/components/PillarLogo";
import { ArrowLeft, Building2 } from "lucide-react";

export async function generateMetadata(props: { params: Promise<{ workspaceId: string }> }) {
  const params = await props.params;
  return {
    title: `PRD Studio | Pillar`,
    description: "Transform specifications into structured project backlogs with AI.",
  };
}

async function getWorkspace(workspaceId: string, sessionToken: string | undefined) {
  const apiUrl = process.env.API_URL || 'http://localhost:4000';
  try {
    const res = await fetch(`${apiUrl}/api/workspaces/${workspaceId}`, {
      headers: { ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }) },
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      return data.data;
    } else if (res.status === 404 || res.status === 403) {
      return null;
    }
  } catch (err) {
    console.error("Failed to fetch workspace:", err);
  }
  return null;
}

export default async function PrdPage(props: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await props.params;
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/auth");
  }

  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get("next-auth.session-token")?.value ||
    cookieStore.get("__Secure-next-auth.session-token")?.value;

  const workspace = await getWorkspace(workspaceId, sessionToken);

  if (!workspace) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background text-foreground p-6 transition-colors">
        <div className="w-full max-w-md p-6 rounded-2xl border border-border bg-card shadow-lg flex flex-col items-center text-center">
          <PillarLogo href="/workspaces" size={26} className="mb-4" />
          <div className="w-10 h-10 rounded-full border border-border bg-muted/50 flex items-center justify-center text-muted-foreground mb-3">
            <Building2 className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-foreground mb-1">Workspace Not Found</h1>
          <p className="text-xs text-muted-foreground mb-6 max-w-xs">
            This workspace might have been deleted, or you do not have permission to view it.
          </p>
          <Link
            href="/workspaces"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Workspaces</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 items-center bg-background text-foreground min-h-screen transition-colors">
      <ClientBreakdownFlow
        workspaceId={workspaceId}
        workspace={workspace}
        sessionUser={session.user}
        sessionToken={sessionToken}
      />
    </div>
  );
}
