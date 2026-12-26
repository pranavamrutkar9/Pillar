import { NotificationType, ProjectShowcasePolicy } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildMilestoneNotificationMetadata,
  IN_TX_NOTIFICATION_CAP,
  shouldNotifyShowcaseFollowers,
} from '../services/cycle.service.js';

describe('milestone notification rules (pure)', () => {
  it('notifies followers only when PUBLIC_ALLOWED, isShowcasePublic, showcaseSlug, and showMilestones are true', () => {
    const base = {
      showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
      isShowcasePublic: true,
      showcaseSlug: 'apollo-core',
      showMilestones: true,
    };

    expect(shouldNotifyShowcaseFollowers(base)).toBe(true);
    expect(shouldNotifyShowcaseFollowers({ ...base, showMilestones: false })).toBe(false);
    expect(shouldNotifyShowcaseFollowers({ ...base, isShowcasePublic: false })).toBe(false);
    expect(
      shouldNotifyShowcaseFollowers({
        ...base,
        showcasePolicy: ProjectShowcasePolicy.ANONYMIZED_ONLY,
      })
    ).toBe(false);
    expect(
      shouldNotifyShowcaseFollowers({
        ...base,
        showcasePolicy: ProjectShowcasePolicy.NONE,
      })
    ).toBe(false);
    expect(shouldNotifyShowcaseFollowers({ ...base, showcaseSlug: null })).toBe(false);
    expect(shouldNotifyShowcaseFollowers(null)).toBe(false);
  });

  it('builds notification metadata containing only showcaseSlug, title, and shippedIssuesCount (no internal IDs)', () => {
    const metadata = buildMilestoneNotificationMetadata({
      showcaseSlug: 'apollo-core',
      title: 'Sprint 4',
      shippedIssuesCount: 7,
    });

    expect(metadata).toEqual({
      showcaseSlug: 'apollo-core',
      title: 'Sprint 4',
      shippedIssuesCount: 7,
    });
    expect(Object.keys(metadata).sort()).toEqual([
      'shippedIssuesCount',
      'showcaseSlug',
      'title',
    ]);
    expect(metadata).not.toHaveProperty('projectId');
    expect(metadata).not.toHaveProperty('cycleId');
    expect(metadata).not.toHaveProperty('milestoneId');
  });
});

