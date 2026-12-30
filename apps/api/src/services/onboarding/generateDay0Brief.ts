import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../db/client.js';
import { aiService, type StructuredCallInput, type StructuredCallResult } from '../ai.service.js';
import type { ClaimedOnboardingJob } from './dispatch/generationQueue.js';
import type { GenerationResultPayload } from './dispatch/finalize.js';
import {
  buildAdrHref,
  buildDay0Context,
  type Day0BriefContent,
  type Day0Context,
} from './builders/day0Context.builder.js';
import {
  buildBoundedDataBlock,
  logRedactionCounts,
  mergeRedactionCounts,
  sanitizeTextForPrompt,
  UNTRUSTED_DATA_SYSTEM_GUARD,
  type RedactionCounts,
} from './evidence/promptSanitizer.js';
import {
  buildIssueHref,
  cleanLanguageList,
  cleanLanguageText,
  whitelistAndHydrate,
} from './hydration/aiOutputHydrator.js';

export const DAY0_DAILY_LLM_CAP = 10;
export const DAY0_OVERALL_BUDGET_MS = 60_000;

export const day0AiOutputSchema = z.object({
  overviewSummary: z.string().max(300).nullable().optional(),
  whyItExists: z.array(z.string().max(300)).max(5).optional(),
  topDecisions: z
    .array(
      z.object({
        adrId: z.string().max(120),
        impactSummary: z.string().max(300),
      })
    )
    .max(5)
    .optional(),
  whoToTalkTo: z
    .array(
      z.object({
        userId: z.string().max(120),
        suggestedTopic: z.string().max(300),
      })
    )
    .max(5)
    .optional(),
  healthSummary: z.string().max(300).nullable().optional(),
  starterIssues: z
    .array(
      z.object({
        issueId: z.string().max(120),
        whySafe: z.string().max(300),
        whatYouWillLearn: z.string().max(300),
      })
    )
    .max(5)
    .optional(),
});

export type Day0AiOutput = z.infer<typeof day0AiOutputSchema>;

export interface StructuredProviderLike {
  callStructured<T>(input: StructuredCallInput<T>): Promise<StructuredCallResult<T>>;
}

export interface GenerateDay0BriefDeps {
  provider?: StructuredProviderLike;
  now?: () => Date;
  onPromptBuilt?: (system: string, userJson: string) => void;
}

const DAY0_SYSTEM_PROMPT = `You are generating concise onboarding prose for a developer joining a software project.
${UNTRUSTED_DATA_SYSTEM_GUARD}

Privacy constraint: DATA contains NO human names, emails, or usernames — only userId and role.
Do not invent names, titles, statuses, priorities, estimates, or URLs.

Return ONLY valid JSON with this exact shape (omit or leave empty arrays if DATA lacks items):
{
  "overviewSummary": string | null,
  "whyItExists": string[],
  "topDecisions": [{ "adrId": string, "impactSummary": string }],
  "whoToTalkTo": [{ "userId": string, "suggestedTopic": string }],
  "healthSummary": string | null,
  "starterIssues": [{ "issueId": string, "whySafe": string, "whatYouWillLearn": string }]
}`;

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function buildDeterministicHealthSummary(context: Day0Context): string {
  const { blocked, urgentBugs, stale, failingPRs, openIssues } = context.currentState.counts;
  const alerts: string[] = [];
  if (blocked > 0) alerts.push(`${blocked} blocked`);
  if (urgentBugs > 0) alerts.push(`${urgentBugs} urgent/high`);
  if (stale > 0) alerts.push(`${stale} stale`);
  if (failingPRs > 0) alerts.push(`${failingPRs} failing CI PR${failingPRs === 1 ? '' : 's'}`);

  if (alerts.length === 0) {
    return openIssues === 0
      ? 'No open issues or active alerts right now.'
      : `${openIssues} open issue${openIssues === 1 ? '' : 's'} and no blocked, urgent, stale, or failing-CI alerts.`;
  }
  return `Active attention signals: ${alerts.join(', ')}.`;
}

