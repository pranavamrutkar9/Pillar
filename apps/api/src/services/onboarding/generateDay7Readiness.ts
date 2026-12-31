import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../db/client.js';
import { aiService } from '../ai.service.js';
import type { ClaimedOnboardingJob } from './dispatch/generationQueue.js';
import type { GenerationResultPayload } from './dispatch/finalize.js';
import {
  startOfUtcDay,
  type StructuredProviderLike,
} from './generateDay0Brief.js';
import {
  buildReadinessContext,
  type ReadinessContext,
  type ReadinessGapItem,
  type ReadinessHighlightItem,
} from './builders/readinessContext.builder.js';
import {
  logRedactionCounts,
  mergeRedactionCounts,
  sanitizeTextForPrompt,
  UNTRUSTED_DATA_SYSTEM_GUARD,
  type RedactionCounts,
} from './evidence/promptSanitizer.js';
import { cleanLanguageText } from './hydration/aiOutputHydrator.js';
import type { OnboardingActivityLevel } from './evidence/readinessRules.js';

export const DAY7_DAILY_LLM_CAP = 10;
export const DAY7_OVERALL_BUDGET_MS = 60_000;

export const LEAD_DISCLAIMER =
  'Onboarding signals summarize project activity and approximate engagement; they are not a performance evaluation.';

export const BANNED_WORDING_REGEX =
  /understood|mastered|expert|ready for|performance|evaluat|score|rating/i;

export const day7AiOutputSchema = z.object({
  joiner: z.object({
    headline: z.string().max(140),
    exploredSummary: z.string().max(300),
    nextSteps: z.array(z.string().max(220)).max(3),
    ownershipRationale: z
      .object({
        issueId: z.string().max(120),
        whyFit: z.string().max(300),
        successCriteria: z.string().max(300),
      })
      .nullable()
      .optional(),
  }),
  lead: z.object({
    executiveSummary: z.string().max(300),
    strengths: z.array(z.string().max(220)).max(3),
    blindSpots: z.array(z.string().max(220)).max(3),
    checkInPrompts: z.array(z.string().max(220)).max(3),
  }),
});

export type Day7AiOutput = z.infer<typeof day7AiOutputSchema>;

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
  schemaVersion: 1;
  activityLevel: OnboardingActivityLevel;
  rule: string;
  coverageScore: number | null;
  tierCounts: {
    viewed: number;
    practiced: number;
    demonstrated: number;
  };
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
  schemaVersion: 1;
  activityLevel: OnboardingActivityLevel;
  rule: string;
  coverageScore: number | null;
  tierCounts: {
    viewed: number;
    practiced: number;
    demonstrated: number;
  };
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

export interface Day7MetricsSnapshot {
  schemaVersion: 1;
  tierCounts: {
    viewed: number;
    practiced: number;
    demonstrated: number;
  };
  coverageScore: number | null;
  activityLevel: OnboardingActivityLevel;
  gapCounts: {
    modules: number;
    adrs: number;
    rfcs: number;
  };
}

export interface GenerateDay7Deps {
  provider?: StructuredProviderLike;
  now?: () => Date;
  onPromptBuilt?: (system: string, userJson: string) => void;
}

const DAY7_SYSTEM_PROMPT = `You write neutral, factual Day 7 onboarding activity summaries for a software project member and their lead.
${UNTRUSTED_DATA_SYSTEM_GUARD}

Privacy constraint: DATA contains NO human names, emails, usernames, or list of opened items — only aggregate counts, coverage percent, gap titles, and one ownership issue candidate.
Wording constraint: NEVER use the words "understood", "mastered", "expert", "ready for", "performance", "evaluate", "evaluation", "score", or "rating". Describe observable activity only.

Return strictly valid JSON with this exact shape:
{
  "joiner": {
    "headline": string,
    "exploredSummary": string,
    "nextSteps": string[],
    "ownershipRationale": { "issueId": string, "whyFit": string, "successCriteria": string } | null
  },
  "lead": {
    "executiveSummary": string,
    "strengths": string[],
    "blindSpots": string[],
    "checkInPrompts": string[]
  }
}`;

export function guardWording(
  candidate: string | null | undefined,
  fallback: string,
  maxLength: number = 300
): string {
  const cleaned = cleanLanguageText(candidate, maxLength);
  if (!cleaned) return fallback;
  if (BANNED_WORDING_REGEX.test(cleaned)) return fallback;
  return cleaned;
}

