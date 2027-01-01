import type { OnboardingEntityType } from '@prisma/client';

/**
 * Explicit mapping from existing Pillar `events.eventType` values
 * (verified via eventService.emit scan across apps/api/src/) to the
 * PRACTICED tier for onboarding activity summaries.
 */
export const PRACTICED_EVENT_TYPES = [
  'issue.created',
  'issue.updated',
  'issue.moved',
  'issue.added_to_cycle',
  'issue.removed_from_cycle',
  'issue.module_changed',
  'issue.commented',
  'rfc.section_commented',
  'rfc.vote_cast',
] as const;

export const PRACTICED_EVENT_TYPE_SET: ReadonlySet<string> = new Set(PRACTICED_EVENT_TYPES);

export interface ExplorationEventInput {
  entityType: OnboardingEntityType;
  entityId: string;
  viewDate: Date;
  lastAt: Date;
}

export interface PracticeEventInput {
  eventType: string;
  actorId: string | null;
  projectId: string | null;
  createdAt: Date;
  payload: unknown;
}

export interface ContributionInput {
  userId: string;
  projectId: string;
  type: string;
  sourceId: string;
  occurredAt: Date;
}

export interface ProjectBaselineInput {
  moduleIds: string[];
  acceptedAdrIds: string[];
  activeRfcIds: string[];
  openIssueIds: string[];
  issueModuleById?: Record<string, string | null | undefined>;
}

export interface ActivityAnalysisInput {
  userId: string;
  projectId: string;
  windowStart: Date;
  windowEnd: Date;
  explorationEvents: ExplorationEventInput[];
  practiceEvents: PracticeEventInput[];
  contributions: ContributionInput[];
  baseline: ProjectBaselineInput;
}

export interface DimensionCoverage {
  coveredWeight: number;
  total: number;
  ratio: number | null;
  viewedIds: string[];
  practicedOrDemonstratedIds: string[];
  gapIds: string[];
}

export interface ActivityAnalysisResult {
  tierCounts: {
    viewed: number;
    practiced: number;
    demonstrated: number;
  };
  baselineCount: number;
  dimensions: {
    modules: DimensionCoverage;
    adrs: DimensionCoverage;
    rfcs: DimensionCoverage;
    issues: DimensionCoverage;
  };
  viewedItems: Array<{ entityType: OnboardingEntityType; entityId: string; viewDate: string }>;
}

function inWindow(ts: Date, start: Date, end: Date): boolean {
  const t = ts.getTime();
  return t >= start.getTime() && t <= end.getTime();
}

function extractPayloadId(payload: unknown, keys: string[]): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val) return val;
    if (val && typeof val === 'object' && 'id' in val && typeof (val as { id?: unknown }).id === 'string') {
      return (val as { id: string }).id;
    }
  }
  return null;
}

/**
 * Pure, unit-testable analyzer that separates:
 * - VIEWED (exploration event rows)
 * - PRACTICED (member write actions from `events` table)
 * - DEMONSTRATED (Contribution ledger rows for this projectId)
 */
