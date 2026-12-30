import { describe, expect, it } from 'vitest';
import { OnboardingEntityType } from '@prisma/client';
import {
  analyzeOnboardingActivity,
  PRACTICED_EVENT_TYPES,
  type ActivityAnalysisInput,
} from '../services/onboarding/evidence/activityAnalyzer.js';
import { evaluateOnboardingReadiness } from '../services/onboarding/evidence/readinessRules.js';

const FORBIDDEN_WORDS = ['understood', 'mastered', 'ready', 'performance'];

function assertNoForbiddenWords(value: unknown) {
  const serialized = JSON.stringify(value).toLowerCase();
  for (const word of FORBIDDEN_WORDS) {
    expect(serialized).not.toContain(word);
  }
}

const windowStart = new Date('2026-12-01T00:00:00Z');
const windowEnd = new Date('2026-12-08T00:00:00Z');
const inWindow = new Date('2026-12-03T12:00:00Z');

function baseInput(overrides: Partial<ActivityAnalysisInput> = {}): ActivityAnalysisInput {
  return {
    userId: 'u1',
    projectId: 'p1',
    windowStart,
    windowEnd,
    explorationEvents: [],
    practiceEvents: [],
    contributions: [],
    baseline: {
      moduleIds: ['m1', 'm2'],
      acceptedAdrIds: ['a1', 'a2'],
      activeRfcIds: ['r1'],
      openIssueIds: ['i1', 'i2'],
      issueModuleById: { i1: 'm1', i2: 'm2' },
    },
    ...overrides,
  };
}

