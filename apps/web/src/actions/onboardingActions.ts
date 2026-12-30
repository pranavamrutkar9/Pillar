"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

export type OnboardingArtifactStatus =
  | "PENDING"
  | "GENERATING"
  | "READY"
  | "FAILED"
  | "ARCHIVED";

export interface Day0BriefCurrentStateIssueItem {
  issueId: string;
  sequenceId: number;
  title: string;
  priority: string;
  href: string;
  detail: string;
}

export interface Day0BriefFailingPrItem {
  prId: string;
  number: number;
  title: string;
  url: string | null;
}

export interface Day0BriefContent {
  schemaVersion: number;
  projectOverview: {
    name: string;
    description: string | null;
    techStack: string[];
    showcaseSummary: string | null;
    summary: string | null;
    whyItExists: string[];
  };
  topDecisions: Array<{
    adrId: string;
    title: string;
    status: string;
    href: string;
    relevanceReason: string;
    impactSummary: string;
  }>;
  whoToTalkTo: Array<{
    userId: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
    role: string;
    reasons: string[];
    suggestedTopic: string;
  }>;
  currentState: {
    healthSummary: string | null;
    blocked: Day0BriefCurrentStateIssueItem[];
    urgentBugs: Day0BriefCurrentStateIssueItem[];
    stale: Day0BriefCurrentStateIssueItem[];
    failingPRs: Day0BriefFailingPrItem[];
  };
  starterIssues: Array<{
    issueId: string;
    sequenceId: number;
    title: string;
    priority: string;
    estimate: number | null;
    moduleName: string | null;
    href: string;
    whySafe: string;
    whatYouWillLearn: string;
  }>;
}

export interface BriefDto {
  status: OnboardingArtifactStatus;
  version: number;
  usedFallback: boolean;
  generatedAt: string | null;
  dismissedAt: string | null;
  error: string | null;
  content: Day0BriefContent | null;
  assignedModuleId: string | null;
}

export type OnboardingActionResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: string;
      status: number;
      code?: string;
      reason?: string;
      retryAfterSeconds?: number;
    };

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
): Promise<OnboardingActionResult<T>> {
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const errObj = json?.error;
    const message =
      (typeof errObj === "object" && errObj?.message) ||
      (typeof errObj === "string" ? errObj : null) ||
      json?.message ||
      fallbackMessage;
    return {
      success: false,
      error: message,
      status: res.status,
      ...(typeof errObj === "object" && errObj?.code ? { code: String(errObj.code) } : {}),
      ...(typeof errObj === "object" && errObj?.reason ? { reason: String(errObj.reason) } : {}),
      ...(typeof errObj === "object" && typeof errObj?.retryAfterSeconds === "number"
        ? { retryAfterSeconds: errObj.retryAfterSeconds }
        : {}),
    };
  }
  return { success: true, data: (json?.data ?? json) as T };
}

export async function getBrief(
  projectId: string,
  userId?: string
): Promise<OnboardingActionResult<{ brief: BriefDto | null }>> {
  try {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/brief${query}`,
      {
        method: "GET",
        headers: await getAuthHeaders(),
        cache: "no-store",
      }
    );
    return parseApiResponse<{ brief: BriefDto | null }>(
      res,
      "Failed to load onboarding brief"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function generateBrief(
  projectId: string,
  userId?: string
): Promise<OnboardingActionResult<{ brief: BriefDto }>> {
  try {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/brief/generate${query}`,
      {
        method: "POST",
        headers: await getAuthHeaders(),
      }
    );
    const result = await parseApiResponse<{ brief: BriefDto }>(
      res,
      "Failed to generate onboarding brief"
    );
    if (result.success) {
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/onboarding`);
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/issues`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function dismissBrief(
  projectId: string
): Promise<OnboardingActionResult<{ dismissedAt: string }>> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/brief/dismiss`,
      {
        method: "POST",
        headers: await getAuthHeaders(),
      }
    );
    const result = await parseApiResponse<{ dismissedAt: string }>(
      res,
      "Failed to dismiss brief banner"
    );
    if (result.success) {
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/issues`);
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/onboarding`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function claimIssue(
  projectId: string,
  issueId: string
): Promise<
  OnboardingActionResult<{
    claimed: boolean;
    alreadyAssignedToYou: boolean;
    issue: { id: string; projectId: string; assigneeId: string | null };
  }>
> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/issues/${encodeURIComponent(issueId)}/claim`,
      {
        method: "POST",
        headers: await getAuthHeaders(),
      }
    );
    const result = await parseApiResponse<{
      claimed: boolean;
      alreadyAssignedToYou: boolean;
      issue: { id: string; projectId: string; assigneeId: string | null };
    }>(res, "Failed to claim issue");
    if (result.success) {
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/issues`);
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/onboarding`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}
