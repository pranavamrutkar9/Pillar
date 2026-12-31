import { describe, expect, it } from 'vitest';
import { OnboardingEntityType, Priority } from '@prisma/client';
import { rankOwnershipIssue } from '../services/onboarding/ranking/ownershipIssueRanking.js';
import {
  BANNED_WORDING_REGEX,
  buildDay7PromptPayload,
  buildDeterministicDay7Content,
  hydrateDay7Content,
  LEAD_DISCLAIMER,
} from '../services/onboarding/generateDay7Readiness.js';
import type { ReadinessContext } from '../services/onboarding/builders/readinessContext.builder.js';
import { pruneTelemetryRateBuckets } from '../routes/onboarding.js';

function makeContext(overrides: Partial<ReadinessContext> = {}): ReadinessContext {
  return {
    project: {
      id: 'p1',
      workspaceId: 'w1',
      name: 'Pillar',
      aiAssistEnabled: true,
    },
    member: {
      userId: 'u_joiner',
      joinedAt: new Date('2026-12-01T00:00:00Z'),
      assignedModuleId: 'm1',
      leadId: 'u_lead',
    },
    windowStart: new Date('2026-12-01T00:00:00Z'),
    windowEnd: new Date('2026-12-08T00:00:00Z'),
    elapsedDays: 7,
    isManualPreview: false,
    analysis: {
      tierCounts: { viewed: 3, practiced: 2, demonstrated: 1 },
      baselineCount: 5,
      dimensions: {
        modules: { coveredWeight: 1, total: 2, ratio: 0.5, viewedIds: ['m1'], practicedOrDemonstratedIds: [], gapIds: ['m2'] },
        adrs: { coveredWeight: 1, total: 2, ratio: 0.5, viewedIds: ['a1'], practicedOrDemonstratedIds: [], gapIds: ['a2'] },
        rfcs: { coveredWeight: 0, total: 1, ratio: 0, viewedIds: [], practicedOrDemonstratedIds: [], gapIds: ['r1'] },
        issues: { coveredWeight: 1, total: 2, ratio: 0.5, viewedIds: ['i_secret'], practicedOrDemonstratedIds: [], gapIds: [] },
      },
      viewedItems: [
        { entityType: OnboardingEntityType.ISSUE, entityId: 'i_secret', viewDate: '2026-12-02' },
      ],
    },
    evaluation: {
      activityLevel: 'ACTIVE_CONTRIBUTOR',
      coverageScore: 44,
      rule: 'Recorded 1 project contribution in the window.',
    },
    gaps: {
      modules: [{ id: 'm2', type: 'MODULE', title: 'Billing', href: '/projects/p1/modules/m2' }],
      adrs: [{ id: 'a2', type: 'ADR', title: 'Cache policy', href: '/projects/p1/adrs/a2' }],
      rfcs: [{ id: 'r1', type: 'RFC', title: 'Queue retries', href: '/projects/p1/rfcs/r1' }],
    },
    exploredHighlights: {
      modules: [],
      adrs: [],
      rfcs: [],
      issues: [
        {
          entityId: 'i_secret',
          entityType: OnboardingEntityType.ISSUE,
          title: 'SECRET_OPENED_ISSUE_TITLE',
          href: '/projects/p1/issues/99',
          viewDate: '2026-12-02',
        },
      ],
    },
    suggestedOwnershipIssue: {
      id: 'i_own',
      sequenceId: 42,
      title: 'Fix webhook retry jitter',
      priority: Priority.MEDIUM,
      estimate: 3,
      moduleId: 'm1',
      moduleName: 'Core',
      isDone: false,
      assigneeId: null,
      openBlockedByCount: 0,
      score: 15,
      reason: 'Matches assigned module · MEDIUM priority · Unassigned and unblocked',
      href: '/projects/p1/issues/42',
    },
    ...overrides,
  };
}

