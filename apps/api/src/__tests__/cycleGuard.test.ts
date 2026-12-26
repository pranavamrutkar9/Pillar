import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assertCycleAssignable } from '../lib/cycleGuard.js';

describe('assertCycleAssignable', () => {
  const makeTx = (rows: Array<{ id: string; projectId: string; status: string }>) =>
    ({
      $queryRaw: vi.fn(async () => rows),
    }) as any;

  it('allows PLANNED and ACTIVE cycles belonging to the same project', async () => {
    for (const status of ['PLANNED', 'ACTIVE']) {
      const tx = makeTx([{ id: 'cyc_1', projectId: 'proj_1', status }]);
      await expect(assertCycleAssignable(tx, 'cyc_1', 'proj_1')).resolves.toEqual({
        id: 'cyc_1',
        projectId: 'proj_1',
        status,
      });
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    }
  });

  it('throws BadRequestError for missing, cross-project, COMPLETED, and CANCELLED cycles', async () => {
    await expect(assertCycleAssignable(makeTx([]), 'missing', 'proj_1')).rejects.toMatchObject({
      name: 'BadRequestError',
    });

    await expect(
      assertCycleAssignable(
        makeTx([{ id: 'cyc_other', projectId: 'proj_2', status: 'ACTIVE' }]),
        'cyc_other',
        'proj_1'
      )
    ).rejects.toMatchObject({ name: 'BadRequestError' });

    for (const blockedStatus of ['COMPLETED', 'CANCELLED']) {
      await expect(
        assertCycleAssignable(
          makeTx([{ id: 'cyc_1', projectId: 'proj_1', status: blockedStatus }]),
          'cyc_1',
          'proj_1'
        )
      ).rejects.toMatchObject({ name: 'BadRequestError' });
    }
  });
});

describe('Issue.cycleId callers enforce assertCycleAssignable', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('rejects assigning an issue to a COMPLETED cycle in createIssue and updateIssue', async () => {
    const mockTx = {
      $queryRaw: vi.fn(async () => [
        { id: 'cyc_done', projectId: 'proj_1', status: 'COMPLETED' },
      ]),
      issue: {
        findUnique: vi.fn(async () => ({
          id: 'iss_1',
          projectId: 'proj_1',
          cycleId: null,
          moduleId: null,
        })),
        create: vi.fn(),
        update: vi.fn(),
      },
      project: { update: vi.fn() },
    };

    vi.doMock('../db/client.js', () => ({
      prisma: {
        $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTx)),
      },
    }));
    vi.doMock('../services/event.service.js', () => ({
      eventService: { emit: vi.fn() },
    }));
    vi.doMock('../services/activity.service.js', () => ({
      activityService: { createActivityPayload: vi.fn() },
    }));

    const { issueService } = await import('../services/issue.service.js');

    await expect(
      issueService.createIssue('proj_1', 'user_1', {
        title: 'Blocked',
        statusId: 'stat_1',
        priority: 'MEDIUM',
        cycleId: 'cyc_done',
      } as any)
    ).rejects.toMatchObject({ name: 'BadRequestError' });
    expect(mockTx.issue.create).not.toHaveBeenCalled();

    await expect(
      issueService.updateIssue('iss_1', 'user_1', { cycleId: 'cyc_done' })
    ).rejects.toMatchObject({ name: 'BadRequestError' });
    expect(mockTx.issue.update).not.toHaveBeenCalled();
  });
});