describe('cycleService.completeCycle behavior', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  function setupMocks(options: {
    lockedCycle?: Record<string, any> | null;
    existingMilestone?: Record<string, any> | null;
    issues?: Array<{ id: string; estimate: number | null; status: { isDone: boolean } }>;
    nextCycle?: { id: string } | null;
    project?: Record<string, any>;
    followerIds?: string[];
    txFailuresBeforeSuccess?: number;
    publishReturn?: boolean;
  }) {
    const mockEventServiceEmit = vi.fn(async () => {});
    const mockPublishToQueue = vi.fn(async () => options.publishReturn ?? true);
    const mockInvalidateProjectShowcases = vi.fn(async () => true);

    const notificationCreateManyCalls: any[] = [];
    const eventCreateManyCalls: any[] = [];
    const issueUpdateManyCalls: any[] = [];
    const cycleUpdateCalls: any[] = [];
    let attemptCounter = 0;

    const projDefaults = options.project ?? {
      workspaceId: 'ws_1',
      showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
      isShowcasePublic: true,
      showcaseSlug: 'apollo-core',
      showMilestones: true,
    };

    const mockTx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('FOR UPDATE')) {
          return options.lockedCycle ? [{ ...projDefaults, ...options.lockedCycle }] : [];
        }
        if (sql.includes('FOR SHARE')) {
          return options.nextCycle
            ? [{ id: options.nextCycle.id, projectId: 'proj_1', status: 'PLANNED' }]
            : [];
        }
        return [];
      }),
      projectMilestone: {
        findUnique: vi.fn(async () => options.existingMilestone ?? null),
        create: vi.fn(async ({ data }: any) => ({
          id: 'ms_new_1',
          ...data,
          isHidden: false,
          createdAt: new Date(),
        })),
      },
      issue: {
        findMany: vi.fn(async () => options.issues ?? []),
        updateMany: vi.fn(async (args: any) => {
          issueUpdateManyCalls.push(args);
          return { count: args.where.id.in.length };
        }),
      },
      cycle: {
        findFirst: vi.fn(async () => options.nextCycle ?? null),
        update: vi.fn(async (args: any) => {
          cycleUpdateCalls.push(args);
          return {
            ...(options.lockedCycle ?? {}),
            status: 'COMPLETED',
            completedAt: args.data.completedAt,
          };
        }),
      },
      project: {
        findUnique: vi.fn(
          async () =>
            options.project ?? {
              workspaceId: 'ws_1',
              showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
              isShowcasePublic: true,
              showcaseSlug: 'apollo-core',
              showMilestones: true,
            }
        ),
      },
      projectFollow: {
        findMany: vi.fn(async ({ take }: any) => {
          const all = (options.followerIds ?? []).map((userId) => ({ userId }));
          return typeof take === 'number' ? all.slice(0, take) : all;
        }),
      },
      notification: {
        createMany: vi.fn(async (args: any) => {
          notificationCreateManyCalls.push(args);
          return { count: args.data.length };
        }),
      },
      event: {
        createMany: vi.fn(async (args: any) => {
          eventCreateManyCalls.push(args);
          return { count: args.data.length };
        }),
      },
    };

    vi.doMock('../db/client.js', () => ({
      prisma: {
        $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
          attemptCounter++;
          if (
            options.txFailuresBeforeSuccess &&
            attemptCounter <= options.txFailuresBeforeSuccess
          ) {
            throw Object.assign(new Error('Write conflict'), { code: 'P2034' });
          }
          return cb(mockTx);
        }),
      },
    }));
    vi.doMock('../events/eventBus.js', () => ({
      emit: mockPublishToQueue,
    }));
    vi.doMock('../services/event.service.js', () => ({
      eventService: { emit: mockEventServiceEmit },
    }));
    vi.doMock('../services/showcaseCache.service.js', () => ({
      showcaseCacheService: {
        invalidateProjectShowcases: mockInvalidateProjectShowcases,
      },
    }));

    return {
      mockTx,
      mockEventServiceEmit,
      mockPublishToQueue,
      mockInvalidateProjectShowcases,
      notificationCreateManyCalls,
      eventCreateManyCalls,
      issueUpdateManyCalls,
      cycleUpdateCalls,
      getAttemptCount: () => attemptCounter,
    };
  }

  it('returns alreadyCompleted=true and milestone=null for pre-Week17 completed cycles', async () => {
    const mocks = setupMocks({
      lockedCycle: { id: 'cyc_old', projectId: 'proj_1', name: 'Old Sprint', status: 'COMPLETED' },
      existingMilestone: null,
    });

    const { cycleService } = await import('../services/cycle.service.js');
    const res = await cycleService.completeCycle('cyc_old', 'proj_1', 'actor_1');

    expect(res.alreadyCompleted).toBe(true);
    expect(res.milestone).toBeNull();
    expect(res.cycle.id).toBe('cyc_old');
    expect(res).not.toHaveProperty('workspaceId');
    expect(res).not.toHaveProperty('showcasePolicy');
    expect(res.cycle).not.toHaveProperty('workspaceId');
    expect(res.cycle).not.toHaveProperty('showcasePolicy');
    expect(res.cycle).not.toHaveProperty('isShowcasePublic');
    expect(res.cycle).not.toHaveProperty('showcaseSlug');
    expect(res.cycle).not.toHaveProperty('showMilestones');
    expect(mocks.mockTx.projectMilestone.create).not.toHaveBeenCalled();
    expect(mocks.eventCreateManyCalls).toHaveLength(0);
    expect(mocks.notificationCreateManyCalls).toHaveLength(0);
    expect(mocks.mockPublishToQueue).not.toHaveBeenCalled();
    expect(mocks.mockInvalidateProjectShowcases).not.toHaveBeenCalled();
  });

  it('rejects PLANNED and CANCELLED cycles with 400 BadRequestError', async () => {
    for (const status of ['PLANNED', 'CANCELLED']) {
      vi.resetModules();
      setupMocks({
        lockedCycle: { id: 'cyc_1', projectId: 'proj_1', name: 'Sprint X', status },
      });
      const { cycleService } = await import('../services/cycle.service.js');
      await expect(cycleService.completeCycle('cyc_1', 'proj_1', 'actor_1')).rejects.toMatchObject({
        name: 'BadRequestError',
      });
    }
  });

  it('skips follower notifications when showMilestones is false', async () => {
    const mocks = setupMocks({
      lockedCycle: { id: 'cyc_1', projectId: 'proj_1', name: 'Sprint 5', status: 'ACTIVE' },
      issues: [{ id: 'iss_done', estimate: 3, status: { isDone: true } }],
      project: {
        workspaceId: 'ws_1',
        showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
        isShowcasePublic: true,
        showcaseSlug: 'apollo-core',
        showMilestones: false,
      },
      followerIds: ['f_1', 'f_2'],
    });

    const { cycleService } = await import('../services/cycle.service.js');
    const res = await cycleService.completeCycle('cyc_1', 'proj_1', 'actor_1');

    expect(res.alreadyCompleted).toBe(false);
    expect(res.milestone.shippedIssuesCount).toBe(1);
    expect(mocks.notificationCreateManyCalls).toHaveLength(0);
    expect(mocks.mockTx.projectFollow.findMany).not.toHaveBeenCalled();
    expect(mocks.mockEventServiceEmit).not.toHaveBeenCalled();
  });

  it('caps in-tx notifications at 5000, emits minimal overflow event, and scopes carry-forward updateMany by cycleId', async () => {
    const followers = Array.from({ length: IN_TX_NOTIFICATION_CAP + 1 }, (_, i) => `user_${i}`);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const mocks = setupMocks({
      lockedCycle: { id: 'cyc_1', projectId: 'proj_1', name: 'Sprint 6', status: 'ACTIVE' },
      issues: [
        { id: 'iss_1', estimate: 5, status: { isDone: true } },
        { id: 'iss_2', estimate: 3, status: { isDone: false } },
      ],
      nextCycle: { id: 'cyc_next' },
      followerIds: followers,
      publishReturn: false,
    });

    const { cycleService } = await import('../services/cycle.service.js');
    const res = await cycleService.completeCycle('cyc_1', 'proj_1', 'actor_1');

    expect(res.alreadyCompleted).toBe(false);
    expect(res.milestone.shippedIssuesCount).toBe(1);
    expect(mocks.issueUpdateManyCalls[0]).toEqual({
      where: { id: { in: ['iss_2'] }, cycleId: 'cyc_1' },
      data: { cycleId: 'cyc_next' },
    });

    expect(mocks.notificationCreateManyCalls).toHaveLength(1);
    const notifArgs = mocks.notificationCreateManyCalls[0];
    expect(notifArgs.skipDuplicates).toBe(true);
    expect(notifArgs.data).toHaveLength(IN_TX_NOTIFICATION_CAP);
    expect(notifArgs.data[0]).toMatchObject({
      type: NotificationType.PROJECT_MILESTONE_SHIPPED,
      sourceId: 'milestone:ms_new_1',
      actorId: null,
      metadata: { showcaseSlug: 'apollo-core', title: 'Sprint 6', shippedIssuesCount: 1 },
    });

    expect(mocks.eventCreateManyCalls).toHaveLength(1);
    const events = mocks.eventCreateManyCalls[0].data;
    const overflow = events.find((e: any) => e.eventType === 'milestone.fanout_notifications');
    expect(overflow.payload).toEqual({ milestoneId: 'ms_new_1' });

    expect(mocks.mockEventServiceEmit).not.toHaveBeenCalled();
    expect(mocks.mockPublishToQueue).toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    expect(mocks.mockInvalidateProjectShowcases).toHaveBeenCalledWith(['proj_1']);
    warnSpy.mockRestore();
  });

  it('retries up to 3 attempts on P2034 and succeeds', async () => {
    const mocks = setupMocks({
      lockedCycle: { id: 'cyc_1', projectId: 'proj_1', name: 'Sprint Retry', status: 'ACTIVE' },
      issues: [],
      txFailuresBeforeSuccess: 2,
    });

    const { cycleService } = await import('../services/cycle.service.js');
    const res = await cycleService.completeCycle('cyc_1', 'proj_1', 'actor_1');

    expect(res.alreadyCompleted).toBe(false);
    expect(mocks.getAttemptCount()).toBe(3);
  });
});