export function buildDeterministicFallbackContent(context: Day0Context): Day0BriefContent {
  const overviewSummary =
    context.project.showcaseSummary ||
    context.project.description ||
    `${context.project.name} project onboarding brief.`;

  const whyItExists: string[] = [];
  if (context.project.description) {
    whyItExists.push(cleanLanguageText(context.project.description, 240)!);
  } else if (context.project.showcaseSummary) {
    whyItExists.push(cleanLanguageText(context.project.showcaseSummary, 240)!);
  }

  return {
    schemaVersion: 1,
    projectOverview: {
      name: context.project.name,
      description: context.project.description,
      techStack: context.project.techStack,
      showcaseSummary: context.project.showcaseSummary,
      summary: cleanLanguageText(overviewSummary, 400),
      whyItExists,
    },
    topDecisions: context.topDecisions.map((adr) => ({
      adrId: adr.id,
      title: adr.title,
      status: adr.status,
      href: buildAdrHref(context.project.id, adr.id),
      relevanceReason: adr.relevanceReason,
      impactSummary:
        cleanLanguageText(adr.decision, 240) ?? 'Review this accepted decision for context.',
    })),
    whoToTalkTo: context.whoToTalkTo.map((c) => ({
      userId: c.userId,
      displayName: c.displayName,
      username: c.username,
      avatarUrl: c.avatarUrl,
      role: c.role,
      reasons: c.reasons,
      suggestedTopic: c.ownsAssignedModule
        ? 'Walk through the assigned module layout and current priorities.'
        : 'Recent changes and conventions in this project.',
    })),
    currentState: {
      healthSummary: buildDeterministicHealthSummary(context),
      blocked: context.currentState.blocked,
      urgentBugs: context.currentState.urgentBugs,
      stale: context.currentState.stale,
      failingPRs: context.currentState.failingPRs,
    },
    starterIssues: context.starterIssues.map((iss) => ({
      issueId: iss.id,
      sequenceId: iss.sequenceId,
      title: iss.title,
      priority: iss.priority,
      estimate: iss.estimate,
      moduleName: iss.moduleName,
      href: buildIssueHref(context.project.id, iss.sequenceId),
      whySafe: 'Open, unassigned, and has no open blockers.',
      whatYouWillLearn: iss.moduleName
        ? `How work flows through the ${iss.moduleName} module.`
        : 'Project issue workflow and codebase conventions.',
    })),
  };
}

/**
 * Builds sanitized, bounded DATA JSON containing NO names, emails, or usernames.
 * Users appear strictly as { userId, role, reasons }.
 */
export function buildDay0PromptPayload(context: Day0Context): {
  userJson: string;
  counts: RedactionCounts;
} {
  const counts: RedactionCounts = {
    secretsRedacted: 0,
    emailsRedacted: 0,
    phonesRedacted: 0,
  };

  const san = (val: string | null | undefined, maxChars: number): string => {
    const res = sanitizeTextForPrompt(val, maxChars);
    mergeRedactionCounts(counts, res.counts);
    return res.text;
  };

  const data = {
    projectOverview: {
      name: san(context.project.name, 120),
      description: context.project.description ? san(context.project.description, 1000) : null,
      techStack: context.project.techStack.slice(0, 20).map((t) => san(t, 40)),
      showcaseSummary: context.project.showcaseSummary
        ? san(context.project.showcaseSummary, 500)
        : null,
    },
    assignedModule: context.assignedModule
      ? {
          name: san(context.assignedModule.name, 120),
          description: context.assignedModule.description
            ? san(context.assignedModule.description, 500)
            : null,
        }
      : null,
    adrs: context.topDecisions.map((adr) => ({
      adrId: adr.id,
      status: adr.status,
      relevanceReason: adr.relevanceReason,
      context: san(adr.context, 450),
      decision: san(adr.decision, 450),
      consequences: adr.consequences ? san(adr.consequences, 300) : null,
    })),
    // Privacy rule: NO names, emails, or usernames sent to LLM
    contributors: context.whoToTalkTo.map((c) => ({
      userId: c.userId,
      role: c.role,
      ownsAssignedModule: c.ownsAssignedModule,
      recentContributionCount: c.recentContributionCount,
      reasons: c.reasons.map((r) => san(r, 120)),
    })),
    currentStateCounts: context.currentState.counts,
    currentStateSummaries: {
      blocked: context.currentState.blocked.map((i) => ({
        issueId: i.issueId,
        priority: i.priority,
        detail: i.detail,
        summary: san(i.title, 120),
      })),
      urgentBugs: context.currentState.urgentBugs.map((i) => ({
        issueId: i.issueId,
        priority: i.priority,
        detail: i.detail,
        summary: san(i.title, 120),
      })),
      stale: context.currentState.stale.map((i) => ({
        issueId: i.issueId,
        detail: i.detail,
        summary: san(i.title, 120),
      })),
      failingPRs: context.currentState.failingPRs.map((pr) => ({
        prId: pr.prId,
        summary: san(pr.title, 120),
      })),
    },
    starterIssues: context.starterIssues.map((iss) => ({
      issueId: iss.id,
      priority: iss.priority,
      estimate: iss.estimate,
      moduleName: iss.moduleName ? san(iss.moduleName, 80) : null,
      summary: san(iss.title, 140),
      description: san(iss.descriptionText, 400),
    })),
  };

  logRedactionCounts(`day0:${context.project.id}`, counts);
  return { userJson: buildBoundedDataBlock(data), counts };
}

