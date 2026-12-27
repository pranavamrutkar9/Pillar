"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import type { ActionResult } from "./profileActions";
import type { ProjectShowcasePolicy } from "../lib/profilePrivacy";
import { isValidProjectSlugFormat, normalizeProjectSlug } from "../lib/projectSlug";

export interface ShowcaseSettingsRecord {
  id: string;
  showcasePolicy: ProjectShowcasePolicy;
  showcaseSlug: string | null;
  isShowcasePublic: boolean;
  showcaseSummary: string | null;
  liveDemoUrl: string | null;
  showRepositoryLink: boolean;
  showTeam: boolean;
  showMilestones: boolean;
  showRoadmap: boolean;
  previousSlugs: string[];
  slugChangesRemaining: number;
  cachePurged?: boolean;
}

export interface ShowcaseSettingsUpdatePayload {
  isShowcasePublic?: boolean;
  showcaseSlug?: string;
  showcaseSummary?: string | null;
  liveDemoUrl?: string | null;
  showRepositoryLink?: boolean;
  showTeam?: boolean;
  showMilestones?: boolean;
  showRoadmap?: boolean;
}

export interface RenameShowcaseSlugResult {
  showcaseSlug: string;
  previousSlugs: string[];
  slugChangesRemaining: number;
  cachePurged?: boolean;
}

export interface ProjectMilestoneAdminRecord {
  id: string;
  title: string;
  shippedAt: string;
  shippedIssuesCount: number;
  isHidden: boolean;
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

function revalidateShowcaseSlugs(slugs: Array<string | null | undefined>) {
  const seen = new Set<string>();
  for (const raw of slugs) {
    if (typeof raw !== "string") continue;
    const normalized = normalizeProjectSlug(raw);
    if (!isValidProjectSlugFormat(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    revalidateTag(`showcase:${normalized}`, { expire: 0 });
    revalidatePath(`/projects/${normalized}`);
  }
}

export async function getShowcaseSettings(
  projectId: string
): Promise<ActionResult<ShowcaseSettingsRecord>> {
  const encodedProjectId = encodeURIComponent(projectId);
  try {
    const res = await fetch(`${getApiUrl()}/api/projects/${encodedProjectId}/showcase-settings`, {
      method: "GET",
      headers: await getAuthHeaders(),
      cache: "no-store",
    });
    return parseApiResponse<ShowcaseSettingsRecord>(
      res,
      "Failed to load project showcase settings"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function updateShowcaseSettings(
  projectId: string,
  payload: ShowcaseSettingsUpdatePayload
): Promise<ActionResult<ShowcaseSettingsRecord>> {
  const encodedProjectId = encodeURIComponent(projectId);
  try {
    const res = await fetch(`${getApiUrl()}/api/projects/${encodedProjectId}/showcase-settings`, {
      method: "PATCH",
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const result = await parseApiResponse<ShowcaseSettingsRecord>(
      res,
      "Failed to update showcase settings"
    );
    if (result.success) {
      revalidateShowcaseSlugs([
        result.data.showcaseSlug,
        ...(result.data.previousSlugs ?? []),
      ]);
      revalidatePath(`/projects/${encodedProjectId}/settings`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function renameShowcaseSlug(
  projectId: string,
  slug: string
): Promise<ActionResult<RenameShowcaseSlugResult>> {
  const encodedProjectId = encodeURIComponent(projectId);
  try {
    const res = await fetch(`${getApiUrl()}/api/projects/${encodedProjectId}/showcase-slug`, {
      method: "PATCH",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ slug }),
    });
    const result = await parseApiResponse<RenameShowcaseSlugResult>(
      res,
      "Failed to rename showcase slug"
    );
    if (result.success) {
      revalidateShowcaseSlugs([
        result.data.showcaseSlug,
        ...(result.data.previousSlugs ?? []),
      ]);
      revalidatePath(`/projects/${encodedProjectId}/settings`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function getProjectMilestones(
  projectId: string
): Promise<ActionResult<ProjectMilestoneAdminRecord[]>> {
  const encodedProjectId = encodeURIComponent(projectId);
  try {
    const res = await fetch(`${getApiUrl()}/api/projects/${encodedProjectId}/milestones`, {
      method: "GET",
      headers: await getAuthHeaders(),
      cache: "no-store",
    });
    return parseApiResponse<ProjectMilestoneAdminRecord[]>(
      res,
      "Failed to load project milestones"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function toggleMilestoneVisibility(
  projectId: string,
  milestoneId: string,
  isHidden: boolean
): Promise<ActionResult<ProjectMilestoneAdminRecord & { cachePurged?: boolean }>> {
  const encodedProjectId = encodeURIComponent(projectId);
  const encodedMilestoneId = encodeURIComponent(milestoneId);
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodedProjectId}/milestones/${encodedMilestoneId}`,
      {
        method: "PATCH",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ isHidden }),
      }
    );
    const result = await parseApiResponse<
      ProjectMilestoneAdminRecord & { cachePurged?: boolean }
    >(res, "Failed to update milestone visibility");
    if (result.success) {
      // API showcaseCacheService.invalidateProjectShowcases handles tag purge for all slugs.
      revalidatePath(`/projects/${encodedProjectId}/settings`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}