export function guardWordingList(
  candidates: readonly string[] | null | undefined,
  fallbackList: readonly string[],
  maxItems: number = 3,
  maxLength: number = 220
): string[] {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return [...fallbackList].slice(0, maxItems);
  }
  const out: string[] = [];
  for (let i = 0; i < candidates.length && out.length < maxItems; i++) {
    const fb = fallbackList[i] ?? fallbackList[0];
    const cleaned = cleanLanguageText(candidates[i], maxLength);
    if (cleaned && !BANNED_WORDING_REGEX.test(cleaned)) {
      out.push(cleaned);
    } else if (fb) {
      out.push(fb);
    }
  }
  return out.length > 0 ? out : [...fallbackList].slice(0, maxItems);
}

function buildMetricsSnapshot(context: ReadinessContext): Day7MetricsSnapshot {
  return {
    schemaVersion: 1,
    tierCounts: { ...context.analysis.tierCounts },
    coverageScore: context.evaluation.coverageScore,
    activityLevel: context.evaluation.activityLevel,
    gapCounts: {
      modules: context.analysis.dimensions.modules.gapIds.length,
      adrs: context.analysis.dimensions.adrs.gapIds.length,
      rfcs: context.analysis.dimensions.rfcs.gapIds.length,
    },
  };
}

function buildDeterministicOwnership(
  context: ReadinessContext
): SuggestedOwnershipIssueDto | null {
  const iss = context.suggestedOwnershipIssue;
  if (!iss) return null;
  return {
    issueId: iss.id,
    sequenceId: iss.sequenceId,
    title: iss.title,
    priority: iss.priority,
    estimate: iss.estimate,
    moduleName: iss.moduleName,
    href: iss.href,
    reason: iss.reason,
    whyFit: iss.moduleName
      ? `Open, unblocked issue in the ${iss.moduleName} module.`
      : 'Open, unassigned, and unblocked project issue.',
    successCriteria: 'Confirm scope with teammates, implement the fix, and open a linked PR.',
  };
}

export function buildDeterministicDay7Content(context: ReadinessContext): {
  joinerContent: Day7JoinerContent;
  leadContent: Day7LeadContent;
  metricsSnapshot: Day7MetricsSnapshot;
} {
  const { tierCounts } = context.analysis;
  const { activityLevel, coverageScore, rule } = context.evaluation;
  const totalGaps =
    context.gaps.modules.length + context.gaps.adrs.length + context.gaps.rfcs.length;

  const fallbackNextSteps: string[] = [];
  if (context.gaps.modules.length > 0) {
    fallbackNextSteps.push(`Open module ${context.gaps.modules[0].title} to review its scope.`);
  }
  if (context.gaps.adrs.length > 0) {
    fallbackNextSteps.push(`Review ADR "${context.gaps.adrs[0].title}" for design context.`);
  }
  if (context.suggestedOwnershipIssue) {
    fallbackNextSteps.push(
      `Consider claiming #${context.suggestedOwnershipIssue.sequenceId} as a first ownership task.`
    );
  }
  if (fallbackNextSteps.length === 0) {
    fallbackNextSteps.push('Continue picking up open issues aligned with your module.');
  }

  const fallbackStrengths: string[] = [];
  if (tierCounts.demonstrated > 0) {
    fallbackStrengths.push(
      `Recorded ${tierCounts.demonstrated} project contribution${
        tierCounts.demonstrated === 1 ? '' : 's'
      } in the first week.`
    );
  }
  if (tierCounts.practiced > 0) {
    fallbackStrengths.push(
      `Recorded ${tierCounts.practiced} write action${
        tierCounts.practiced === 1 ? '' : 's'
      } on issues or RFCs.`
    );
  }
  if (tierCounts.viewed > 0) {
    fallbackStrengths.push(
      `Opened ${tierCounts.viewed} project item${tierCounts.viewed === 1 ? '' : 's'} during the window.`
    );
  }
  if (fallbackStrengths.length === 0) {
    fallbackStrengths.push('No recorded project activity yet in this window.');
  }

  const fallbackBlindSpots: string[] = [];
  if (context.gaps.modules.length > 0) {
    fallbackBlindSpots.push(
      `${context.gaps.modules.length} module${
        context.gaps.modules.length === 1 ? '' : 's'
      } with no recorded activity yet.`
    );
  }
  if (context.gaps.adrs.length > 0) {
    fallbackBlindSpots.push(
      `${context.gaps.adrs.length} accepted ADR${
        context.gaps.adrs.length === 1 ? '' : 's'
      } not yet touched.`
    );
  }
  if (context.gaps.rfcs.length > 0) {
    fallbackBlindSpots.push(
      `${context.gaps.rfcs.length} active RFC${
        context.gaps.rfcs.length === 1 ? '' : 's'
      } not yet touched.`
    );
  }
  if (fallbackBlindSpots.length === 0) {
    fallbackBlindSpots.push('No major unvisited areas detected in current project lists.');
  }

  const fallbackPrompts: string[] = [
    'Which part of the codebase feels clearest and which area needs a walkthrough?',
    totalGaps > 0
      ? 'Should we prioritize any of the unvisited modules, ADRs, or RFCs next week?'
      : 'What scope feels comfortable for a first ownership task?',
  ];

  const headline =
    tierCounts.viewed + tierCounts.practiced + tierCounts.demonstrated === 0
      ? 'Day 7 onboarding activity snapshot'
      : `First-week summary: ${tierCounts.viewed} opened, ${tierCounts.practiced} worked on, ${tierCounts.demonstrated} contributed`;

  const exploredSummary =
    coverageScore === null
      ? 'This project does not yet have enough modules, ADRs, RFCs, or issues to compute coverage.'
      : `Weighted coverage is ${coverageScore}% across tracked project areas. ${rule}`;

  const executiveSummary =
    coverageScore === null
      ? `Insufficient project baseline for coverage calculation. ${rule}`
      : `First-week activity spans ${coverageScore}% of tracked project areas. ${rule}`;

  const ownership = buildDeterministicOwnership(context);

  const joinerContent: Day7JoinerContent = {
    schemaVersion: 1,
    activityLevel,
    rule,
    coverageScore,
    tierCounts: { ...tierCounts },
    headline,
    exploredSummary,
    nextSteps: fallbackNextSteps.slice(0, 3),
    exploredHighlights: context.exploredHighlights,
    gaps: context.gaps,
    suggestedOwnershipIssue: ownership,
  };

  // Privacy invariant: leadContent NEVER includes exploredHighlights or any opened entity id/title
  const leadContent: Day7LeadContent = {
    schemaVersion: 1,
    activityLevel,
    rule,
    coverageScore,
    tierCounts: { ...tierCounts },
    executiveSummary,
    strengths: fallbackStrengths.slice(0, 3),
    blindSpots: fallbackBlindSpots.slice(0, 3),
    checkInPrompts: fallbackPrompts.slice(0, 3),
    gaps: context.gaps,
    suggestedOwnershipIssue: ownership,
    disclaimer: LEAD_DISCLAIMER,
  };

  return {
    joinerContent,
    leadContent,
    metricsSnapshot: buildMetricsSnapshot(context),
  };
}

