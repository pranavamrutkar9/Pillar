import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { WorkspacesDirectory } from "@/components/WorkspacesDirectory";

export const metadata = {
  title: "Workspaces | Pillar",
  description: "Workspace selection and directory for Pillar teams.",
};

async function getWorkspaces(sessionToken?: string) {
  const apiUrl = process.env.API_URL || 'http://localhost:4000';
  
  try {
    const res = await fetch(`${apiUrl}/api/workspaces`, {
      headers: {
        ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
      },
      cache: "no-store",
    });
    
    if (res.ok) {
      const json = await res.json();
      return { data: json.data || [], error: null };
    } else {
      const text = await res.text().catch(() => '');
      console.error(`Failed to fetch workspaces: ${res.status} ${res.statusText}`, text);
      return { data: [], error: `Server returned ${res.status}: ${res.statusText || "Unable to load workspaces"}` };
    }
  } catch (err: any) {
    console.error("Failed to fetch workspaces exception:", err);
    return { data: [], error: err.message || "Failed to connect to workspace service" };
  }
}

async function getPendingInvites(sessionToken?: string) {
  const apiUrl = process.env.API_URL || 'http://localhost:4000';
  
  try {
    const res = await fetch(`${apiUrl}/api/invites/pending`, {
      headers: {
        ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
      },
      cache: "no-store",
    });
    
    if (res.ok) {
      const json = await res.json();
      return { data: json.data || [], error: null };
    }
  } catch (err) {
    console.error("Failed to fetch pending invites:", err);
  }
  return { data: [], error: null };
}

export default async function WorkspacesPage() {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    redirect("/auth");
  }

  const cookieStore = await cookies();
  const sessionToken = 
    cookieStore.get("next-auth.session-token")?.value || 
    cookieStore.get("__Secure-next-auth.session-token")?.value;

  const [workspacesRes, pendingInvitesRes] = await Promise.all([
    getWorkspaces(sessionToken),
    getPendingInvites(sessionToken)
  ]);

  return (
    <WorkspacesDirectory
      workspaces={workspacesRes.data}
      pendingInvites={pendingInvitesRes.data}
      sessionUser={session.user}
      sessionToken={sessionToken}
      error={workspacesRes.error}
    />
  );
}