describe('Phase 4b — Day 7 ranking, wording guard, prompt privacy, and rate limiter eviction', () => {
  it('rankOwnershipIssue filters ineligible issues, excludes Day 0 starters, prefers module & MEDIUM/HIGH', () => {
    const picked = rankOwnershipIssue(
      [
        { id: 'starter', sequenceId: 1, title: 'Starter', priority: Priority.MEDIUM, estimate: 1, moduleId: 'm1', moduleName: 'Core', isDone: false, assigneeId: null, openBlockedByCount: 0 },
        { id: 'done', sequenceId: 2, title: 'Done', priority: Priority.MEDIUM, estimate: 1, moduleId: 'm1', moduleName: 'Core', isDone: true, assigneeId: null, openBlockedByCount: 0 },
        { id: 'assigned', sequenceId: 3, title: 'Assigned', priority: Priority.MEDIUM, estimate: 1, moduleId: 'm1', moduleName: 'Core', isDone: false, assigneeId: 'u1', openBlockedByCount: 0 },
        { id: 'blocked', sequenceId: 4, title: 'Blocked', priority: Priority.MEDIUM, estimate: 1, moduleId: 'm1', moduleName: 'Core', isDone: false, assigneeId: null, openBlockedByCount: 1 },
        { id: 'other_high', sequenceId: 5, title: 'Other High', priority: Priority.HIGH, estimate: 2, moduleId: 'm2', moduleName: 'Other', isDone: false, assigneeId: null, openBlockedByCount: 0 },
        { id: 'mod_low', sequenceId: 6, title: 'Mod Low', priority: Priority.LOW, estimate: 2, moduleId: 'm1', moduleName: 'Core', isDone: false, assigneeId: null, openBlockedByCount: 0 },
        { id: 'mod_med', sequenceId: 7, title: 'Mod Med', priority: Priority.MEDIUM, estimate: 3, moduleId: 'm1', moduleName: 'Core', isDone: false, assigneeId: null, openBlockedByCount: 0 },
      ],
      'm1',
      new Set(['starter'])
    );
    expect(picked?.id).toBe('mod_med');
  });

  it('replaces banned AI wording and keeps deterministic text free of banned words (except lead disclaimer)', () => {
    const collectStrings = (val: unknown, skipKey?: string): string[] => {
      if (typeof val === 'string') return [val];
      if (Array.isArray(val)) return val.flatMap((v) => collectStrings(v, skipKey));
      if (val && typeof val === 'object') {
        return Object.entries(val as Record<string, unknown>).flatMap(([k, v]) =>
          k === skipKey ? [] : collectStrings(v, skipKey)
        );
      }
      return [];
    };

    const ctx = makeContext();
    const det = buildDeterministicDay7Content(ctx);

    for (const str of collectStrings(det.joinerContent)) {
      expect(BANNED_WORDING_REGEX.test(str), `banned word in joiner string: ${str}`).toBe(false);
    }
    for (const str of collectStrings(det.leadContent, 'disclaimer')) {
      expect(BANNED_WORDING_REGEX.test(str), `banned word in lead string: ${str}`).toBe(false);
    }
    expect(det.leadContent.disclaimer).toBe(LEAD_DISCLAIMER);

    // Lead content must never contain joiner opened highlights
    const leadStr = JSON.stringify(det.leadContent);
    expect(leadStr).not.toContain('i_secret');
    expect(leadStr).not.toContain('SECRET_OPENED_ISSUE_TITLE');
    expect(leadStr).not.toContain('exploredHighlights');

    // Hydrator replaces banned words from mocked AI output
    const hydrated = hydrateDay7Content(ctx, {
      joiner: {
        headline: 'You mastered the codebase!',
        exploredSummary: 'You are ready for ownership.',
        nextSteps: ['Expert level achieved', 'Review Billing module next.'],
        ownershipRationale: {
          issueId: 'i_own',
          whyFit: 'High performance rating matches this.',
          successCriteria: 'Open a clean PR with tests.',
        },
      },
      lead: {
        executiveSummary: 'Evaluation shows strong score.',
        strengths: ['Understood architecture deeply'],
        blindSpots: ['Explore Queue retries RFC.'],
        checkInPrompts: ['Ask about the Billing module walkthrough.'],
      },
    });

    expect(hydrated.joinerContent.headline).toBe(det.joinerContent.headline);
    expect(hydrated.joinerContent.exploredSummary).toBe(det.joinerContent.exploredSummary);
    expect(hydrated.joinerContent.nextSteps[0]).toBe(det.joinerContent.nextSteps[0]);
    expect(hydrated.joinerContent.nextSteps[1]).toBe('Review Billing module next.');
    expect(hydrated.joinerContent.suggestedOwnershipIssue?.whyFit).toBe(
      det.joinerContent.suggestedOwnershipIssue?.whyFit
    );
    expect(hydrated.joinerContent.suggestedOwnershipIssue?.successCriteria).toBe(
      'Open a clean PR with tests.'
    );
    expect(hydrated.leadContent.executiveSummary).toBe(det.leadContent.executiveSummary);
    expect(hydrated.leadContent.strengths[0]).toBe(det.leadContent.strengths[0]);
    expect(hydrated.leadContent.blindSpots[0]).toBe('Explore Queue retries RFC.');
    expect(hydrated.leadContent.checkInPrompts[0]).toBe('Ask about the Billing module walkthrough.');
  });

  it('prompt payload omits opened-item lists, names, and emails', () => {
    const ctx = makeContext();
    const { userJson } = buildDay7PromptPayload(ctx);
    expect(userJson).not.toContain('SECRET_OPENED_ISSUE_TITLE');
    expect(userJson).not.toContain('i_secret');
    expect(userJson).not.toContain('u_joiner');
    expect(userJson).not.toContain('u_lead');
    expect(userJson).not.toContain('exploredHighlights');
  });

  it('pruneTelemetryRateBuckets returns a count without throwing', () => {
    expect(typeof pruneTelemetryRateBuckets(Date.now() + 120_000)).toBe('number');
  });
});
