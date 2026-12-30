"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

export async function createProjectAction(
  workspaceId: string, 
  name: string, 
  slug: string, 
  description?: string,
  isHackathonMode?: boolean,
  deadline?: string
) {
  const cookieStore = await cookies();
  const sessionToken = 
    cookieStore.get("next-auth.session-token")?.value || 
    cookieStore.get("__Secure-next-auth.session-token")?.value;
    
  const apiUrl = process.env.API_URL || 'http://localhost:4000';
  
  const res = await fetch(`${apiUrl}/api/workspaces/${workspaceId}/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
    },
    body: JSON.stringify({ name, slug, description, isHackathonMode, deadline }),
  });

  const data = await res.json();

  if (!res.ok || !data.success) {
    console.error(`API Error:`, data);
    throw new Error(data.error?.message || "Failed to create project");
  }

  revalidatePath(`/workspaces/${workspaceId}`);
  revalidatePath(`/workspaces/${workspaceId}/projects`);
  return data.data;
}

export async function getProjectsAction(workspaceId: string) {
  const cookieStore = await cookies();
  const sessionToken = 
    cookieStore.get("next-auth.session-token")?.value || 
    cookieStore.get("__Secure-next-auth.session-token")?.value;
    
  const apiUrl = process.env.API_URL || 'http://localhost:4000';
  
  const res = await fetch(`${apiUrl}/api/workspaces/${workspaceId}/projects`, {
    method: "GET",
    headers: {
      ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
    },
  });

  if (!res.ok) {
    return [];
  }

  const data = await res.json();
  return data.success ? data.data : [];
}

export async function getProjectByIdAction(projectId: string, viewerToken?: string) {
  const cookieStore = await cookies();
  const sessionToken = 
    cookieStore.get("next-auth.session-token")?.value || 
    cookieStore.get("__Secure-next-auth.session-token")?.value;
    
  const apiUrl = process.env.API_URL || 'http://localhost:4000';
  
  const headers: any = {
    ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
  };
  
  if (viewerToken) {
    headers['x-viewer-token'] = viewerToken;
  }
  
  const res = await fetch(`${apiUrl}/api/projects/${projectId}`, {
    method: "GET",
    headers,
  });

  if (!res.ok) {
    return null;
  }

  const data = await res.json();
  return data.success ? data.data : null;
}

export async function updateProjectAiSettingsAction(
  projectId: string,
  aiAssistEnabled: boolean
): Promise<
  | { success: true; data: { id: string; aiAssistEnabled: boolean } }
  | { success: false; error: string; status: number }
> {
  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get("next-auth.session-token")?.value ||
    cookieStore.get("__Secure-next-auth.session-token")?.value;

  const apiUrl = (process.env.API_URL || "http://localhost:4000").replace(/\/+$/, "");

  try {
    const res = await fetch(
      `${apiUrl}/api/projects/${encodeURIComponent(projectId)}/ai-settings`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
        },
        body: JSON.stringify({ aiAssistEnabled }),
      }
    );

    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      return {
        success: false,
        error: json?.error?.message || json?.message || "Failed to update AI settings",
        status: res.status,
      };
    }

    revalidatePath(`/projects/${encodeURIComponent(projectId)}/settings`);
    revalidatePath(`/projects/${encodeURIComponent(projectId)}/onboarding`);
    return {
      success: true,
      data: (json?.data ?? json) as { id: string; aiAssistEnabled: boolean },
    };
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

