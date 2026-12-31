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

export type IssueGotchasState = "NONE" | "AVAILABLE" | "STALE" | "CAPPED" | "DISABLED";

export interface IssueContextWhyItem {
  id: string;
  type: "ADR" | "RFC" | "PR";
  title: string;
  status: string;
  linkSource: "LINKED" | "SUGGESTED";
  reason: string;
  href: string | null;
  externalUrl: string | null;
}

export interface IssueContextWhoItem {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  role: string;
  reasons: string[];
  score: number;
}

export interface IssueContextEvidenceItem {
  sourceId: string;
  sourceType: string;
  label: string;
  text: string;
  href: string | null;
  hasCautionKeyword: boolean;
  occurredAt: string;
}

export interface IssueContextGotchaItem {
  sourceId: string;
  sourceType: string;
  sourceLabel: string;
  href: string | null;
  title: string;
  detail: string;
  severity: "LOW" | "MEDIUM" | "HIGH";
}

export interface IssueContextDto {
  issueId: string;
  projectId: string;
  sequenceId: number;
  aiAssistEnabled: boolean;
  whyItExists: IssueContextWhyItem[];
  whoToAsk: IssueContextWhoItem[];
  evidenceHash: string;
  gotchas: {
    state: IssueGotchasState;
    items?: IssueContextGotchaItem[];
    evidencePreview: IssueContextEvidenceItem[];
    generatedAt?: string;
    usedFallback?: boolean;
  };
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

export async function getIssueContext(
  projectId: string,
  issueId: string
): Promise<OnboardingActionResult<IssueContextDto>> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/issues/${encodeURIComponent(issueId)}/context`,
      {
        method: "GET",
        headers: await getAuthHeaders(),
        cache: "no-store",
      }
    );
    return parseApiResponse<IssueContextDto>(
      res,
      "Failed to load issue context"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function refreshIssueGotchas(
  projectId: string,
  issueId: string
): Promise<
  OnboardingActionResult<{
    state: IssueGotchasState;
    items: IssueContextGotchaItem[];
    evidencePreview: IssueContextEvidenceItem[];
    generatedAt: string;
    usedFallback: boolean;
    evidenceHash: string;
  }>
> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/issues/${encodeURIComponent(issueId)}/context/gotchas`,
      {
        method: "POST",
        headers: await getAuthHeaders(),
      }
    );
    return parseApiResponse(res, "Failed to summarize gotchas");
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export type OnboardingEntityType = "ISSUE" | "ADR" | "RFC" | "MODULE";

export async function recordExplorationView(
  projectId: string,
  entityType: OnboardingEntityType,
  entityId: string
): Promise<void> {
  try {
    await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/telemetry`,
      {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ entityType, entityId }),
      }
    );
  } catch {
    // Telemetry is fire-and-forget; swallow network errors.
  }
}

export type OnboardingActivityLevel =
  | "INSUFFICIENT_EVIDENCE"
  | "EARLY_ACTIVITY"
  | "GROWING_ACTIVITY"
  | "ACTIVE_CONTRIBUTOR";

export interface ReadinessGapItem {
  id: string;
  type: "MODULE" | "ADR" | "RFC";
  title: string;
  href: string;
}

export interface ReadinessHighlightItem {
  entityId: string;
  entityType: OnboardingEntityType;
  title: string;
  href: string;
  viewDate: string;
}

export interface SuggestedOwnershipIssueDto {
  issueId: string;
  sequenceId: number;
  title: string;
  priority: string;
  estimate: number | null;
  moduleName: string | null;
  href: string;
  reason: string;
  whyFit: string;
  successCriteria: string;
}

export interface Day7JoinerContent {
  schemaVersion: number;
  activityLevel: OnboardingActivityLevel;
  rule: string;
  coverageScore: number | null;
  tierCounts: { viewed: number; practiced: number; demonstrated: number };
  headline: string;
  exploredSummary: string;
  nextSteps: string[];
  exploredHighlights: {
    modules: ReadinessHighlightItem[];
    adrs: ReadinessHighlightItem[];
    rfcs: ReadinessHighlightItem[];
    issues: ReadinessHighlightItem[];
  };
  gaps: {
    modules: ReadinessGapItem[];
    adrs: ReadinessGapItem[];
    rfcs: ReadinessGapItem[];
  };
  suggestedOwnershipIssue: SuggestedOwnershipIssueDto | null;
}

export interface Day7LeadContent {
  schemaVersion: number;
  activityLevel: OnboardingActivityLevel;
  rule: string;
  coverageScore: number | null;
  tierCounts: { viewed: number; practiced: number; demonstrated: number };
  executiveSummary: string;
  strengths: string[];
  blindSpots: string[];
  checkInPrompts: string[];
  gaps: {
    modules: ReadinessGapItem[];
    adrs: ReadinessGapItem[];
    rfcs: ReadinessGapItem[];
  };
  suggestedOwnershipIssue: SuggestedOwnershipIssueDto | null;
  disclaimer: string;
}

export type ReadinessResponseDto =
  | {
      viewerRole: "JOINER";
      report: {
        status: OnboardingArtifactStatus | "NOT_STARTED";
        dayNumber: number;
        dueAt: string;
        version: number | null;
        usedFallback: boolean;
        generatedAt: string | null;
        error: string | null;
        joinerContent: Day7JoinerContent | null;
      };
    }
  | {
      viewerRole: "LEAD";
      report: {
        status: OnboardingArtifactStatus | "NOT_STARTED";
        dayNumber: number;
        dueAt: string;
        version: number | null;
        usedFallback: boolean;
        generatedAt: string | null;
        error: string | null;
        resolvedLeadId: string | null;
        leadContent: Day7LeadContent | null;
      };
    };

export interface OnboardingTeamRowDto {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  joinedAt: string;
  dayNumber: number;
  status: OnboardingArtifactStatus | "NOT_STARTED";
  activityLevel: string | null;
  coverageScore: number | null;
}

export async function getReadiness(
  projectId: string,
  userId?: string
): Promise<OnboardingActionResult<ReadinessResponseDto>> {
  try {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/readiness${query}`,
      {
        method: "GET",
        headers: await getAuthHeaders(),
        cache: "no-store",
      }
    );
    return parseApiResponse<ReadinessResponseDto>(
      res,
      "Failed to load Day 7 onboarding summary"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function generateReadiness(
  projectId: string,
  userId?: string
): Promise<OnboardingActionResult<{ status: OnboardingArtifactStatus; version: number }>> {
  try {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/readiness/generate${query}`,
      {
        method: "POST",
        headers: await getAuthHeaders(),
      }
    );
    const result = await parseApiResponse<{
      status: OnboardingArtifactStatus;
      version: number;
    }>(res, "Failed to refresh Day 7 onboarding summary");
    if (result.success) {
      revalidatePath(`/projects/${encodeURIComponent(projectId)}/onboarding`);
    }
    return result;
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}

export async function getOnboardingTeam(
  projectId: string
): Promise<OnboardingActionResult<{ members: OnboardingTeamRowDto[] }>> {
  try {
    const res = await fetch(
      `${getApiUrl()}/api/projects/${encodeURIComponent(projectId)}/onboarding/team`,
      {
        method: "GET",
        headers: await getAuthHeaders(),
        cache: "no-store",
      }
    );
    return parseApiResponse<{ members: OnboardingTeamRowDto[] }>(
      res,
      "Failed to load onboarding team"
    );
  } catch {
    return { success: false, error: "Unable to reach the server.", status: 503 };
  }
}