describe('Phase 4a — activityAnalyzer & readinessRules (pure)', () => {
  it('exposes the verified existing PRACTICED event types', () => {
    expect(PRACTICED_EVENT_TYPES).toEqual([
      'issue.created',
      'issue.updated',
      'issue.moved',
      'issue.added_to_cycle',
      'issue.removed_from_cycle',
      'issue.module_changed',
      'issue.commented',
      'rfc.section_commented',
      'rfc.vote_cast',
    ]);
  });

  it('returns null coverageScore and INSUFFICIENT_EVIDENCE when project baseline is empty', () => {
    const analysis = analyzeOnboardingActivity(
      baseInput({
        baseline: {
          moduleIds: [],
          acceptedAdrIds: [],
          activeRfcIds: [],
          openIssueIds: [],
        },
        explorationEvents: [
          { entityType: OnboardingEntityType.ISSUE, entityId: 'i1', viewDate: inWindow, lastAt: inWindow },
        ],
      })
    );
    const res = evaluateOnboardingReadiness({ analysis });
    expect(res.coverageScore).toBeNull();
    expect(res.activityLevel).toBe('INSUFFICIENT_EVIDENCE');
    assertNoForbiddenWords(res);
  });

  it('returns INSUFFICIENT_EVIDENCE when baseline < 2, zero events, or manual preview < 3 days', () => {
    // Baseline < 2
    const small = analyzeOnboardingActivity(
      baseInput({
        baseline: { moduleIds: ['m1'], acceptedAdrIds: [], activeRfcIds: [], openIssueIds: [] },
        explorationEvents: [
          { entityType: OnboardingEntityType.MODULE, entityId: 'm1', viewDate: inWindow, lastAt: inWindow },
        ],
      })
    );
    expect(evaluateOnboardingReadiness({ analysis: small }).activityLevel).toBe(
      'INSUFFICIENT_EVIDENCE'
    );

    // Zero events across all tiers
    const empty = analyzeOnboardingActivity(baseInput());
    const emptyRes = evaluateOnboardingReadiness({ analysis: empty });
    expect(emptyRes.activityLevel).toBe('INSUFFICIENT_EVIDENCE');
    expect(emptyRes.coverageScore).toBe(0);
    assertNoForbiddenWords(emptyRes);

    // Manual preview < 3 days
    const someView = analyzeOnboardingActivity(
      baseInput({
        explorationEvents: [
          { entityType: OnboardingEntityType.ADR, entityId: 'a1', viewDate: inWindow, lastAt: inWindow },
        ],
      })
    );
    const previewRes = evaluateOnboardingReadiness({
      analysis: someView,
      isManualPreview: true,
      elapsedDays: 2,
    });
    expect(previewRes.activityLevel).toBe('INSUFFICIENT_EVIDENCE');
    assertNoForbiddenWords(previewRes);
  });

  it('scores modules 0.5 for VIEWED and 1.0 for PRACTICED/DEMONSTRATED, and re-normalizes missing dimensions', () => {
    // Only modules (40%) and ADRs (35%) exist -> total weight 0.75
    const analysis = analyzeOnboardingActivity(
      baseInput({
        baseline: {
          moduleIds: ['m1', 'm2'],
          acceptedAdrIds: ['a1', 'a2'],
          activeRfcIds: [],
          openIssueIds: [],
        },
        explorationEvents: [
          // m1 viewed (0.5/2 = 0.25)
          { entityType: OnboardingEntityType.MODULE, entityId: 'm1', viewDate: inWindow, lastAt: inWindow },
          // a1 viewed (1/2 = 0.5)
          { entityType: OnboardingEntityType.ADR, entityId: 'a1', viewDate: inWindow, lastAt: inWindow },
        ],
      })
    );
    // Weighted: (0.25*0.4 + 0.5*0.35) / 0.75 = (0.1 + 0.175) / 0.75 = 36.67 -> 37
    const r1 = evaluateOnboardingReadiness({ analysis });
    expect(r1.coverageScore).toBe(37);
    expect(r1.activityLevel).toBe('GROWING_ACTIVITY'); // coverage >= 30
    assertNoForbiddenWords(r1);

    // Now practice on m1 via issue.commented -> m1 moves to 1.0/2 = 0.5
    const analysis2 = analyzeOnboardingActivity(
      baseInput({
        baseline: {
          moduleIds: ['m1', 'm2'],
          acceptedAdrIds: ['a1', 'a2'],
          activeRfcIds: [],
          openIssueIds: [],
          issueModuleById: { i1: 'm1' },
        },
        explorationEvents: [
          { entityType: OnboardingEntityType.MODULE, entityId: 'm1', viewDate: inWindow, lastAt: inWindow },
          { entityType: OnboardingEntityType.ADR, entityId: 'a1', viewDate: inWindow, lastAt: inWindow },
        ],
        practiceEvents: [
          {
            eventType: 'issue.commented',
            actorId: 'u1',
            projectId: 'p1',
            createdAt: inWindow,
            payload: { issueId: 'i1' },
          },
        ],
      })
    );
    // Weighted: (0.5*0.4 + 0.5*0.35) / 0.75 = 50
    const r2 = evaluateOnboardingReadiness({ analysis: analysis2 });
    expect(r2.coverageScore).toBe(50);
    expect(r2.activityLevel).toBe('GROWING_ACTIVITY'); // practiced=1 (< 2)
    assertNoForbiddenWords(r2);
  });

  it('table-tests all activityLevel boundaries and ignores other projects/actors/out-of-window rows', () => {
    // EARLY_ACTIVITY: 1 small view (< 30% coverage, 0 practiced, 0 demonstrated)
    const early = analyzeOnboardingActivity(
      baseInput({
        explorationEvents: [
          { entityType: OnboardingEntityType.ISSUE, entityId: 'i1', viewDate: inWindow, lastAt: inWindow },
        ],
        // Noise that must be ignored
        practiceEvents: [
          { eventType: 'issue.commented', actorId: 'other-user', projectId: 'p1', createdAt: inWindow, payload: { issueId: 'i1' } },
          { eventType: 'issue.commented', actorId: 'u1', projectId: 'other-project', createdAt: inWindow, payload: { issueId: 'i1' } },
          { eventType: 'issue.commented', actorId: 'u1', projectId: 'p1', createdAt: new Date('2026-12-20T00:00:00Z'), payload: { issueId: 'i1' } },
          { eventType: 'project.member_joined', actorId: 'u1', projectId: 'p1', createdAt: inWindow, payload: {} },
        ],
      })
    );
    const earlyRes = evaluateOnboardingReadiness({ analysis: early });
    expect(early.tierCounts).toEqual({ viewed: 1, practiced: 0, demonstrated: 0 });
    expect(earlyRes.activityLevel).toBe('EARLY_ACTIVITY');
    assertNoForbiddenWords(earlyRes);

    // GROWING_ACTIVITY via practiced === 1
    const growing = analyzeOnboardingActivity(
      baseInput({
        practiceEvents: [
          { eventType: 'rfc.vote_cast', actorId: 'u1', projectId: 'p1', createdAt: inWindow, payload: { rfcId: 'r1' } },
        ],
      })
    );
    const growingRes = evaluateOnboardingReadiness({ analysis: growing });
    expect(growingRes.activityLevel).toBe('GROWING_ACTIVITY');
    assertNoForbiddenWords(growingRes);

    // ACTIVE_CONTRIBUTOR via practiced >= 2 AND coverage >= 50
    const activeByPractice = analyzeOnboardingActivity(
      baseInput({
        explorationEvents: [
          { entityType: OnboardingEntityType.MODULE, entityId: 'm1', viewDate: inWindow, lastAt: inWindow },
          { entityType: OnboardingEntityType.ADR, entityId: 'a1', viewDate: inWindow, lastAt: inWindow },
          { entityType: OnboardingEntityType.ADR, entityId: 'a2', viewDate: inWindow, lastAt: inWindow },
        ],
        practiceEvents: [
          { eventType: 'issue.commented', actorId: 'u1', projectId: 'p1', createdAt: inWindow, payload: { issueId: 'i1' } },
          { eventType: 'issue.moved', actorId: 'u1', projectId: 'p1', createdAt: inWindow, payload: { issueId: 'i2' } },
        ],
      })
    );
    const activePracticeRes = evaluateOnboardingReadiness({ analysis: activeByPractice });
    expect(activePracticeRes.coverageScore).toBeGreaterThanOrEqual(50);
    expect(activePracticeRes.activityLevel).toBe('ACTIVE_CONTRIBUTOR');
    assertNoForbiddenWords(activePracticeRes);

    // ACTIVE_CONTRIBUTOR via demonstrated >= 1
    const activeByContrib = analyzeOnboardingActivity(
      baseInput({
        contributions: [
          { userId: 'u1', projectId: 'p1', type: 'ISSUE_CLOSED', sourceId: 'i1', occurredAt: inWindow },
        ],
      })
    );
    const activeContribRes = evaluateOnboardingReadiness({ analysis: activeByContrib });
    expect(activeContribRes.activityLevel).toBe('ACTIVE_CONTRIBUTOR');
    assertNoForbiddenWords(activeContribRes);
  });
});