export function hydrateDay0Content(
  context: Day0Context,
  ai: Day0AiOutput
): Day0BriefContent {
  const fallback = buildDeterministicFallbackContent(context);

  const hydratedDecisions = whitelistAndHydrate({
    items: ai.topDecisions,
    candidates: context.topDecisions,
    getCandidateId: (c) => c.id,
    getItemId: (item) => item.adrId,
    limit: 5,
    hydrate: (candidate, item) => ({
      adrId: candidate.id,
      title: candidate.title,
      status: candidate.status,
      href: buildAdrHref(context.project.id, candidate.id),
      relevanceReason: candidate.relevanceReason,
      impactSummary:
        cleanLanguageText(item.impactSummary, 300) ??
        cleanLanguageText(candidate.decision, 240) ??
        'Review this accepted decision for context.',
    }),
  });

  const hydratedContributors = whitelistAndHydrate({
    items: ai.whoToTalkTo,
    candidates: context.whoToTalkTo,
    getCandidateId: (c) => c.userId,
    getItemId: (item) => item.userId,
    limit: 4,
    hydrate: (candidate, item) => ({
      userId: candidate.userId,
      displayName: candidate.displayName,
      username: candidate.username,
      avatarUrl: candidate.avatarUrl,
      role: candidate.role,
      reasons: candidate.reasons,
      suggestedTopic:
        cleanLanguageText(item.suggestedTopic, 240) ??
        'Recent changes and conventions in this project.',
    }),
  });

  const hydratedStarters = whitelistAndHydrate({
    items: ai.starterIssues,
    candidates: context.starterIssues,
    getCandidateId: (c) => c.id,
    getItemId: (item) => item.issueId,
    limit: 3,
    hydrate: (candidate, item) => ({
      issueId: candidate.id,
      sequenceId: candidate.sequenceId,
      title: candidate.title,
      priority: candidate.priority,
      estimate: candidate.estimate,
      moduleName: candidate.moduleName,
      href: buildIssueHref(context.project.id, candidate.sequenceId),
      whySafe:
        cleanLanguageText(item.whySafe, 260) ??
        'Open, unassigned, and has no open blockers.',
      whatYouWillLearn:
        cleanLanguageText(item.whatYouWillLearn, 260) ??
        'Project issue workflow and codebase conventions.',
    }),
  });

  return {
    schemaVersion: 1,
    projectOverview: {
      name: context.project.name,
      description: context.project.description,
      techStack: context.project.techStack,
      showcaseSummary: context.project.showcaseSummary,
      summary: cleanLanguageText(ai.overviewSummary, 300) ?? fallback.projectOverview.summary,
      whyItExists:
        ai.whyItExists && ai.whyItExists.length > 0
          ? cleanLanguageList(ai.whyItExists, 5, 300)
          : fallback.projectOverview.whyItExists,
    },
    // Always preserve deterministic candidates if AI omitted them
    topDecisions: hydratedDecisions.length > 0 ? hydratedDecisions : fallback.topDecisions,
    whoToTalkTo: hydratedContributors.length > 0 ? hydratedContributors : fallback.whoToTalkTo,
    currentState: {
      healthSummary:
        cleanLanguageText(ai.healthSummary, 300) ?? fallback.currentState.healthSummary,
      blocked: context.currentState.blocked,
      urgentBugs: context.currentState.urgentBugs,
      stale: context.currentState.stale,
      failingPRs: context.currentState.failingPRs,
    },
    starterIssues: hydratedStarters.length > 0 ? hydratedStarters : fallback.starterIssues,
  };
}

function buildSourceSnapshot(context: Day0Context, redactionCounts?: RedactionCounts) {
  return {
    schemaVersion: 1,
    assignedModuleId: context.assignedModule?.id ?? null,
    adrIds: context.topDecisions.map((a) => a.id),
    contributorUserIds: context.whoToTalkTo.map((c) => c.userId),
    starterIssueIds: context.starterIssues.map((i) => i.id),
    counts: context.currentState.counts,
    ...(redactionCounts ? { redactionCounts } : {}),
  };
}

/**
 * Generates a hydrated Day 0 Brief payload for `finalizeJob`.
 * - Never opens a DB transaction around LLM calls.
 * - Checks per-project daily cap (10 non-fallback briefs per UTC day).
 * - Skips LLM when project has zero substantive evidence (returns deterministic READY brief).
 * - Falls back deterministically (usedFallback: true) if cap is hit, LLM throws, or 60s budget expires.
 */
