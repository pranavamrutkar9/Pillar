import { z } from 'zod';
import { aiService } from '../ai.service.js';
import type { StructuredProviderLike } from './generateDay0Brief.js';
import type {
  EvidenceItem,
  EvidenceSourceType,
  IssueContextBuildResult,
} from './builders/issueContext.builder.js';
import {
  MAX_PROMPT_CHARS,
  UNTRUSTED_DATA_SYSTEM_GUARD,
} from './evidence/promptSanitizer.js';
import {
  cleanLanguageText,
  whitelistAndHydrate,
} from './hydration/aiOutputHydrator.js';

export const GOTCHAS_DAILY_LLM_CAP = 10;
export const GOTCHAS_OVERALL_BUDGET_MS = 25_000;

export const gotchaSeveritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type GotchaSeverity = z.infer<typeof gotchaSeveritySchema>;

export const gotchaAiOutputSchema = z.object({
  gotchas: z
    .array(
      z.object({
        sourceId: z.string().max(160),
        title: z.string().max(80),
        detail: z.string().max(300),
        severity: gotchaSeveritySchema,
      })
    )
    .max(5),
});

export type GotchaAiOutput = z.infer<typeof gotchaAiOutputSchema>;

export interface HydratedGotchaItem {
  sourceId: string;
  sourceType: EvidenceSourceType;
  sourceLabel: string;
  href: string | null;
  title: string;
  detail: string;
  severity: GotchaSeverity;
}

export interface GotchasCacheContent {
  schemaVersion: 1;
  items: HydratedGotchaItem[];
}

export interface GenerateGotchasResult {
  content: GotchasCacheContent;
  generationModel: string;
  usedFallback: boolean;
}

export interface GenerateGotchasDeps {
  provider?: StructuredProviderLike;
  onPromptBuilt?: (system: string, userJson: string) => void;
}

const GOTCHAS_SYSTEM_PROMPT = `You extract concrete engineering gotchas, pitfalls, constraints, or churn warnings for a software issue from historical project records.
${UNTRUSTED_DATA_SYSTEM_GUARD}

Privacy constraint: DATA contains NO human names, emails, or usernames. Do not invent names, URLs, or source IDs.
Return strictly valid JSON with this exact shape:
{
  "gotchas": [
    {
      "sourceId": string,
      "title": string,
      "detail": string,
      "severity": "LOW" | "MEDIUM" | "HIGH"
    }
  ]
}
Keep title <= 80 characters, detail <= 300 characters, and cite ONLY exact sourceId strings present in DATA.`;

export function buildGotchasPromptPayload(context: IssueContextBuildResult): string {
  const items = context.evidence.map((e) => ({
    sourceId: e.sourceId,
    sourceType: e.sourceType,
    hasCautionKeyword: e.hasCautionKeyword,
    text: e.text,
  }));

  const payload = {
    issue: {
      sequenceId: context.issue.sequenceId,
      hasModule: Boolean(context.issue.moduleName),
    },
    evidence: [...items],
  };

  let serialized = `DATA:\n${JSON.stringify(payload)}`;
  while (payload.evidence.length > 0 && serialized.length > MAX_PROMPT_CHARS) {
    payload.evidence.pop();
    serialized = `DATA:\n${JSON.stringify(payload)}`;
  }
  if (serialized.length > MAX_PROMPT_CHARS) {
    return serialized.slice(0, MAX_PROMPT_CHARS);
  }
  return serialized;
}

export function buildDeterministicGotchasFallback(
  evidence: readonly EvidenceItem[]
): GotchasCacheContent {
  const items: HydratedGotchaItem[] = evidence.slice(0, 5).map((e) => {
    const cleanTitle = cleanLanguageText(e.label, 80) ?? 'Historical note';
    const cleanDetail = cleanLanguageText(e.text, 300) ?? 'Review linked evidence.';
    return {
      sourceId: e.sourceId,
      sourceType: e.sourceType,
      sourceLabel: e.label,
      href: e.href,
      title: cleanTitle,
      detail: cleanDetail,
      severity: e.hasCautionKeyword ? 'HIGH' : 'LOW',
    };
  });
  return { schemaVersion: 1, items };
}

export function hydrateGotchas(
  evidence: readonly EvidenceItem[],
  ai: GotchaAiOutput
): GotchasCacheContent {
  const items = whitelistAndHydrate({
    items: ai.gotchas,
    candidates: evidence,
    getCandidateId: (e) => e.sourceId,
    getItemId: (g) => g.sourceId,
    limit: 5,
    hydrate: (candidate, item) => ({
      sourceId: candidate.sourceId,
      sourceType: candidate.sourceType,
      sourceLabel: candidate.label,
      href: candidate.href,
      title: cleanLanguageText(item.title, 80) ?? candidate.label.slice(0, 80),
      detail:
        cleanLanguageText(item.detail, 300) ??
        cleanLanguageText(candidate.text, 300) ??
        'Review linked evidence.',
      severity: item.severity,
    }),
  });

  return { schemaVersion: 1, items };
}

/**
 * Generates hydrated gotchas from sanitized evidence without opening a DB transaction.
 * Never throws on provider failures — returns deterministic fallback with usedFallback: true.
 */
export async function generateIssueGotchas(
  context: IssueContextBuildResult,
  deps: GenerateGotchasDeps = {}
): Promise<GenerateGotchasResult> {
  if (!context.project.aiAssistEnabled) {
    return {
      content: buildDeterministicGotchasFallback(context.evidence),
      generationModel: 'deterministic-ai-disabled',
      usedFallback: true,
    };
  }

  const provider = deps.provider ?? aiService;
  const userJson = buildGotchasPromptPayload(context);
  deps.onPromptBuilt?.(GOTCHAS_SYSTEM_PROMPT, userJson);

  try {
    const aiResult = await provider.callStructured({
      system: GOTCHAS_SYSTEM_PROMPT,
      userJson,
      zodSchema: gotchaAiOutputSchema,
      maxOutputTokens: 1200,
      signal: AbortSignal.timeout(GOTCHAS_OVERALL_BUDGET_MS),
    });

    const hydrated = hydrateGotchas(context.evidence, aiResult.data);
    return {
      content: hydrated,
      generationModel: `${aiResult.provider}:${aiResult.model}`,
      usedFallback: false,
    };
  } catch (err) {
    const errName = err instanceof Error ? err.name : 'Error';
    console.warn(
      `[IssueGotchas] Falling back deterministically projectId=${context.project.id} issueId=${context.issue.id} reason=${errName}`
    );
    return {
      content: buildDeterministicGotchasFallback(context.evidence),
      generationModel: 'deterministic-fallback',
      usedFallback: true,
    };
  }
}