/**
 * Builds sanitized DATA payload for Day 7 LLM call.
 * Privacy invariant: NO names, NO emails, NO usernames, NO list of opened items.
 */
export function buildDay7PromptPayload(context: ReadinessContext): {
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
    activityLevel: context.evaluation.activityLevel,
    rule: context.evaluation.rule,
    coveragePercent: context.evaluation.coverageScore,
    tierCounts: context.analysis.tierCounts,
    gaps: {
      modules: context.gaps.modules.map((g) => ({ id: g.id, title: san(g.title, 100) })),
      adrs: context.gaps.adrs.map((g) => ({ id: g.id, title: san(g.title, 120) })),
      rfcs: context.gaps.rfcs.map((g) => ({ id: g.id, title: san(g.title, 120) })),
    },
    ownershipCandidate: context.suggestedOwnershipIssue
      ? {
          issueId: context.suggestedOwnershipIssue.id,
          priority: context.suggestedOwnershipIssue.priority,
          estimate: context.suggestedOwnershipIssue.estimate,
          moduleName: context.suggestedOwnershipIssue.moduleName
            ? san(context.suggestedOwnershipIssue.moduleName, 80)
            : null,
          title: san(context.suggestedOwnershipIssue.title, 140),
        }
      : null,
  };

  logRedactionCounts(`day7:${context.project.id}`, counts);
  return { userJson: `DATA:\n${JSON.stringify(data)}`, counts };
}

