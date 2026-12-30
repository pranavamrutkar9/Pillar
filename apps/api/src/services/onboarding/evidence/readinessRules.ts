import type { ActivityAnalysisResult } from './activityAnalyzer.js';

export type OnboardingActivityLevel =
  | 'INSUFFICIENT_EVIDENCE'
  | 'EARLY_ACTIVITY'
  | 'GROWING_ACTIVITY'
  | 'ACTIVE_CONTRIBUTOR';

export const DIMENSION_WEIGHTS = {
  modules: 0.4,
  adrs: 0.35,
  rfcs: 0.15,
  issues: 0.1,
} as const;

export interface ReadinessEvaluationInput {
  analysis: ActivityAnalysisResult;
  isManualPreview?: boolean;
  elapsedDays?: number;
}

export interface ReadinessEvaluationResult {
  activityLevel: OnboardingActivityLevel;
  coverageScore: number | null;
  rule: string;
}

/**
 * Pure, deterministic coverage and activity-level calculator.
 * Never produces evaluation labels implying mastery or employee rating.
 */
export function evaluateOnboardingReadiness(
  input: ReadinessEvaluationInput
): ReadinessEvaluationResult {
  const { analysis, isManualPreview = false, elapsedDays = 7 } = input;
  const { modules, adrs, rfcs, issues } = analysis.dimensions;
  const { viewed, practiced, demonstrated } = analysis.tierCounts;

  // Re-normalize coverage across dimensions that exist (total > 0)
  const weightedDims: Array<{ ratio: number; weight: number }> = [];
  if (modules.ratio !== null) weightedDims.push({ ratio: modules.ratio, weight: DIMENSION_WEIGHTS.modules });
  if (adrs.ratio !== null) weightedDims.push({ ratio: adrs.ratio, weight: DIMENSION_WEIGHTS.adrs });
  if (rfcs.ratio !== null) weightedDims.push({ ratio: rfcs.ratio, weight: DIMENSION_WEIGHTS.rfcs });
  if (issues.ratio !== null) weightedDims.push({ ratio: issues.ratio, weight: DIMENSION_WEIGHTS.issues });

  const totalWeight = weightedDims.reduce((sum, d) => sum + d.weight, 0);
  const coverageScore =
    totalWeight === 0
      ? null
      : Math.round(
          (weightedDims.reduce((sum, d) => sum + d.ratio * d.weight, 0) / totalWeight) * 100
        );

  const totalActivityEvents = viewed + practiced + demonstrated;

  // First match wins:
  if (analysis.baselineCount < 2) {
    return {
      activityLevel: 'INSUFFICIENT_EVIDENCE',
      coverageScore,
      rule: 'Fewer than 2 trackable items exist in this project.',
    };
  }

  if (totalActivityEvents === 0) {
    return {
      activityLevel: 'INSUFFICIENT_EVIDENCE',
      coverageScore,
      rule: 'No recorded views, write actions, or contributions in this 7-day window.',
    };
  }

  if (isManualPreview && elapsedDays < 3) {
    return {
      activityLevel: 'INSUFFICIENT_EVIDENCE',
      coverageScore,
      rule: 'Preview generated before 3 days of activity elapsed.',
    };
  }

  if (demonstrated >= 1 || (practiced >= 2 && (coverageScore ?? 0) >= 50)) {
    return {
      activityLevel: 'ACTIVE_CONTRIBUTOR',
      coverageScore,
      rule:
        demonstrated >= 1
          ? `Recorded ${demonstrated} project contribution${demonstrated === 1 ? '' : 's'} in the window.`
          : `Recorded ${practiced} write actions and ${coverageScore ?? 0}% weighted coverage.`,
    };
  }

  if (practiced >= 1 || (coverageScore ?? 0) >= 30) {
    return {
      activityLevel: 'GROWING_ACTIVITY',
      coverageScore,
      rule:
        practiced >= 1
          ? `Recorded ${practiced} write action${practiced === 1 ? '' : 's'} in the window.`
          : `Reached ${coverageScore ?? 0}% weighted coverage from recorded views.`,
    };
  }

  return {
    activityLevel: 'EARLY_ACTIVITY',
    coverageScore,
    rule: `Recorded ${viewed} item view${viewed === 1 ? '' : 's'} in the window.`,
  };
}
