"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

const getHeaders = async (viewerToken?: string) => {
  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get("next-auth.session-token")?.value ||
    cookieStore.get("__Secure-next-auth.session-token")?.value;

  return {
    "Content-Type": "application/json",
    ...(sessionToken && { Authorization: `Bearer ${sessionToken}` }),
    ...(viewerToken && { "x-viewer-token": viewerToken }),
  };
};

const getApiUrl = () => process.env.API_URL || "http://localhost:4000";

export type AdrFetchErrorKind = "unauthorized" | "not_found" | "error";

export interface AdrFetchResult<T> {
  ok: boolean;
  data: T | null;
  errorKind?: AdrFetchErrorKind;
  status?: number;
  message?: string;
}

function classifyError(status: number, message?: string): AdrFetchErrorKind {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 404 || (message && /adr not found/i.test(message))) return "not_found";
  return "error";
}

export async function createAdrAction(
  projectId: string,
  data: {
    title: string;
    context: string;
    decision: string;
    alternatives?: string;
    consequences?: string;
  }
) {
  const res = await fetch(`${getApiUrl()}/api/projects/${projectId}/adrs`, {
    method: "POST",
    headers: await getHeaders(),
    body: JSON.stringify(data),
  });

  const resData = await res.json();
  if (!res.ok || !resData.success) {
    throw new Error(resData.error?.message || "Failed to create ADR");
  }

  revalidatePath(`/projects/${projectId}/adrs`);
  return resData.data;
}

export async function updateAdrStatusAction(
  projectId: string,
  adrId: string,
  status: string
) {
  const res = await fetch(`${getApiUrl()}/api/projects/${projectId}/adrs/${adrId}/status`, {
    method: "PATCH",
    headers: await getHeaders(),
    body: JSON.stringify({ status }),
  });

  const resData = await res.json();
  if (!res.ok || !resData.success) {
    throw new Error(resData.error?.message || "Failed to update ADR status");
  }

  revalidatePath(`/projects/${projectId}/adrs`);
  revalidatePath(`/projects/${projectId}/adrs/${adrId}`);
  return resData.data;
}

export async function supersedeAdrAction(
  projectId: string,
  oldAdrId: string,
  replacementAdrId: string
) {
  const res = await fetch(`${getApiUrl()}/api/projects/${projectId}/adrs/${oldAdrId}/supersede`, {
    method: "POST",
    headers: await getHeaders(),
    body: JSON.stringify({ replacementAdrId }),
  });

  const resData = await res.json();
  if (!res.ok || !resData.success) {
    throw new Error(resData.error?.message || "Failed to supersede ADR");
  }

  revalidatePath(`/projects/${projectId}/adrs`);
  revalidatePath(`/projects/${projectId}/adrs/${oldAdrId}`);
  revalidatePath(`/projects/${projectId}/adrs/${replacementAdrId}`);
  return resData.data;
}

export async function getAdrsSafeAction<T = unknown[]>(
  projectId: string,
  viewerToken?: string
): Promise<AdrFetchResult<T>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/projects/${projectId}/adrs`, {
      headers: await getHeaders(viewerToken),
      cache: "no-store",
    });

    const resData = await res.json().catch(() => ({}));
    if (!res.ok || !resData.success) {
      const msg = resData?.error?.message || resData?.error;
      return {
        ok: false,
        data: null,
        status: res.status,
        errorKind: classifyError(res.status, msg),
        message: msg,
      };
    }

    return { ok: true, data: resData.data as T };
  } catch {
    return {
      ok: false,
      data: null,
      errorKind: "error",
    };
  }
}

export async function getAdrSafeAction<T = unknown>(
  projectId: string,
  adrId: string,
  viewerToken?: string
): Promise<AdrFetchResult<T>> {
  try {
    const res = await fetch(`${getApiUrl()}/api/projects/${projectId}/adrs/${adrId}`, {
      headers: await getHeaders(viewerToken),
      cache: "no-store",
    });

    const resData = await res.json().catch(() => ({}));
    if (!res.ok || !resData.success) {
      const msg = resData?.error?.message || resData?.error;
      return {
        ok: false,
        data: null,
        status: res.status,
        errorKind: classifyError(res.status, msg),
        message: msg,
      };
    }

    return { ok: true, data: resData.data as T };
  } catch {
    return {
      ok: false,
      data: null,
      errorKind: "error",
    };
  }
}

export async function getAdrsAction(projectId: string) {
  const result = await getAdrsSafeAction(projectId);
  if (!result.ok) {
    throw new Error(result.message || "Failed to fetch ADRs");
  }
  return result.data;
}

export async function getAdrAction(projectId: string, adrId: string) {
  const result = await getAdrSafeAction(projectId, adrId);
  if (!result.ok) {
    throw new Error(result.message || "Failed to fetch ADR");
  }
  return result.data;
}
