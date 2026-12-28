import 'dotenv/config';
import crypto from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  NotificationType,
  OnboardingArtifactStatus,
  OnboardingJobKind,
  OnboardingJobStatus,
  ProjectRole,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import { projectMemberService } from '../services/projectMember.service.js';
import {
  claimDueJob,
  redactAndTruncateError,
} from '../services/onboarding/dispatch/generationQueue.js';
import {
  clearHandlers,
  registerHandler,
  runPollerTick,
} from '../services/onboarding/dispatch/dbPoller.js';
import { finalizeJob } from '../services/onboarding/dispatch/finalize.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(
    `ABORT: onboardingDispatch.integration.test.ts requires a non-production DATABASE_URL (got host: ${dbHost || 'empty'})`
  );
}

const RUN_ID = `obdisp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const shortHex = crypto.randomBytes(4).toString('hex');

const fakePayload = (tag: string) => ({
  content: { summary: `fake brief ${tag}` },
  sourceSnapshot: { tag },
  generationModel: 'fake-model',
  usedFallback: false,
});

describe('Phase 2a — onboarding dispatch reliability (real DB)', () => {
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const createdProjectIds: string[] = [];

  let workspaceId: string;
  let projectId: string;
  let moduleAId: string;
  let moduleBId: string;

  let adminUser: { id: string };
  let wsMemberLead: { id: string };
  let users: Record<string, { id: string }> = {};

  async function mkUser(suffix: string) {
    const user = await prisma.user.create({
      data: {
        email: `${RUN_ID}_${suffix}@example.test`,
        username: `ob_${shortHex}_${suffix}`.toLowerCase().slice(0, 28),
        name: `OB ${suffix}`,
      },
      select: { id: true },
    });
    createdUserIds.push(user.id);
    return user;
  }

  beforeAll(async () => {
    adminUser = await mkUser('adm');
    wsMemberLead = await mkUser('leadm');
    const keys = ['cjoin', 'crash', 'lease', 'stale', 'retry', 'poll', 'lock', 'mentee', 'mema', 'race'];
    for (const k of keys) {
      users[k] = await mkUser(k);
    }

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${RUN_ID}`,
        slug: `${RUN_ID}-ws`,
        ownerId: adminUser.id,
        members: {
          createMany: {
            data: [
              { userId: adminUser.id, role: WorkspaceRole.ADMIN },
              { userId: wsMemberLead.id, role: WorkspaceRole.MEMBER },
              ...keys.map((k) => ({ userId: users[k].id, role: WorkspaceRole.MEMBER })),
            ],
          },
        },
      },
      select: { id: true },
    });
    workspaceId = ws.id;
    createdWorkspaceIds.push(ws.id);

    const project = await prisma.project.create({
      data: {
        workspaceId,
        name: `Proj ${RUN_ID}`,
        slug: `B${RUN_ID.slice(-6).toUpperCase()}`,
        createdBy: adminUser.id,
        members: {
          create: {
            userId: adminUser.id,
            role: ProjectRole.ADMIN,
          },
        },
      },
      select: { id: true },
    });
    projectId = project.id;
    createdProjectIds.push(project.id);

    const [modA, modB] = await Promise.all([
      prisma.module.create({ data: { projectId, name: `ModA ${RUN_ID}` }, select: { id: true } }),
      prisma.module.create({ data: { projectId, name: `ModB ${RUN_ID}` }, select: { id: true } }),
    ]);
    moduleAId = modA.id;
    moduleBId = modB.id;
  }, 60000);

  afterEach(async () => {
    clearHandlers();
    await prisma.onboardingGenerationJob.deleteMany({ where: { projectId } });
  }, 30000);

  afterAll(async () => {
    clearHandlers();
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
    }
    if (createdProjectIds.length > 0 || createdWorkspaceIds.length > 0 || createdUserIds.length > 0) {
      await prisma.event.deleteMany({
        where: {
          OR: [
            { projectId: { in: createdProjectIds } },
            { workspaceId: { in: createdWorkspaceIds } },
            { actorId: { in: createdUserIds } },
          ],
        },
      });
    }
    if (createdProjectIds.length > 0) {
      await prisma.project.deleteMany({
        where: { id: { in: createdProjectIds } },
      });
    }
    if (createdWorkspaceIds.length > 0) {
      await prisma.workspace.deleteMany({
        where: { id: { in: createdWorkspaceIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  }, 60000);

  it('0a. removeMember clears leadId for non-admin lead, preserves it for workspace ADMIN lead, and updateMember syncs module only', async () => {
    // Add non-admin lead to project
    await projectMemberService.addMember(projectId, adminUser.id, {
      userId: wsMemberLead.id,
      role: ProjectRole.MEMBER,
      assignedModuleId: moduleAId,
    });
    // Add mentee with wsMemberLead as lead
    await projectMemberService.addMember(projectId, adminUser.id, {
      userId: users.mentee.id,
      role: ProjectRole.MEMBER,
      assignedModuleId: moduleAId,
      leadId: wsMemberLead.id,
    });

    // updateMember assignedModuleId syncs brief only (no version bump, no extra job)
    await projectMemberService.updateMember(projectId, users.mentee.id, adminUser.id, {
      assignedModuleId: moduleBId,
    });
    const briefAfterModSync = await prisma.onboardingBrief.findUnique({
      where: { projectId_userId: { projectId, userId: users.mentee.id } },
    });
    const jobsAfterModSync = await prisma.onboardingGenerationJob.findMany({
      where: { projectId, userId: users.mentee.id },
    });
    expect(briefAfterModSync?.assignedModuleId).toBe(moduleBId);
    expect(briefAfterModSync?.version).toBe(1);
    expect(jobsAfterModSync).toHaveLength(1);

    // Removing non-admin lead clears mentee.leadId
    await projectMemberService.removeMember(projectId, wsMemberLead.id, adminUser.id);
    const menteeAfterNonAdminLeadRemoved = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: users.mentee.id } },
    });
    expect(menteeAfterNonAdminLeadRemoved?.leadId).toBeNull();

    // Workspace ADMIN lead remains eligible even if removed from project_members
    await projectMemberService.updateMember(projectId, users.mentee.id, adminUser.id, {
      leadId: adminUser.id,
    });
    await projectMemberService.removeMember(projectId, adminUser.id, adminUser.id);
    const menteeAfterAdminRemoved = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: users.mentee.id } },
    });
    expect(menteeAfterAdminRemoved?.leadId).toBe(adminUser.id);

    // Restore adminUser ProjectMember row
    await projectMemberService.addMember(projectId, adminUser.id, {
      userId: adminUser.id,
      role: ProjectRole.ADMIN,
      onboardingEnabled: false,
    });
  }, 120000);

  it('1. Concurrent duplicate join -> 1 member, 1 brief, 1 job', async () => {
    const results = await Promise.allSettled([
      projectMemberService.addMember(projectId, adminUser.id, { userId: users.cjoin.id }),
      projectMemberService.addMember(projectId, adminUser.id, { userId: users.cjoin.id }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0].reason as Error).name).toBe('ConflictError');

    const [members, briefs, jobs] = await Promise.all([
      prisma.projectMember.count({ where: { projectId, userId: users.cjoin.id } }),
      prisma.onboardingBrief.count({ where: { projectId, userId: users.cjoin.id } }),
      prisma.onboardingGenerationJob.count({ where: { projectId, userId: users.cjoin.id } }),
    ]);
    expect({ members, briefs, jobs }).toEqual({ members: 1, briefs: 1, jobs: 1 });
  }, 60000);

  it('2a & 2b. Crash recovery: pending brief picked up on tick; expired CLAIMED lease reclaimed with exactly 1 notification', async () => {
    await projectMemberService.addMember(projectId, adminUser.id, { userId: users.crash.id });
    const pendingBefore = await prisma.onboardingBrief.findUnique({
      where: { projectId_userId: { projectId, userId: users.crash.id } },
    });
    expect(pendingBefore?.status).toBe(OnboardingArtifactStatus.PENDING);

    registerHandler(OnboardingJobKind.DAY0_BRIEF, async (job) => fakePayload(`crash-${job.userId}`));
    const tickA = await runPollerTick('inst-crash-a');
    expect(tickA.ran).toBe(true);
    expect(tickA.finalized).toBe(true);

    const briefA = await prisma.onboardingBrief.findUnique({
      where: { projectId_userId: { projectId, userId: users.crash.id } },
    });
    const notifsA = await prisma.notification.count({
      where: { userId: users.crash.id, type: NotificationType.ONBOARDING_BRIEF_READY },
    });
    expect(briefA?.status).toBe(OnboardingArtifactStatus.READY);
    expect(notifsA).toBe(1);

    // 2b: Expired CLAIMED lease recovery
    await projectMemberService.addMember(projectId, adminUser.id, { userId: users.lease.id });
    const jobLease = await prisma.onboardingGenerationJob.findFirstOrThrow({
      where: { projectId, userId: users.lease.id },
    });
    await prisma.onboardingGenerationJob.update({
      where: { id: jobLease.id },
      data: {
        status: OnboardingJobStatus.CLAIMED,
        leaseOwner: 'dead-worker-1',
        leaseExpiresAt: new Date(Date.now() - 60_000),
        attemptCount: 1,
      },
    });

    const tickB = await runPollerTick('inst-crash-b');
    expect(tickB.ran).toBe(true);
    expect(tickB.jobId).toBe(jobLease.id);
    expect(tickB.finalized).toBe(true);

    const reclaimedJob = await prisma.onboardingGenerationJob.findUnique({
      where: { id: jobLease.id },
    });
    const notifsB = await prisma.notification.count({
      where: { userId: users.lease.id, type: NotificationType.ONBOARDING_BRIEF_READY },
    });
    expect(reclaimedJob?.status).toBe(OnboardingJobStatus.COMPLETED);
    expect(reclaimedJob?.attemptCount).toBe(2);
    expect(notifsB).toBe(1);
  }, 60000);

  it('3. Removal-vs-finalization race (20 iterations) preserves strict invariant every time', async () => {
    const outcomes: Array<{
      iteration: number;
      winner: 'removal' | 'finalization';
      finalized: boolean;
      briefStatus: string | undefined;
      jobStatus: string | undefined;
      notifications: number;
    }> = [];

    for (let i = 1; i <= 20; i++) {
      // Ensure clean slate for iteration
      await prisma.notification.deleteMany({ where: { userId: users.race.id } });
      await prisma.onboardingGenerationJob.deleteMany({ where: { projectId, userId: users.race.id } });

      await projectMemberService.addMember(projectId, adminUser.id, { userId: users.race.id });
      const claimed = await claimDueJob(`race-worker-${i}`, [OnboardingJobKind.DAY0_BRIEF]);
      expect(claimed).not.toBeNull();
      expect(claimed!.userId).toBe(users.race.id);

      const [delRes, finRes] = await Promise.allSettled([
        projectMemberService.removeMember(projectId, users.race.id, adminUser.id),
        finalizeJob(claimed!, fakePayload(`race-${i}`)),
      ]);

      expect(delRes.status).toBe('fulfilled');
      expect(finRes.status).toBe('fulfilled');

      const finValue = (finRes as PromiseFulfilledResult<Awaited<ReturnType<typeof finalizeJob>>>).value;
      const [memberAfter, briefAfter, jobAfter, notifCount] = await Promise.all([
        prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: users.race.id } } }),
        prisma.onboardingBrief.findUnique({ where: { projectId_userId: { projectId, userId: users.race.id } } }),
        prisma.onboardingGenerationJob.findUnique({ where: { id: claimed!.id } }),
        prisma.notification.count({ where: { userId: users.race.id, type: NotificationType.ONBOARDING_BRIEF_READY } }),
      ]);

      // Member must be removed after every iteration
      expect(memberAfter).toBeNull();
      // Brief must NEVER stay READY after removal
      expect(briefAfter?.status).toBe(OnboardingArtifactStatus.ARCHIVED);

      if (finValue.finalized) {
        // Finalization won lock first, then removal archived it
        expect(jobAfter?.status).toBe(OnboardingJobStatus.COMPLETED);
        expect(notifCount).toBe(1);
        outcomes.push({
          iteration: i,
          winner: 'finalization',
          finalized: true,
          briefStatus: briefAfter?.status,
          jobStatus: jobAfter?.status,
          notifications: notifCount,
        });
      } else {
        // Removal won lock first: 0 notifications, job CANCELLED
        expect(jobAfter?.status).toBe(OnboardingJobStatus.CANCELLED);
        expect(notifCount).toBe(0);
        outcomes.push({
          iteration: i,
          winner: 'removal',
          finalized: false,
          briefStatus: briefAfter?.status,
          jobStatus: jobAfter?.status,
          notifications: notifCount,
        });
      }
    }

    const removalWins = outcomes.filter((o) => o.winner === 'removal').length;
    const finalizationWins = outcomes.filter((o) => o.winner === 'finalization').length;
    console.log('[RACE SUMMARY]', JSON.stringify({ total: outcomes.length, removalWins, finalizationWins }));
    console.log('[RACE ITERATIONS]', JSON.stringify(outcomes));
  }, 360000);

  it('4. Retry backoff and terminal FAILED after maxAttempts with redacted error', async () => {
    await projectMemberService.addMember(projectId, adminUser.id, { userId: users.retry.id });
    const job = await prisma.onboardingGenerationJob.findFirstOrThrow({
      where: { projectId, userId: users.retry.id },
    });
    // Set maxAttempts = 2 for fast deterministic verification
    await prisma.onboardingGenerationJob.update({
      where: { id: job.id },
      data: { maxAttempts: 2 },
    });

    const longSecretErr = `boom postgres://user:pass@secret.host/db sk-1234567890abcdef email@example.com ${'x'.repeat(400)}`;
    const redactedSample = redactAndTruncateError(longSecretErr);
    expect(redactedSample).not.toContain('pass@secret.host');
    expect(redactedSample).not.toContain('sk-1234567890abcdef');
    expect(redactedSample).not.toContain('email@example.com');
    expect(redactedSample.length).toBeLessThanOrEqual(300);

    registerHandler(OnboardingJobKind.DAY0_BRIEF, async () => {
      throw new Error(longSecretErr);
    });

    const t1 = await runPollerTick('inst-retry');
    expect(t1.retried).toBe(true);
    expect(t1.terminal).toBeUndefined();

    const after1 = await prisma.onboardingGenerationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after1.status).toBe(OnboardingJobStatus.FAILED);
    expect(after1.attemptCount).toBe(1);
    // Compare DB-clock timestamps (nextRetryAt - updatedAt) to avoid local/Neon clock skew
    expect(after1.nextRetryAt.getTime() - after1.updatedAt.getTime()).toBeGreaterThanOrEqual(14_000);
    expect(after1.lastError).not.toContain('pass@secret.host');
    expect((after1.lastError || '').length).toBeLessThanOrEqual(300);

    // Move nextRetryAt well into the past and run final attempt -> terminal FAILED
    await prisma.onboardingGenerationJob.update({
      where: { id: job.id },
      data: { nextRetryAt: new Date(Date.now() - 60_000) },
    });

    const t2 = await runPollerTick('inst-retry');
    expect(t2.terminal).toBe(true);

    const after2 = await prisma.onboardingGenerationJob.findUniqueOrThrow({ where: { id: job.id } });
    const briefAfter = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: users.retry.id } },
    });
    expect(after2.status).toBe(OnboardingJobStatus.FAILED);
    expect(after2.attemptCount).toBe(2);
    expect(briefAfter.status).toBe(OnboardingArtifactStatus.FAILED);

    // Next tick must NOT reclaim terminal job
    const t3 = await runPollerTick('inst-retry');
    expect(t3.ran).toBe(false);
  }, 120000);

  it('5. Stale finalization after remove+rejoin writes nothing to new brief or notifications', async () => {
    await projectMemberService.addMember(projectId, adminUser.id, { userId: users.stale.id });
    const oldClaim = await claimDueJob('old-worker', [OnboardingJobKind.DAY0_BRIEF]);
    expect(oldClaim).not.toBeNull();

    // Remove and re-add member -> new joinedAt, bumped version (v2), new job
    await projectMemberService.removeMember(projectId, users.stale.id, adminUser.id);
    await new Promise((r) => setTimeout(r, 25));
    await projectMemberService.addMember(projectId, adminUser.id, { userId: users.stale.id });

    const newBriefBefore = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: users.stale.id } },
    });
    expect(newBriefBefore.version).toBe(2);
    expect(newBriefBefore.status).toBe(OnboardingArtifactStatus.PENDING);

    // Old worker tries to finalize v1
    const res = await finalizeJob(oldClaim!, fakePayload('stale-v1'));
    expect(res.finalized).toBe(false);

    const newBriefAfter = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: users.stale.id } },
    });
    const notifs = await prisma.notification.count({
      where: { userId: users.stale.id, type: NotificationType.ONBOARDING_BRIEF_READY },
    });
    expect(newBriefAfter.status).toBe(OnboardingArtifactStatus.PENDING);
    expect(newBriefAfter.version).toBe(2);
    expect(newBriefAfter.content).toBeNull();
    expect(notifs).toBe(0);

    await prisma.onboardingGenerationJob.deleteMany({
      where: { projectId, userId: users.stale.id },
    });
  }, 60000);

  it('6. Poller never overlaps ticks and two instanceIds never both claim the same job', async () => {
    await projectMemberService.addMember(projectId, adminUser.id, { userId: users.lock.id });

    // Multi-instance exclusivity on 1 due job
    const [claimA, claimB] = await Promise.all([
      claimDueJob('inst-A', [OnboardingJobKind.DAY0_BRIEF]),
      claimDueJob('inst-B', [OnboardingJobKind.DAY0_BRIEF]),
    ]);
    const winners = [claimA, claimB].filter(Boolean);
    expect(winners).toHaveLength(1);

    // Clean up and test non-overlapping poller ticks
    await prisma.onboardingGenerationJob.deleteMany({
      where: { projectId, userId: users.lock.id },
    });
    await projectMemberService.addMember(projectId, adminUser.id, { userId: users.poll.id });

    let releaseHandler!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseHandler = resolve;
    });
    let enteredHandler!: () => void;
    const startedPromise = new Promise<void>((resolve) => {
      enteredHandler = resolve;
    });

    registerHandler(OnboardingJobKind.DAY0_BRIEF, async () => {
      enteredHandler();
      await gate;
      return fakePayload('poll-overlap');
    });

    const firstTick = runPollerTick('inst-overlap');
    await startedPromise;

    const overlappingTick = await runPollerTick('inst-overlap');
    expect(overlappingTick).toEqual({
      ran: false,
      skipped: true,
      reason: 'tick_in_flight',
    });

    releaseHandler();
    const firstResult = await firstTick;
    expect(firstResult.ran).toBe(true);
    expect(firstResult.finalized).toBe(true);
  }, 120000);
});
