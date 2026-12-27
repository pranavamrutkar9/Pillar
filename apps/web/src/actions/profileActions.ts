"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import type {
  ProjectPrivacyRecord,
  ProjectPrivacyUpdatePayload,
  ProjectShowcasePolicy,
  UserMeRecord,
} from "../lib/profilePrivacy";
import { isValidProjectSlugFormat, normalizeProjectSlug } from "../lib/projectSlug";

export type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; status: number };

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

export async function getMe(): Promise<ActionResult<UserMeRecord>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/users/me`, {
      method: "GET",
      headers: await getAuthHeaders(),
      cache: "no-store",
    });
    return parseApiResponse<UserMeRecord>(res, "Failed to load profile");
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function updateMe(payload: {
  name?: string;
  avatarUrl?: string | null;
}): Promise<ActionResult<UserMeRecord>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/users/me`, {
      method: "PATCH",
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const result = await parseApiResponse<UserMeRecord>(res, "Failed to update profile");
    if (result.success) {
      revalidatePath("/settings/profile");
      if (result.data.username && result.data.isProfilePublic) {
        revalidatePath(`/${result.data.username}`);
      }
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function claimHandle(username: string): Promise<ActionResult<UserMeRecord>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/users/me/handle`, {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ username }),
    });
    const result = await parseApiResponse<UserMeRecord>(res, "Failed to claim handle");
    if (result.success) {
      revalidatePath("/settings/profile");
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function renameHandle(username: string): Promise<ActionResult<UserMeRecord>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/users/me/handle`, {
      method: "PATCH",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ username }),
    });
    const result = await parseApiResponse<UserMeRecord>(res, "Failed to rename handle");
    if (result.success) {
      revalidatePath("/settings/profile");
      if (result.data.username) {
        revalidatePath(`/${result.data.username}`);
      }
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function setProfileVisibility(
  isProfilePublic: boolean
): Promise<ActionResult<UserMeRecord>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/users/me/profile-visibility`, {
      method: "PATCH",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ isProfilePublic }),
    });
    const result = await parseApiResponse<UserMeRecord>(
      res,
      "Failed to update profile visibility"
    );
    if (result.success) {
      revalidatePath("/settings/profile");
      if (result.data.username) {
        revalidatePath(`/${result.data.username}`);
      }
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function getPrivacy(): Promise<ActionResult<ProjectPrivacyRecord[]>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/users/me/privacy`, {
      method: "GET",
      headers: await getAuthHeaders(),
      cache: "no-store",
    });
    return parseApiResponse<ProjectPrivacyRecord[]>(
      res,
      "Failed to load project privacy settings"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function savePrivacy(
  projectId: string,
  payload: ProjectPrivacyUpdatePayload
): Promise<ActionResult<ProjectPrivacyUpdatePayload & { projectId: string }>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/users/me/privacy/${projectId}`, {
      method: "PUT",
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const result = await parseApiResponse<ProjectPrivacyUpdatePayload & { projectId: string }>(
      res,
      "Failed to save project privacy settings"
    );
    if (result.success) {
      revalidatePath("/settings/profile");
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function setShowcasePolicy(
  workspaceId: string,
  projectId: string,
  showcasePolicy: ProjectShowcasePolicy,
  affectedSlugs: Array<string | null | undefined> = []
): Promise<
  ActionResult<{
    id: string;
    showcasePolicy: ProjectShowcasePolicy;
    isShowcasePublic?: boolean;
    cachePurged?: boolean;
  }>
> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/workspaces/${workspaceId}/projects/${projectId}/showcase-policy`,
      {
        method: "PUT",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ showcasePolicy }),
      }
    );
    const result = await parseApiResponse<{
      id: string;
      showcasePolicy: ProjectShowcasePolicy;
      isShowcasePublic?: boolean;
      cachePurged?: boolean;
    }>(res, "Failed to update showcase policy");
    if (result.success) {
      for (const raw of affectedSlugs) {
        if (typeof raw !== "string") continue;
        const normalized = normalizeProjectSlug(raw);
        if (isValidProjectSlugFormat(normalized)) {
          revalidateTag(`showcase:${normalized}`, { expire: 0 });
          revalidatePath(`/projects/${normalized}`);
        }
      }
      revalidatePath(`/projects/${projectId}/settings`);
      revalidatePath("/settings/profile");
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function setTechStack(
  projectId: string,
  techStack: string[],
  affectedSlugs: Array<string | null | undefined> = []
): Promise<ActionResult<{ id: string; techStack: string[] }>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/projects/${projectId}/tech-stack`, {
      method: "PUT",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ techStack }),
    });
    const result = await parseApiResponse<{ id: string; techStack: string[] }>(
      res,
      "Failed to update tech stack"
    );
    if (result.success) {
      for (const raw of affectedSlugs) {
        if (typeof raw !== "string") continue;
        const normalized = normalizeProjectSlug(raw);
        if (isValidProjectSlugFormat(normalized)) {
          revalidateTag(`showcase:${normalized}`, { expire: 0 });
          revalidatePath(`/projects/${normalized}`);
        }
      }
      revalidatePath(`/projects/${projectId}/settings`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function assignModuleOwner(
  projectId: string,
  moduleId: string,
  ownerId: string | null
): Promise<
  ActionResult<{
    id: string;
    projectId: string;
    name: string;
    description: string | null;
    ownerId: string | null;
  }>
> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${projectId}/modules/${moduleId}/owner`,
      {
        method: "PUT",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ ownerId }),
      }
    );
    const result = await parseApiResponse<{
      id: string;
      projectId: string;
      name: string;
      description: string | null;
      ownerId: string | null;
    }>(res, "Failed to assign module owner");
    if (result.success) {
      revalidatePath(`/projects/${projectId}/modules/${moduleId}`);
      revalidatePath(`/projects/${projectId}/modules`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}
