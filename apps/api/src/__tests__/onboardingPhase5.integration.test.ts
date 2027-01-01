import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { encode } from 'next-auth/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AdrStatus,
  NotificationType,
  OnboardingArtifactStatus,
  OnboardingEntityType,
  OnboardingJobKind,
  OnboardingJobStatus,
  Priority,
  ProjectRole,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import onboardingRouter from '../routes/onboarding.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { runDueReadinessCheck } from '../services/onboarding/readinessScheduler.js';
import {
  cancelJobsFor,
  claimDueJob,
  enqueueJob,
} from '../services/onboarding/dispatch/generationQueue.js';
import { finalizeJob } from '../services/onboarding/dispatch/finalize.js';
import { generateDay7Readiness } from '../services/onboarding/generateDay7Readiness.js';
import { projectMemberService } from '../services/projectMember.service.js';
import type { StructuredProviderLike } from '../services/onboarding/generateDay0Brief.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(
    `ABORT: onboardingPhase5.integration.test.ts requires a non-production DATABASE_URL (got host: ${dbHost || 'empty'})`
  );
}

const RUN_ID = `obp5_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const shortHex = crypto.randomBytes(4).toString('hex');
const SECRET = process.env.NEXTAUTH_SECRET || 'phase5-test-secret';
process.env.NEXTAUTH_SECRET = SECRET;

async function makeToken(user: { id: string; email: string }): Promise<string> {
  return encode({ secret: SECRET, token: { sub: user.id, email: user.email } });
}

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Phase 5 — Scheduler enrollment guard & named Day 7 edge-case tests (real DB)', () => {
  let server: http.Server;
  let baseUrl: string;

  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const createdProjectIds: string[] = [];

  const neverProvider: StructuredProviderLike = {
    callStructured: vi.fn(async () => {
      throw new Error('Provider must NOT be called in this test');
    }),
  };

  async function mkUser(suffix: string, name: string) {
    const user = await prisma.user.create({
      data: {
        email: `${RUN_ID}_${suffix}@private-domain.test`,
        username: `p5_${shortHex}_${suffix}`.toLowerCase().slice(0, 28),
        name,
      },
      select: { id: true, email: true },
    });
    createdUserIds.push(user.id);
    return { ...user, token: await makeToken(user) };
  }

  async function mkProject(label: string, creatorId: string, memberUserIds: string[] = []) {
    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${RUN_ID} ${label}`,
        slug: `${RUN_ID}-${label}-ws`.toLowerCase(),
        ownerId: creatorId,
        members: {
          createMany: {
            data: [
              { userId: creatorId, role: WorkspaceRole.ADMIN },
              ...memberUserIds.map((id) => ({ userId: id, role: WorkspaceRole.MEMBER })),
            ],
          },
        },
      },
      select: { id: true },
    });
    createdWorkspaceIds.push(ws.id);

    const project = await prisma.project.create({
      data: {
        workspaceId: ws.id,
        name: `Proj ${RUN_ID} ${label}`,
        slug: `P${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        createdBy: creatorId,
        issueStatuses: {
          create: { name: 'Todo', position: 1, isDefault: true, isDone: false },
        },
      },
      include: { issueStatuses: true },
    });
    createdProjectIds.push(project.id);
    return { workspaceId: ws.id, projectId: project.id, todoStatusId: project.issueStatuses[0].id };
  }

  async function apiReq(
    method: string,
    urlPath: string,
    headers: Record<string, string> = {},
    body?: unknown
  ) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        ...headers,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/projects/:projectId/onboarding', onboardingRouter);
    app.use(errorHandler);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 60000);

  beforeEach(async () => {
    // Isolate each test from PENDING jobs left behind by earlier tests in this file
    if (createdProjectIds.length > 0) {
      await prisma.onboardingGenerationJob.updateMany({
        where: {
          projectId: { in: createdProjectIds },
          status: { in: [OnboardingJobStatus.PENDING, OnboardingJobStatus.FAILED, OnboardingJobStatus.CLAIMED] },
        },
        data: { status: OnboardingJobStatus.CANCELLED },
      });
    }
  }, 60000);

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    if (createdProjectIds.length > 0) {
      await prisma.contribution.deleteMany({ where: { projectId: { in: createdProjectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }
    if (createdWorkspaceIds.length > 0) {
      await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await prisma.$disconnect();
  }, 60000);

  it('Part 0a: member with no OnboardingBrief is never scheduled', async () => {
    const admin = await mkUser('0a_adm', 'Admin 0a');
    const joiner = await mkUser('0a_j', 'Joiner NoBrief');
    const { projectId } = await mkProject('p0a', admin.id, [joiner.id]);

    await prisma.projectMember.create({
      data: {
        projectId,
        userId: joiner.id,
        role: ProjectRole.MEMBER,
        onboardingEnabled: true,
        joinedAt: new Date(Date.now() - 8 * DAY_MS),
      },
    });

    const result = await runDueReadinessCheck({ projectId });
    const reports = await prisma.onboardingReadinessReport.count({ where: { projectId } });
    const jobs = await prisma.onboardingGenerationJob.count({ where: { projectId } });
    const notifs = await prisma.notification.count({ where: { userId: joiner.id } });
    console.log('[P5_PART0A_NO_BRIEF]', JSON.stringify({ result, reports, jobs, notifs }));

    expect(result).toEqual({ found: 0, enqueued: 0, skipped: 0 });
    expect(reports).toBe(0);
    expect(jobs).toBe(0);
    expect(notifs).toBe(0);
  }, 60000);

  it('Part 0b: member with OnboardingBrief but joinedAt 31 days ago is never scheduled', async () => {
    const admin = await mkUser('0b_adm', 'Admin 0b');
    const joiner = await mkUser('0b_j', 'Joiner Old31d');
    const { projectId } = await mkProject('p0b', admin.id, [joiner.id]);
    const joined31dAgo = new Date(Date.now() - 31 * DAY_MS);

    await prisma.projectMember.create({
      data: {
        projectId,
        userId: joiner.id,
        role: ProjectRole.MEMBER,
        onboardingEnabled: true,
        joinedAt: joined31dAgo,
      },
    });
    await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: joiner.id,
        memberJoinedAt: joined31dAgo,
        status: OnboardingArtifactStatus.READY,
        version: 1,
      },
    });

    const result = await runDueReadinessCheck({ projectId });
    const reports = await prisma.onboardingReadinessReport.count({ where: { projectId } });
    const jobs = await prisma.onboardingGenerationJob.count({ where: { projectId } });
    console.log('[P5_PART0B_31D_OLD]', JSON.stringify({ result, reports, jobs }));

    expect(result).toEqual({ found: 0, enqueued: 0, skipped: 0 });
    expect(reports).toBe(0);
    expect(jobs).toBe(0);
  }, 60000);

  it('Part 0c: member with OnboardingBrief and joinedAt 8 days ago is scheduled exactly once across 5 concurrent runs', async () => {
    const admin = await mkUser('0c_adm', 'Admin 0c');
    const joiner = await mkUser('0c_j', 'Joiner Enrolled8d');
    const { projectId } = await mkProject('p0c', admin.id, [joiner.id]);
    const joined8dAgo = new Date(Date.now() - 8 * DAY_MS);

    await prisma.projectMember.createMany({
      data: [
        {
          projectId,
          userId: admin.id,
          role: ProjectRole.ADMIN,
          onboardingEnabled: false,
          joinedAt: joined8dAgo,
        },
        {
          projectId,
          userId: joiner.id,
          role: ProjectRole.MEMBER,
          onboardingEnabled: true,
          joinedAt: joined8dAgo,
        },
      ],
    });
    await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: joiner.id,
        memberJoinedAt: joined8dAgo,
        status: OnboardingArtifactStatus.READY,
        version: 1,
      },
    });

    const runs = await Promise.all([
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
    ]);
    const reports = await prisma.onboardingReadinessReport.count({ where: { projectId } });
    const jobs = await prisma.onboardingGenerationJob.count({
      where: { projectId, kind: OnboardingJobKind.DAY7_READINESS },
    });
    console.log('[P5_PART0C_CONCURRENT_5X]', JSON.stringify({ runs, reports, jobs }));

    expect(runs.reduce((s, r) => s + r.enqueued, 0)).toBe(1);
    expect(reports).toBe(1);
    expect(jobs).toBe(1);
  }, 90000);

  it('Part 0d: pre-existing rows seeded like production (members without briefs) produce zero jobs, reports, and notifications', async () => {
    const admin = await mkUser('0d_adm', 'Admin Legacy');
    const legacy1 = await mkUser('0d_l1', 'Legacy One');
    const legacy2 = await mkUser('0d_l2', 'Legacy Two');
    const legacy3 = await mkUser('0d_l3', 'Legacy Three');
    const { projectId } = await mkProject('p0d', admin.id, [legacy1.id, legacy2.id, legacy3.id]);

    await prisma.projectMember.createMany({
      data: [
        {
          projectId,
          userId: admin.id,
          role: ProjectRole.ADMIN,
          onboardingEnabled: true,
          joinedAt: new Date(Date.now() - 20 * DAY_MS),
        },
        {
          projectId,
          userId: legacy1.id,
          role: ProjectRole.MEMBER,
          onboardingEnabled: true,
          joinedAt: new Date(Date.now() - 10 * DAY_MS),
        },
        {
          projectId,
          userId: legacy2.id,
          role: ProjectRole.MEMBER,
          onboardingEnabled: true,
          joinedAt: new Date(Date.now() - 18 * DAY_MS),
        },
        {
          projectId,
          userId: legacy3.id,
          role: ProjectRole.MEMBER,
          onboardingEnabled: true,
          joinedAt: new Date(Date.now() - 90 * DAY_MS),
        },
      ],
    });

    const result = await runDueReadinessCheck({ projectId });
    const reports = await prisma.onboardingReadinessReport.count({ where: { projectId } });
    const jobs = await prisma.onboardingGenerationJob.count({ where: { projectId } });
    const notifs = await prisma.notification.count({
      where: { userId: { in: [admin.id, legacy1.id, legacy2.id, legacy3.id] } },
    });
    console.log('[P5_PART0D_LEGACY_PROD_LIKE]', JSON.stringify({ result, reports, jobs, notifs }));

    expect(result).toEqual({ found: 0, enqueued: 0, skipped: 0 });
    expect(reports).toBe(0);
    expect(jobs).toBe(0);
    expect(notifs).toBe(0);
  }, 60000);

  it('2a. Empty member (no activity) -> report READY with INSUFFICIENT_EVIDENCE, never FAILED', async () => {
    const admin = await mkUser('2a_adm', 'Admin 2a');
    const joiner = await mkUser('2a_j', 'Joiner Empty');
    const { projectId } = await mkProject('p2a', admin.id, [joiner.id]);
    const joined8dAgo = new Date(Date.now() - 8 * DAY_MS);

    await prisma.projectMember.create({
      data: {
        projectId,
        userId: joiner.id,
        role: ProjectRole.MEMBER,
        onboardingEnabled: true,
        joinedAt: joined8dAgo,
      },
    });
    await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: joiner.id,
        memberJoinedAt: joined8dAgo,
        status: OnboardingArtifactStatus.READY,
        version: 1,
      },
    });

    await runDueReadinessCheck({ projectId });
    const job = await claimDueJob('p5-2a', [OnboardingJobKind.DAY7_READINESS]);
    expect(job).not.toBeNull();
    expect(job!.projectId).toBe(projectId);

    const payload = await generateDay7Readiness(job!, { provider: neverProvider });
    expect(payload.activityLevel).toBe('INSUFFICIENT_EVIDENCE');
    expect(payload.generationModel).toBe('deterministic-empty');
    expect(neverProvider.callStructured).not.toHaveBeenCalled();

    const fin = await finalizeJob(job!, payload);
    expect(fin.finalized).toBe(true);

    const report = await prisma.onboardingReadinessReport.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joiner.id } },
    });
    expect(report.status).toBe(OnboardingArtifactStatus.READY);
    expect(report.activityLevel).toBe('INSUFFICIENT_EVIDENCE');
    expect(report.status).not.toBe(OnboardingArtifactStatus.FAILED);
  }, 60000);

  it('2b. Manual preview: 429 within 5 minutes (DB clock); <3 days elapsed yields INSUFFICIENT_EVIDENCE; old content stays visible while PENDING', async () => {
    const admin = await mkUser('2b_adm', 'Admin 2b');
    const joiner = await mkUser('2b_j', 'Joiner Preview');
    const { projectId } = await mkProject('p2b', admin.id, [joiner.id]);
    const joined1dAgo = new Date(Date.now() - 1 * DAY_MS);

    await prisma.projectMember.create({
      data: {
        projectId,
        userId: joiner.id,
        role: ProjectRole.MEMBER,
        onboardingEnabled: true,
        joinedAt: joined1dAgo,
      },
    });

    const first = await apiReq('POST', `/api/projects/${projectId}/onboarding/readiness/generate`, {
      Authorization: `Bearer ${joiner.token}`,
    });
    expect(first.status).toBe(202);

    const cooldown = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/readiness/generate`,
      { Authorization: `Bearer ${joiner.token}` }
    );
    expect(cooldown.status).toBe(429);
    expect(cooldown.json?.error?.retryAfterSeconds).toBeGreaterThan(0);

    const job1 = await claimDueJob('p5-2b-1', [OnboardingJobKind.DAY7_READINESS]);
    expect(job1).not.toBeNull();
    expect(job1!.projectId).toBe(projectId);

    // Seed an exploration event so we prove <3 days forces INSUFFICIENT_EVIDENCE even with activity
    const adr = await prisma.adr.create({
      data: {
        projectId,
        authorId: admin.id,
        title: 'Preview ADR',
        context: 'ctx',
        decision: 'dec',
        status: AdrStatus.ACCEPTED,
      },
      select: { id: true },
    });
    await prisma.onboardingExplorationEvent.create({
      data: {
        projectId,
        userId: joiner.id,
        entityType: OnboardingEntityType.ADR,
        entityId: adr.id,
        viewDate: new Date(),
        firstAt: new Date(),
        lastAt: new Date(),
      },
    });

    const gen1 = await generateDay7Readiness(job1!, { provider: neverProvider });
    expect(gen1.activityLevel).toBe('INSUFFICIENT_EVIDENCE');
    const fin1 = await finalizeJob(job1!, gen1);
    expect(fin1.finalized).toBe(true);

    // Backdate the job createdAt > 5 minutes ago via DB clock so regeneration is allowed
    await prisma.$executeRaw`
      UPDATE "onboarding_generation_jobs"
      SET "createdAt" = NOW() - INTERVAL '6 minutes'
      WHERE "projectId" = ${projectId} AND "userId" = ${joiner.id} AND "kind" = 'DAY7_READINESS'
    `;

    const regen = await apiReq('POST', `/api/projects/${projectId}/onboarding/readiness/generate`, {
      Authorization: `Bearer ${joiner.token}`,
    });
    expect(regen.status).toBe(202);
    expect(regen.json.data.version).toBe(2);

    const pendingRead = await apiReq('GET', `/api/projects/${projectId}/onboarding/readiness`, {
      Authorization: `Bearer ${joiner.token}`,
    });
    expect(pendingRead.status).toBe(200);
    expect(pendingRead.json.data.report.status).toBe('PENDING');
    expect(pendingRead.json.data.report.joinerContent).not.toBeNull();
    expect(pendingRead.json.data.report.joinerContent.activityLevel).toBe('INSUFFICIENT_EVIDENCE');

    // Drain job2 so it doesn't leak to later tests
    const job2 = await claimDueJob('p5-2b-2', [OnboardingJobKind.DAY7_READINESS]);
    if (job2) {
      await prisma.onboardingGenerationJob.update({
        where: { id: job2.id },
        data: { status: OnboardingJobStatus.CANCELLED },
      });
    }
  }, 90000);

  it('2c. Member removed mid-flight -> no content written, no notification, job CANCELLED', async () => {
    const admin = await mkUser('2c_adm', 'Admin 2c');
    const joiner = await mkUser('2c_j', 'Joiner RemovedMid');
    const { projectId } = await mkProject('p2c', admin.id, [joiner.id]);
    const joined8dAgo = new Date(Date.now() - 8 * DAY_MS);

    await prisma.projectMember.createMany({
      data: [
        { projectId, userId: admin.id, role: ProjectRole.ADMIN, onboardingEnabled: false },
        {
          projectId,
          userId: joiner.id,
          role: ProjectRole.MEMBER,
          onboardingEnabled: true,
          joinedAt: joined8dAgo,
        },
      ],
    });
    await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: joiner.id,
        memberJoinedAt: joined8dAgo,
        status: OnboardingArtifactStatus.READY,
        version: 1,
      },
    });

    await runDueReadinessCheck({ projectId });
    const job = await claimDueJob('p5-2c', [OnboardingJobKind.DAY7_READINESS]);
    expect(job).not.toBeNull();
    expect(job!.projectId).toBe(projectId);

    const payload = await generateDay7Readiness(job!, { provider: neverProvider });
    // Remove member BEFORE finalizeJob runs
    await projectMemberService.removeMember(projectId, joiner.id, admin.id);

    const fin = await finalizeJob(job!, payload);
    expect(fin.finalized).toBe(false);

    const report = await prisma.onboardingReadinessReport.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joiner.id } },
    });
    const dbJob = await prisma.onboardingGenerationJob.findUniqueOrThrow({
      where: { id: job!.id },
    });
    const notifs = await prisma.notification.count({
      where: { userId: joiner.id, type: NotificationType.ONBOARDING_READINESS_READY },
    });

    expect(report.status).toBe(OnboardingArtifactStatus.ARCHIVED);
    expect(report.joinerContent).toBeNull();
    expect(report.leadContent).toBeNull();
    expect(dbJob.status).toBe(OnboardingJobStatus.CANCELLED);
    expect(notifs).toBe(0);
  }, 90000);

  it('2d. Stale version (regenerate bumps version) -> old in-flight job writes nothing', async () => {
    const admin = await mkUser('2d_adm', 'Admin 2d');
    const joiner = await mkUser('2d_j', 'Joiner StaleVer');
    const { projectId } = await mkProject('p2d', admin.id, [joiner.id]);
    const joined8dAgo = new Date(Date.now() - 8 * DAY_MS);

    await prisma.projectMember.createMany({
      data: [
        { projectId, userId: admin.id, role: ProjectRole.ADMIN, onboardingEnabled: false },
        {
          projectId,
          userId: joiner.id,
          role: ProjectRole.MEMBER,
          onboardingEnabled: true,
          joinedAt: joined8dAgo,
        },
      ],
    });
    await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: joiner.id,
        memberJoinedAt: joined8dAgo,
        status: OnboardingArtifactStatus.READY,
        version: 1,
      },
    });

    await runDueReadinessCheck({ projectId });
    const oldJob = await claimDueJob('p5-2d-old', [OnboardingJobKind.DAY7_READINESS]);
    expect(oldJob).not.toBeNull();
    expect(oldJob!.version).toBe(1);

    // Backdate oldJob createdAt to bypass 5-min cooldown, then bump version via regenerate
    await prisma.$executeRaw`
      UPDATE "onboarding_generation_jobs"
      SET "createdAt" = NOW() - INTERVAL '10 minutes'
      WHERE "id" = ${oldJob!.id}
    `;
    const regen = await apiReq('POST', `/api/projects/${projectId}/onboarding/readiness/generate`, {
      Authorization: `Bearer ${joiner.token}`,
    });
    expect(regen.status).toBe(202);
    expect(regen.json.data.version).toBe(2);

    // Old job attempts to finalize after version bumped to 2
    const stalePayload = await generateDay7Readiness(oldJob!, { provider: neverProvider });
    const fin = await finalizeJob(oldJob!, stalePayload);
    expect(fin.finalized).toBe(false);

    const report = await prisma.onboardingReadinessReport.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joiner.id } },
    });
    const oldDbJob = await prisma.onboardingGenerationJob.findUniqueOrThrow({
      where: { id: oldJob!.id },
    });
    const notifs = await prisma.notification.count({
      where: { userId: joiner.id, type: NotificationType.ONBOARDING_READINESS_READY },
    });

    expect(report.version).toBe(2);
    expect(report.status).toBe(OnboardingArtifactStatus.PENDING);
    expect(report.joinerContent).toBeNull();
    expect(oldDbJob.status).toBe(OnboardingJobStatus.CANCELLED);
    expect(notifs).toBe(0);
  }, 90000);

  it('2e. Share-link viewer rejected (401) on GET /readiness, POST /readiness/generate, and GET /team', async () => {
    const admin = await mkUser('2e_adm', 'Admin 2e');
    const { projectId } = await mkProject('p2e', admin.id);
    const shareToken = `share_${RUN_ID}_2e`;
    await prisma.projectShare.create({
      data: { projectId, createdBy: admin.id, token: shareToken },
    });
    const headers = { 'x-viewer-token': shareToken };

    const [rGet, rGen, rTeam] = await Promise.all([
      apiReq('GET', `/api/projects/${projectId}/onboarding/readiness?viewerToken=${shareToken}`, headers),
      apiReq('POST', `/api/projects/${projectId}/onboarding/readiness/generate?viewerToken=${shareToken}`, headers),
      apiReq('GET', `/api/projects/${projectId}/onboarding/team?viewerToken=${shareToken}`, headers),
    ]);

    expect(rGet.status).toBe(401);
    expect(rGen.status).toBe(401);
    expect(rTeam.status).toBe(401);
  }, 60000);

  it('2f. No resolved lead -> only joiner notified; admin sees resolvedLeadId null; leadContent still stored', async () => {
    const creatorJoiner = await mkUser('2f_cr', 'Creator Joiner');
    const coAdmin = await mkUser('2f_adm', 'Co Admin');
    const { projectId } = await mkProject('p2f', creatorJoiner.id, [coAdmin.id]);
    const joined8dAgo = new Date(Date.now() - 8 * DAY_MS);

    await prisma.projectMember.createMany({
      data: [
        {
          projectId,
          userId: creatorJoiner.id,
          role: ProjectRole.ADMIN,
          leadId: null,
          onboardingEnabled: true,
          joinedAt: joined8dAgo,
        },
        {
          projectId,
          userId: coAdmin.id,
          role: ProjectRole.ADMIN,
          onboardingEnabled: false,
        },
      ],
    });
    await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: creatorJoiner.id,
        memberJoinedAt: joined8dAgo,
        status: OnboardingArtifactStatus.READY,
        version: 1,
      },
    });

    await runDueReadinessCheck({ projectId });
    const job = await claimDueJob('p5-2f', [OnboardingJobKind.DAY7_READINESS]);
    expect(job).not.toBeNull();
    expect(job!.userId).toBe(creatorJoiner.id);

    const payload = await generateDay7Readiness(job!, { provider: neverProvider });
    const fin = await finalizeJob(job!, payload);
    expect(fin.finalized).toBe(true);

    const joinerNotifs = await prisma.notification.count({
      where: { userId: creatorJoiner.id, type: NotificationType.ONBOARDING_READINESS_READY },
    });
    const adminNotifs = await prisma.notification.count({
      where: { userId: coAdmin.id, type: NotificationType.ONBOARDING_READINESS_READY },
    });
    expect(joinerNotifs).toBe(1);
    expect(adminNotifs).toBe(0);

    const adminView = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/readiness?userId=${creatorJoiner.id}`,
      { Authorization: `Bearer ${coAdmin.token}` }
    );
    expect(adminView.status).toBe(200);
    expect(adminView.json.data.viewerRole).toBe('LEAD');
    expect(adminView.json.data.report.resolvedLeadId).toBeNull();
    expect(adminView.json.data.report.leadContent).not.toBeNull();
  }, 90000);

  it('2g. Day 0 and Day 7 jobs for the same member cancel independently', async () => {
    const admin = await mkUser('2g_adm', 'Admin 2g');
    const joiner = await mkUser('2g_j', 'Joiner Indep');
    const { projectId } = await mkProject('p2g', admin.id, [joiner.id]);
    const joinedAt = new Date(Date.now() - 8 * DAY_MS);

    await prisma.projectMember.create({
      data: {
        projectId,
        userId: joiner.id,
        role: ProjectRole.MEMBER,
        onboardingEnabled: true,
        joinedAt,
      },
    });

    const [day0Job, day7Job] = await prisma.$transaction(
      async (tx) => {
        const j0 = await enqueueJob(tx, {
          projectId,
          userId: joiner.id,
          kind: OnboardingJobKind.DAY0_BRIEF,
          version: 1,
          memberJoinedAt: joinedAt,
        });
        const j7 = await enqueueJob(tx, {
          projectId,
          userId: joiner.id,
          kind: OnboardingJobKind.DAY7_READINESS,
          version: 1,
          memberJoinedAt: joinedAt,
        });
        return [j0, j7];
      },
      { maxWait: 10000, timeout: 15000 }
    );

    // Cancel DAY0_BRIEF only -> DAY7_READINESS must remain PENDING
    await prisma.$transaction(
      (tx) => cancelJobsFor(tx, projectId, joiner.id, OnboardingJobKind.DAY0_BRIEF),
      { maxWait: 10000, timeout: 15000 }
    );
    const [after0Cancel0, after0Cancel7] = await Promise.all([
      prisma.onboardingGenerationJob.findUniqueOrThrow({ where: { id: day0Job.id } }),
      prisma.onboardingGenerationJob.findUniqueOrThrow({ where: { id: day7Job.id } }),
    ]);
    expect(after0Cancel0.status).toBe(OnboardingJobStatus.CANCELLED);
    expect(after0Cancel7.status).toBe(OnboardingJobStatus.PENDING);

    // Enqueue a fresh DAY0_BRIEF v2, cancel DAY7_READINESS only -> DAY0_BRIEF v2 remains PENDING
    const day0JobV2 = await prisma.$transaction(
      (tx) =>
        enqueueJob(tx, {
          projectId,
          userId: joiner.id,
          kind: OnboardingJobKind.DAY0_BRIEF,
          version: 2,
          memberJoinedAt: joinedAt,
        }),
      { maxWait: 10000, timeout: 15000 }
    );
    await prisma.$transaction(
      (tx) => cancelJobsFor(tx, projectId, joiner.id, OnboardingJobKind.DAY7_READINESS),
      { maxWait: 10000, timeout: 15000 }
    );
    const [after7Cancel0v2, after7Cancel7] = await Promise.all([
      prisma.onboardingGenerationJob.findUniqueOrThrow({ where: { id: day0JobV2.id } }),
      prisma.onboardingGenerationJob.findUniqueOrThrow({ where: { id: day7Job.id } }),
    ]);
    expect(after7Cancel0v2.status).toBe(OnboardingJobStatus.PENDING);
    expect(after7Cancel7.status).toBe(OnboardingJobStatus.CANCELLED);
  }, 60000);

  it('2h. Per-project daily cap (10 non-fallback/UTC day) and AI switch off -> zero provider calls for Day 7', async () => {
    const admin = await mkUser('2h_adm', 'Admin 2h');
    const joiner = await mkUser('2h_j', 'Joiner Capped');
    const { projectId, todoStatusId } = await mkProject('p2h', admin.id, [joiner.id]);
    const joined8dAgo = new Date(Date.now() - 8 * DAY_MS);

    await prisma.projectMember.create({
      data: {
        projectId,
        userId: joiner.id,
        role: ProjectRole.MEMBER,
        onboardingEnabled: true,
        joinedAt: joined8dAgo,
      },
    });
    const issue = await prisma.issue.create({
      data: {
        projectId,
        creatorId: admin.id,
        statusId: todoStatusId,
        title: 'Activity issue',
        priority: Priority.LOW,
        sequenceId: 1,
      },
      select: { id: true },
    });
    await prisma.onboardingExplorationEvent.create({
      data: {
        projectId,
        userId: joiner.id,
        entityType: OnboardingEntityType.ISSUE,
        entityId: issue.id,
        viewDate: new Date(joined8dAgo.getTime() + DAY_MS),
        firstAt: new Date(joined8dAgo.getTime() + DAY_MS),
        lastAt: new Date(joined8dAgo.getTime() + DAY_MS),
      },
    });

    // Seed 10 synthetic users with non-fallback Day 7 reports generated today (UTC)
    const now = new Date();
    const capUsers = await Promise.all(
      Array.from({ length: 10 }, (_, idx) => mkUser(`2hc${idx}`, `Cap ${idx}`))
    );
    await prisma.onboardingReadinessReport.createMany({
      data: capUsers.map((u) => ({
        projectId,
        userId: u.id,
        memberJoinedAt: joined8dAgo,
        windowStart: joined8dAgo,
        windowEnd: new Date(joined8dAgo.getTime() + 7 * DAY_MS),
        status: OnboardingArtifactStatus.READY,
        usedFallback: false,
        generatedAt: now,
      })),
    });

    const capProvider: StructuredProviderLike = {
      callStructured: vi.fn(async () => {
        throw new Error('Must not call provider when capped or AI disabled');
      }),
    };

    const cappedResult = await generateDay7Readiness(
      { projectId, userId: joiner.id, payload: null },
      { provider: capProvider }
    );
    expect(cappedResult.usedFallback).toBe(true);
    expect(cappedResult.generationModel).toBe('deterministic-cap-fallback');
    expect(capProvider.callStructured).not.toHaveBeenCalled();

    // Now test AI switch off (even with 0 reports today)
    await prisma.onboardingReadinessReport.deleteMany({ where: { projectId } });
    await prisma.project.update({
      where: { id: projectId },
      data: { aiAssistEnabled: false },
    });
    const disabledResult = await generateDay7Readiness(
      { projectId, userId: joiner.id, payload: null },
      { provider: capProvider }
    );
    expect(disabledResult.usedFallback).toBe(true);
    expect(disabledResult.generationModel).toBe('deterministic-ai-disabled');
    expect(capProvider.callStructured).not.toHaveBeenCalled();
  }, 90000);
});