export function analyzeOnboardingActivity(
  input: ActivityAnalysisInput
): ActivityAnalysisResult {
  const { userId, projectId, windowStart, windowEnd, baseline } = input;

  const moduleSet = new Set(baseline.moduleIds);
  const adrSet = new Set(baseline.acceptedAdrIds);
  const rfcSet = new Set(baseline.activeRfcIds);
  const issueSet = new Set(baseline.openIssueIds);
  const issueModuleById = baseline.issueModuleById ?? {};

  // 1. VIEWED tier (strictly within window)
  const viewedModules = new Set<string>();
  const viewedAdrs = new Set<string>();
  const viewedRfcs = new Set<string>();
  const viewedIssues = new Set<string>();
  const viewedItems: ActivityAnalysisResult['viewedItems'] = [];
  const seenViewPairs = new Set<string>();

  for (const ev of input.explorationEvents) {
    if (!inWindow(ev.lastAt, windowStart, windowEnd)) continue;
    const key = `${ev.entityType}:${ev.entityId}`;
    if (!seenViewPairs.has(key)) {
      seenViewPairs.add(key);
      viewedItems.push({
        entityType: ev.entityType,
        entityId: ev.entityId,
        viewDate: ev.viewDate.toISOString().slice(0, 10),
      });
    }
    if (ev.entityType === 'MODULE' && moduleSet.has(ev.entityId)) viewedModules.add(ev.entityId);
    else if (ev.entityType === 'ADR' && adrSet.has(ev.entityId)) viewedAdrs.add(ev.entityId);
    else if (ev.entityType === 'RFC' && rfcSet.has(ev.entityId)) viewedRfcs.add(ev.entityId);
    else if (ev.entityType === 'ISSUE' && issueSet.has(ev.entityId)) viewedIssues.add(ev.entityId);
  }

  // 2. PRACTICED tier (actor's own write actions in window, project-scoped)
  const practicedModules = new Set<string>();
  const practicedAdrs = new Set<string>();
  const practicedRfcs = new Set<string>();
  const practicedIssues = new Set<string>();
  let practicedCount = 0;

  for (const ev of input.practiceEvents) {
    if (ev.actorId !== userId || ev.projectId !== projectId) continue;
    if (!PRACTICED_EVENT_TYPE_SET.has(ev.eventType)) continue;
    if (!inWindow(ev.createdAt, windowStart, windowEnd)) continue;

    practicedCount += 1;

    if (ev.eventType.startsWith('issue.')) {
      const issueId = extractPayloadId(ev.payload, ['issueId', 'issue']);
      if (issueId && issueSet.has(issueId)) practicedIssues.add(issueId);
      const moduleId =
        extractPayloadId(ev.payload, ['newModuleId', 'moduleId']) ||
        (issueId ? issueModuleById[issueId] ?? null : null);
      if (moduleId && moduleSet.has(moduleId)) practicedModules.add(moduleId);
    } else if (ev.eventType.startsWith('rfc.')) {
      const rfcId = extractPayloadId(ev.payload, ['rfcId', 'rfc']);
      if (rfcId && rfcSet.has(rfcId)) practicedRfcs.add(rfcId);
    }
  }

  // 3. DEMONSTRATED tier (project-scoped Contribution ledger rows in window)
  let demonstratedCount = 0;
  for (const c of input.contributions) {
    if (c.userId !== userId || c.projectId !== projectId) continue;
    if (!inWindow(c.occurredAt, windowStart, windowEnd)) continue;
    demonstratedCount += 1;

    if (c.type === 'MODULE_OWNED' && moduleSet.has(c.sourceId)) {
      practicedModules.add(c.sourceId);
    } else if (c.type === 'ADR_AUTHORED' && adrSet.has(c.sourceId)) {
      practicedAdrs.add(c.sourceId);
    } else if (c.type === 'RFC_AUTHORED' && rfcSet.has(c.sourceId)) {
      practicedRfcs.add(c.sourceId);
    } else if (c.type === 'ISSUE_CLOSED') {
      if (issueSet.has(c.sourceId)) practicedIssues.add(c.sourceId);
      const modId = issueModuleById[c.sourceId];
      if (modId && moduleSet.has(modId)) practicedModules.add(modId);
    }
  }

  // Module coverage gives 0.5 for VIEWED, 1.0 for PRACTICED/DEMONSTRATED
  const buildModuleDimension = (): DimensionCoverage => {
    const total = baseline.moduleIds.length;
    if (total === 0) {
      return { coveredWeight: 0, total: 0, ratio: null, viewedIds: [], practicedOrDemonstratedIds: [], gapIds: [] };
    }
    let coveredWeight = 0;
    const gapIds: string[] = [];
    for (const id of baseline.moduleIds) {
      if (practicedModules.has(id)) {
        coveredWeight += 1.0;
      } else if (viewedModules.has(id)) {
        coveredWeight += 0.5;
      } else {
        gapIds.push(id);
      }
    }
    return {
      coveredWeight,
      total,
      ratio: Math.min(1, coveredWeight / total),
      viewedIds: Array.from(viewedModules),
      practicedOrDemonstratedIds: Array.from(practicedModules),
      gapIds,
    };
  };

  const buildStandardDimension = (
    allIds: string[],
    viewed: Set<string>,
    active: Set<string>
  ): DimensionCoverage => {
    const total = allIds.length;
    if (total === 0) {
      return { coveredWeight: 0, total: 0, ratio: null, viewedIds: [], practicedOrDemonstratedIds: [], gapIds: [] };
    }
    const touched = new Set<string>([...viewed, ...active]);
    const gapIds = allIds.filter((id) => !touched.has(id));
    return {
      coveredWeight: touched.size,
      total,
      ratio: Math.min(1, touched.size / total),
      viewedIds: Array.from(viewed),
      practicedOrDemonstratedIds: Array.from(active),
      gapIds,
    };
  };

  const modules = buildModuleDimension();
  const adrs = buildStandardDimension(baseline.acceptedAdrIds, viewedAdrs, practicedAdrs);
  const rfcs = buildStandardDimension(baseline.activeRfcIds, viewedRfcs, practicedRfcs);
  const issues = buildStandardDimension(baseline.openIssueIds, viewedIssues, practicedIssues);

  const baselineCount =
    baseline.moduleIds.length +
    baseline.acceptedAdrIds.length +
    baseline.activeRfcIds.length +
    baseline.openIssueIds.length;

  return {
    tierCounts: {
      // Counts unique (entityType, entityId) items opened in the window — NOT summing viewCount.
      viewed: seenViewPairs.size,
      practiced: practicedCount,
      demonstrated: demonstratedCount,
    },
    baselineCount,
    dimensions: { modules, adrs, rfcs, issues },
    viewedItems,
  };
}