export async function generateDay0Brief(
  job: Pick<ClaimedOnboardingJob, 'projectId' | 'userId'>,
  deps: GenerateDay0BriefDeps = {}
): Promise<GenerationResultPayload> {
  const provider = deps.provider ?? aiService;
  const now = deps.now ? deps.now() : new Date();

  const member = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: {
        projectId: job.projectId,
        userId: job.userId,
      },
    },
    select: {
      assignedModuleId: true,
    },
  });

  const context = await buildDay0Context(
    job.projectId,
    job.userId,
    member?.assignedModuleId ?? null,
    now
  );

  // Project-level AI off switch: never call provider when disabled
  if (!context.project.aiAssistEnabled) {
    return {
      content: buildDeterministicFallbackContent(context) as unknown as Prisma.InputJsonValue,
      sourceSnapshot: buildSourceSnapshot(context) as unknown as Prisma.InputJsonValue,
      generationModel: 'deterministic-ai-disabled',
      usedFallback: true,
      notificationTitle: `Day 0 Brief ready for ${context.project.name}`,
      notificationBody: 'Your project onboarding brief is ready (deterministic summary).',
    };
  }

  // Partial-evidence rule: zero substantive evidence -> skip LLM completely
  if (!context.hasSubstantiveEvidence) {
    return {
      content: buildDeterministicFallbackContent(context) as unknown as Prisma.InputJsonValue,
      sourceSnapshot: buildSourceSnapshot(context) as unknown as Prisma.InputJsonValue,
      generationModel: 'deterministic-empty',
      usedFallback: false,
      notificationTitle: `Day 0 Brief ready for ${context.project.name}`,
      notificationBody: 'Your project overview and current state snapshot are ready.',
    };
  }

  // Per-project daily cap on non-fallback LLM generations (UTC day)
  const utcDayStart = startOfUtcDay(now);
  const generatedToday = await prisma.onboardingBrief.count({
    where: {
      projectId: job.projectId,
      usedFallback: false,
      generatedAt: { gte: utcDayStart },
    },
  });

  if (generatedToday >= DAY0_DAILY_LLM_CAP) {
    console.log(
      `[Day0Brief] Daily cap reached projectId=${job.projectId} count=${generatedToday} cap=${DAY0_DAILY_LLM_CAP}`
    );
    return {
      content: buildDeterministicFallbackContent(context) as unknown as Prisma.InputJsonValue,
      sourceSnapshot: buildSourceSnapshot(context) as unknown as Prisma.InputJsonValue,
      generationModel: 'deterministic-cap-fallback',
      usedFallback: true,
      notificationTitle: `Day 0 Brief ready for ${context.project.name}`,
      notificationBody: 'Your project onboarding brief is ready (deterministic summary).',
    };
  }

  const { userJson, counts } = buildDay0PromptPayload(context);
  deps.onPromptBuilt?.(DAY0_SYSTEM_PROMPT, userJson);

  try {
    const aiResult = await provider.callStructured({
      system: DAY0_SYSTEM_PROMPT,
      userJson,
      zodSchema: day0AiOutputSchema,
      maxOutputTokens: 1500,
      signal: AbortSignal.timeout(DAY0_OVERALL_BUDGET_MS),
    });

    const hydrated = hydrateDay0Content(context, aiResult.data);
    return {
      content: hydrated as unknown as Prisma.InputJsonValue,
      sourceSnapshot: buildSourceSnapshot(context, counts) as unknown as Prisma.InputJsonValue,
      generationModel: `${aiResult.provider}:${aiResult.model}`,
      usedFallback: false,
      notificationTitle: `Day 0 Brief ready for ${context.project.name}`,
      notificationBody: 'Your personalized Day 0 onboarding brief is ready to review.',
    };
  } catch (err) {
    const errName = err instanceof Error ? err.name : 'Error';
    console.warn(`[Day0Brief] Falling back deterministically projectId=${job.projectId} reason=${errName}`);
    return {
      content: buildDeterministicFallbackContent(context) as unknown as Prisma.InputJsonValue,
      sourceSnapshot: buildSourceSnapshot(context, counts) as unknown as Prisma.InputJsonValue,
      generationModel: 'deterministic-fallback',
      usedFallback: true,
      notificationTitle: `Day 0 Brief ready for ${context.project.name}`,
      notificationBody: 'Your project onboarding brief is ready (deterministic summary).',
    };
  }
}
