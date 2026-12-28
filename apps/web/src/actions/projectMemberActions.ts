"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import type { ActionResult } from "./profileActions";

export type ProjectMemberRole = "ADMIN" | "MEMBER" | "VIEWER";

export interface ProjectMemberUserSummary {
  id: string;
  name: string | null;
  username: string | null;
  email: string | null;
  avatarUrl: string | null;
}

export interface ProjectMemberListItem {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectMemberRole;
  joinedAt: string;
  assignedModuleId: string | null;
  leadId: string | null;
  onboardingEnabled: boolean;
  user: ProjectMemberUserSummary;
  assignedModule: { id: string; name: string } | null;
  lead: ProjectMemberUserSummary | null;
}

const getApiUrl = () => (process.env.API_URL || "http://localhost:4000").replace(/\/+$/, "");

async function getAuthHeaders() {
  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get("next-auth.session-token")?.value ||
    cookieStore.get("__Secure-next-auth.session-token")?.value;

  return {
    "Content-Type": "application/json",
    ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
  };
}

async function parseApiResponse<T>(
  res: Response,
  fallbackMessage: string
): Promise<ActionResult<T>> {
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const message =
      json?.error?.message ||
      (typeof json?.error === "string" ? json.error : null) ||
      json?.message ||
      fallbackMessage;
    return { success: false, error: message, status: res.status };
  }
  return { success: true, data: (json?.data ?? json) as T };
}

export async function getProjectMembersAction(
  projectId: string
): Promise<ActionResult<ProjectMemberListItem[]>> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/members`,
      {
        method: "GET",
        headers: await getAuthHeaders(),
        cache: "no-store",
      }
    );
    return parseApiResponse<ProjectMemberListItem[]>(
      res,
      "Failed to load project members"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function addProjectMemberAction(
  projectId: string,
  payload: {
    userId: string;
    role?: ProjectMemberRole;
    assignedModuleId?: string | null;
    leadId?: string | null;
    onboardingEnabled?: boolean;
  }
): Promise<ActionResult<ProjectMemberListItem>> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/members`,
      {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    const result = await parseApiResponse<ProjectMemberListItem>(
      res,
      "Failed to add project member"
    );
    if (result.success) {
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/settings`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function updateProjectMemberAction(
  projectId: string,
  userId: string,
  payload: {
    role?: ProjectMemberRole;
    assignedModuleId?: string | null;
    leadId?: string | null;
  }
): Promise<ActionResult<ProjectMemberListItem>> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    const result = await parseApiResponse<ProjectMemberListItem>(
      res,
      "Failed to update project member"
    );
    if (result.success) {
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/settings`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function removeProjectMemberAction(
  projectId: string,
  userId: string
): Promise<ActionResult<{ projectId: string; userId: string; removed: boolean }>> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        headers: await getAuthHeaders(),
      }
    );
    const result = await parseApiResponse<{
      projectId: string;
      userId: string;
      removed: boolean;
    }>(res, "Failed to remove project member");
    if (result.success) {
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/settings`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}