export function hydrateDay7Content(
  context: ReadinessContext,
  ai: Day7AiOutput
): {
  joinerContent: Day7JoinerContent;
  leadContent: Day7LeadContent;
  metricsSnapshot: Day7MetricsSnapshot;
} {
  const fallback = buildDeterministicDay7Content(context);

  let ownership = fallback.joinerContent.suggestedOwnershipIssue;
  if (
    ownership &&
    ai.joiner.ownershipRationale &&
    ai.joiner.ownershipRationale.issueId === ownership.issueId
  ) {
    ownership = {
      ...ownership,
      whyFit: guardWording(ai.joiner.ownershipRationale.whyFit, ownership.whyFit, 300),
      successCriteria: guardWording(
        ai.joiner.ownershipRationale.successCriteria,
        ownership.successCriteria,
        300
      ),
    };
  }

  return {
    joinerContent: {
      ...fallback.joinerContent,
      headline: guardWording(ai.joiner.headline, fallback.joinerContent.headline, 140),
      exploredSummary: guardWording(
        ai.joiner.exploredSummary,
        fallback.joinerContent.exploredSummary,
        300
      ),
      nextSteps: guardWordingList(
        ai.joiner.nextSteps,
        fallback.joinerContent.nextSteps,
        3,
        220
      ),
      suggestedOwnershipIssue: ownership,
    },
    leadContent: {
      ...fallback.leadContent,
      executiveSummary: guardWording(
        ai.lead.executiveSummary,
        fallback.leadContent.executiveSummary,
        300
      ),
      strengths: guardWordingList(
        ai.lead.strengths,
        fallback.leadContent.strengths,
        3,
        220
      ),
      blindSpots: guardWordingList(
        ai.lead.blindSpots,
        fallback.leadContent.blindSpots,
        3,
        220
      ),
      checkInPrompts: guardWordingList(
        ai.lead.checkInPrompts,
        fallback.leadContent.checkInPrompts,
        3,
        220
      ),
      suggestedOwnershipIssue: ownership,
      disclaimer: LEAD_DISCLAIMER,
    },
    metricsSnapshot: fallback.metricsSnapshot,
  };
}

/**
 * Generates hydrated Day 7 joiner + lead onboarding summaries.
 * - Never opens a DB transaction around LLM calls.
 * - Respects project aiAssistEnabled switch & daily cap of 10 non-fallback reports/UTC day.
 * - Empty/INSUFFICIENT_EVIDENCE members produce a READY deterministic summary, never FAILED.
 */
export async function generateDay7Readiness(
  job: Pick<ClaimedOnboardingJob, 'projectId' | 'userId' | 'payload'>,
  deps: GenerateDay7Deps = {}
): Promise<GenerationResultPayload> {
  const provider = deps.provider ?? aiService;
  const now = deps.now ? deps.now() : new Date();
  const isManualPreview = Boolean(
    job.payload &&
      typeof job.payload === 'object' &&
      (job.payload as { isManualPreview?: unknown }).isManualPreview === true
  );

  const context = await buildReadinessContext(job.projectId, job.userId, {
    now,
    isManualPreview,
  });

  const makePayload = (
    built: {
      joinerContent: Day7JoinerContent;
      leadContent: Day7LeadContent;
      metricsSnapshot: Day7MetricsSnapshot;
    },
    generationModel: string,
    usedFallback: boolean
  ): GenerationResultPayload => ({
    content: built.joinerContent as unknown as Prisma.InputJsonValue,
    joinerContent: built.joinerContent as unknown as Prisma.InputJsonValue,
    leadContent: built.leadContent as unknown as Prisma.InputJsonValue,
    metricsSnapshot: built.metricsSnapshot as unknown as Prisma.InputJsonValue,
    activityLevel: context.evaluation.activityLevel,
    coverageScore: context.evaluation.coverageScore,
    generationModel,
    usedFallback,
  });

  if (!context.project.aiAssistEnabled) {
    return makePayload(
      buildDeterministicDay7Content(context),
      'deterministic-ai-disabled',
      true
    );
  }

  const totalActivity =
    context.analysis.tierCounts.viewed +
    context.analysis.tierCounts.practiced +
    context.analysis.tierCounts.demonstrated;
  if (totalActivity === 0) {
    return makePayload(
      buildDeterministicDay7Content(context),
      'deterministic-empty',
      false
    );
  }

  const utcDayStart = startOfUtcDay(now);
  const generatedToday = await prisma.onboardingReadinessReport.count({
    where: {
      projectId: job.projectId,
      usedFallback: false,
      generatedAt: { gte: utcDayStart },
    },
  });

  if (generatedToday >= DAY7_DAILY_LLM_CAP) {
    return makePayload(
      buildDeterministicDay7Content(context),
      'deterministic-cap-fallback',
      true
    );
  }

  const { userJson } = buildDay7PromptPayload(context);
  deps.onPromptBuilt?.(DAY7_SYSTEM_PROMPT, userJson);

  try {
    const aiResult = await provider.callStructured({
      system: DAY7_SYSTEM_PROMPT,
      userJson,
      zodSchema: day7AiOutputSchema,
      maxOutputTokens: 1500,
      signal: AbortSignal.timeout(DAY7_OVERALL_BUDGET_MS),
    });

    const hydrated = hydrateDay7Content(context, aiResult.data);
    return makePayload(hydrated, `${aiResult.provider}:${aiResult.model}`, false);
  } catch (err) {
    const errName = err instanceof Error ? err.name : 'Error';
    console.warn(
      `[Day7Readiness] Falling back deterministically projectId=${job.projectId} userId=${job.userId} reason=${errName}`
    );
    return makePayload(
      buildDeterministicDay7Content(context),
      'deterministic-fallback',
      true
    );
  }
}
