import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { encode } from 'next-auth/jwt';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AdrStatus,
  ContributionType,
  NotificationType,
  OnboardingArtifactStatus,
  OnboardingJobKind,
  OnboardingJobStatus,
  Priority,
  ProjectRole,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import onboardingRouter from '../routes/onboarding.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { projectMemberService } from '../services/projectMember.service.js';
import { claimDueJob } from '../services/onboarding/dispatch/generationQueue.js';
import { finalizeJob } from '../services/onboarding/dispatch/finalize.js';
import {
  clearHandlers,
  registerHandler,
  runPollerTick,
} from '../services/onboarding/dispatch/dbPoller.js';
import {
  generateDay0Brief,
  type StructuredProviderLike,
} from '../services/onboarding/generateDay0Brief.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(
    `ABORT: onboardingApi.integration.test.ts requires a non-production DATABASE_URL (got host: ${dbHost || 'empty'})`
  );
}

const RUN_ID = `obapi_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const shortHex = crypto.randomBytes(4).toString('hex');
const SECRET = process.env.NEXTAUTH_SECRET || 'phase2bii-test-secret';
process.env.NEXTAUTH_SECRET = SECRET;

async function makeToken(user: { id: string; email: string }): Promise<string> {
  return encode({ secret: SECRET, token: { sub: user.id, email: user.email } });
}

describe('Phase 2b-ii — Onboarding API, auth matrix, cooldown, and claim races (real DB)', () => {
  let server: http.Server;
  let baseUrl: string;

  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const createdProjectIds: string[] = [];

  let workspaceId: string;
  let projectId: string;
  let otherProjectId: string;
  let todoStatusId: string;
  let doneStatusId: string;
  let otherTodoStatusId: string;
  let moduleId: string;
  let adrId: string;
  let shareToken: string;

  let starterIssueId: string;
  let blockedIssueId: string;
  let doneIssueId: string;
  let assignedIssueId: string;
  let crossProjectIssueId: string;

  let adminUser: { id: string; email: string; token: string };
  let leadUser: { id: string; email: string; token: string };
  let menteeUser: { id: string; email: string; token: string };
  let plainWsMember: { id: string; email: string; token: string };
  let outsiderUser: { id: string; email: string; token: string };
  let racerA: { id: string; email: string; token: string };
  let racerB: { id: string; email: string; token: string };
  let e2eUser: { id: string; email: string; token: string };

  async function apiReq(
    method: string,
    urlPath: string,
    headers: Record<string, string> = {},
    body?: unknown
  ): Promise<{ status: number; json: any }> {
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

    const mkUser = async (suffix: string, name: string) => {
      const user = await prisma.user.create({
        data: {
          email: `${RUN_ID}_${suffix}@private-domain.test`,
          username: `oa_${shortHex}_${suffix}`.toLowerCase().slice(0, 28),
          name,
        },
        select: { id: true, email: true },
      });
      createdUserIds.push(user.id);
      const token = await makeToken(user);
      return { ...user, token };
    };

    adminUser = await mkUser('adm', 'Admin One');
    leadUser = await mkUser('lead', 'Lead One');
    menteeUser = await mkUser('mnt', 'Mentee One');
    plainWsMember = await mkUser('pln', 'Plain Member');
    outsiderUser = await mkUser('out', 'Outsider One');
    racerA = await mkUser('ra', 'Racer A');
    racerB = await mkUser('rb', 'Racer B');
    e2eUser = await mkUser('e2e', 'E2E Joiner');

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${RUN_ID}`,
        slug: `${RUN_ID}-ws`,
        ownerId: adminUser.id,
        members: {
          createMany: {
            data: [
              { userId: adminUser.id, role: WorkspaceRole.ADMIN },
              { userId: leadUser.id, role: WorkspaceRole.MEMBER },
              { userId: menteeUser.id, role: WorkspaceRole.MEMBER },
              { userId: plainWsMember.id, role: WorkspaceRole.MEMBER },
              { userId: racerA.id, role: WorkspaceRole.MEMBER },
              { userId: racerB.id, role: WorkspaceRole.MEMBER },
              { userId: e2eUser.id, role: WorkspaceRole.MEMBER },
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
        slug: `A${RUN_ID.slice(-5).toUpperCase()}`,
        description: 'Main test project for Day 0 API.',
        techStack: ['TypeScript', 'PostgreSQL'],
        createdBy: adminUser.id,
        members: {
          createMany: {
            data: [
              { userId: adminUser.id, role: ProjectRole.ADMIN, onboardingEnabled: false },
              { userId: leadUser.id, role: ProjectRole.MEMBER, onboardingEnabled: false },
            ],
          },
        },
        issueStatuses: {
          createMany: {
            data: [
              { name: 'Todo', position: 1, isDefault: true, isDone: false },
              { name: 'Done', position: 2, isDefault: false, isDone: true },
            ],
          },
        },
      },
      include: { issueStatuses: true },
    });
    projectId = project.id;
    createdProjectIds.push(project.id);
    todoStatusId = project.issueStatuses.find((s) => !s.isDone)!.id;
    doneStatusId = project.issueStatuses.find((s) => s.isDone)!.id;

    const otherProject = await prisma.project.create({
      data: {
        workspaceId,
        name: `Other ${RUN_ID}`,
        slug: `X${RUN_ID.slice(-5).toUpperCase()}`,
        createdBy: adminUser.id,
        members: { create: { userId: adminUser.id, role: ProjectRole.ADMIN, onboardingEnabled: false } },
        issueStatuses: {
          create: { name: 'Todo', position: 1, isDefault: true, isDone: false },
        },
      },
      include: { issueStatuses: true },
    });
    otherProjectId = otherProject.id;
    createdProjectIds.push(otherProject.id);
    otherTodoStatusId = otherProject.issueStatuses[0].id;

    shareToken = `share_${RUN_ID}`;
    await prisma.projectShare.create({
      data: { projectId, createdBy: adminUser.id, token: shareToken },
    });

    const mod = await prisma.module.create({
      data: { projectId, name: 'Core API', description: 'API layer', ownerId: adminUser.id },
      select: { id: true },
    });
    moduleId = mod.id;

    const adr = await prisma.adr.create({
      data: {
        projectId,
        authorId: adminUser.id,
        title: 'Use issue row locks for claiming',
        context: 'Avoid double assignment under concurrency.',
        decision: 'Lock issue row with FOR UPDATE before assigning.',
        status: AdrStatus.ACCEPTED,
        modules: { create: { moduleId } },
      },
      select: { id: true },
    });
    adrId = adr.id;

    await prisma.contribution.create({
      data: {
        userId: adminUser.id,
        projectId,
        type: ContributionType.ADR_AUTHORED,
        sourceId: adr.id,
        occurredAt: new Date(),
      },
    });

    // Seed issues for claim & Day 0
    const starter = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminUser.id,
        statusId: todoStatusId,
        moduleId,
        title: 'Starter issue',
        priority: Priority.LOW,
        estimate: 1,
        sequenceId: 1,
      },
      select: { id: true },
    });
    starterIssueId = starter.id;

    const blocker = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminUser.id,
        statusId: todoStatusId,
        title: 'Open blocker',
        priority: Priority.HIGH,
        sequenceId: 2,
      },
      select: { id: true },
    });

    const blocked = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminUser.id,
        statusId: todoStatusId,
        title: 'Blocked issue',
        priority: Priority.MEDIUM,
        sequenceId: 3,
        relations: { create: { relatedIssueId: blocker.id, relationType: 'BLOCKED_BY' } },
      },
      select: { id: true },
    });
    blockedIssueId = blocked.id;

    const doneIss = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminUser.id,
        statusId: doneStatusId,
        title: 'Done issue',
        priority: Priority.LOW,
        sequenceId: 4,
      },
      select: { id: true },
    });
    doneIssueId = doneIss.id;

    const assignedIss = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminUser.id,
        statusId: todoStatusId,
        assigneeId: leadUser.id,
        title: 'Already assigned issue',
        priority: Priority.MEDIUM,
        sequenceId: 5,
      },
      select: { id: true },
    });
    assignedIssueId = assignedIss.id;

    const crossIss = await prisma.issue.create({
      data: {
        projectId: otherProjectId,
        creatorId: adminUser.id,
        statusId: otherTodoStatusId,
        title: 'Cross-project issue',
        priority: Priority.LOW,
        sequenceId: 1,
      },
      select: { id: true },
    });
    crossProjectIssueId = crossIss.id;

    // Add mentee with explicit leadUser
    await projectMemberService.addMember(projectId, adminUser.id, {
      userId: menteeUser.id,
      role: ProjectRole.MEMBER,
      assignedModuleId: moduleId,
      leadId: leadUser.id,
    });
  }, 180000);

  afterEach(() => {
    clearHandlers();
  });

  afterAll(async () => {
    clearHandlers();
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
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
  }, 180000);

  it('1. Auth matrix: outsider 403, share-link viewer rejected, self/admin/lead rules enforced', async () => {
    // Non-member -> 403
    const rOut = await apiReq('GET', `/api/projects/${projectId}/onboarding/brief`, {
      Authorization: `Bearer ${outsiderUser.token}`,
    });
    expect(rOut.status).toBe(403);

    // Share-link viewer token (no auth JWT) -> 401
    const rShare = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/brief?viewerToken=${shareToken}`,
      { 'x-viewer-token': shareToken }
    );
    expect(rShare.status).toBe(401);

    // Mentee reads own brief -> 200
    const rSelf = await apiReq('GET', `/api/projects/${projectId}/onboarding/brief`, {
      Authorization: `Bearer ${menteeUser.token}`,
    });
    expect(rSelf.status).toBe(200);
    expect(rSelf.json.data.brief.status).toBe('PENDING');

    // Plain workspace member cannot read mentee's brief -> 403
    const rPlainOther = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/brief?userId=${menteeUser.id}`,
      { Authorization: `Bearer ${plainWsMember.token}` }
    );
    expect(rPlainOther.status).toBe(403);

    // Mentee cannot read admin's brief -> 403
    const rMntOther = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/brief?userId=${adminUser.id}`,
      { Authorization: `Bearer ${menteeUser.token}` }
    );
    expect(rMntOther.status).toBe(403);

    // Explicit lead CAN read mentee's brief -> 200
    const rLead = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/brief?userId=${menteeUser.id}`,
      { Authorization: `Bearer ${leadUser.token}` }
    );
    expect(rLead.status).toBe(200);

    // Project admin CAN read mentee's brief -> 200
    const rAdmin = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/brief?userId=${menteeUser.id}`,
      { Authorization: `Bearer ${adminUser.token}` }
    );
    expect(rAdmin.status).toBe(200);

    // Plain member with no brief gets { brief: null }
    const rNoBrief = await apiReq('GET', `/api/projects/${projectId}/onboarding/brief`, {
      Authorization: `Bearer ${plainWsMember.token}`,
    });
    expect(rNoBrief.status).toBe(200);
    expect(rNoBrief.json.data.brief).toBeNull();
  }, 60000);

  it('2 & 3. generate cooldown (429 DB clock), keeps old content while PENDING, stale job cannot finalize, removed member 409, dismiss scoped to caller', async () => {
    // Immediate regenerate hits 60s DB cooldown -> 429
    const rCool = await apiReq('POST', `/api/projects/${projectId}/onboarding/brief/generate`, {
      Authorization: `Bearer ${menteeUser.token}`,
    });
    expect(rCool.status).toBe(429);

    // Claim v1 job and finalize it so brief is READY with content
    const v1Job = await claimDueJob('worker-v1', [OnboardingJobKind.DAY0_BRIEF]);
    expect(v1Job).not.toBeNull();
    const finV1 = await finalizeJob(v1Job!, {
      content: { schemaVersion: 1, projectOverview: { name: 'Old Snapshot', description: null, techStack: [], showcaseSummary: null, summary: 'Keep me', whyItExists: [] }, topDecisions: [], whoToTalkTo: [], currentState: { healthSummary: null, blocked: [], urgentBugs: [], stale: [], failingPRs: [] }, starterIssues: [] },
      generationModel: 'mock:v1',
      usedFallback: false,
    });
    expect(finV1.finalized).toBe(true);

    // Dismiss caller's own brief; admin has no brief -> 404
    const rDismiss = await apiReq('POST', `/api/projects/${projectId}/onboarding/brief/dismiss`, {
      Authorization: `Bearer ${menteeUser.token}`,
    });
    expect(rDismiss.status).toBe(200);
    expect(rDismiss.json.data.dismissedAt).toBeTruthy();

    const rAdminDismiss = await apiReq('POST', `/api/projects/${projectId}/onboarding/brief/dismiss`, {
      Authorization: `Bearer ${adminUser.token}`,
    });
    expect(rAdminDismiss.status).toBe(404);

    // Age the v1 job beyond 60s using DB clock
    await prisma.$executeRaw`
      UPDATE "onboarding_generation_jobs"
      SET "createdAt" = NOW() - INTERVAL '65 seconds'
      WHERE "id" = ${v1Job!.id}
    `;

    // Regenerate -> 202, version bumped to 2, DB content column PRESERVED
    const rRegen = await apiReq('POST', `/api/projects/${projectId}/onboarding/brief/generate`, {
      Authorization: `Bearer ${menteeUser.token}`,
    });
    expect(rRegen.status).toBe(202);
    expect(rRegen.json.data.brief.version).toBe(2);
    expect(rRegen.json.data.brief.status).toBe('PENDING');

    const dbBriefWhilePending = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: menteeUser.id } },
    });
    expect(dbBriefWhilePending.content).not.toBeNull();
    expect((dbBriefWhilePending.content as any).projectOverview.summary).toBe('Keep me');

    // Claim v2 as an in-flight worker, then age it and trigger v3 regeneration;
    // the stale v2 job must NOT be able to finalize over v3.
    const staleV2Job = await claimDueJob('stale-worker-v2', [OnboardingJobKind.DAY0_BRIEF]);
    expect(staleV2Job).not.toBeNull();
    expect(staleV2Job!.version).toBe(2);

    await prisma.$executeRaw`
      UPDATE "onboarding_generation_jobs"
      SET "createdAt" = NOW() - INTERVAL '65 seconds'
      WHERE "id" = ${staleV2Job!.id}
    `;

    const rRegen3 = await apiReq('POST', `/api/projects/${projectId}/onboarding/brief/generate`, {
      Authorization: `Bearer ${menteeUser.token}`,
    });
    expect(rRegen3.status).toBe(202);
    expect(rRegen3.json.data.brief.version).toBe(3);

    const staleFin = await finalizeJob(staleV2Job!, {
      content: {
        schemaVersion: 1,
        projectOverview: { name: 'Stale', description: null, techStack: [], showcaseSummary: null, summary: 'STALE OVERWRITE', whyItExists: [] },
        topDecisions: [],
        whoToTalkTo: [],
        currentState: { healthSummary: null, blocked: [], urgentBugs: [], stale: [], failingPRs: [] },
        starterIssues: [],
      },
      generationModel: 'mock:stale-v2',
      usedFallback: false,
    });
    expect(staleFin.finalized).toBe(false);

    const dbBriefAfterStale = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: menteeUser.id } },
    });
    expect(dbBriefAfterStale.version).toBe(3);
    expect(dbBriefAfterStale.status).toBe(OnboardingArtifactStatus.PENDING);
    expect((dbBriefAfterStale.content as any).projectOverview.summary).toBe('Keep me');

    const dbStaleJob = await prisma.onboardingGenerationJob.findUniqueOrThrow({
      where: { id: staleV2Job!.id },
    });
    expect(dbStaleJob.status).toBe(OnboardingJobStatus.CANCELLED);

    // Removed member -> 409
    const rRemoved = await apiReq('POST', `/api/projects/${projectId}/onboarding/brief/generate`, {
      Authorization: `Bearer ${plainWsMember.token}`,
    });
    expect(rRemoved.status).toBe(409);

    // Clear mentee jobs so later tests start clean
    await prisma.onboardingGenerationJob.deleteMany({
      where: { projectId, userId: menteeUser.id },
    });
  }, 90000);

  it('4. claim: blocked/done/assigned -> 409 with reason; cross-project -> 404; idempotent self -> 200; 20 concurrent race iterations', async () => {
    const rBlocked = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/issues/${blockedIssueId}/claim`,
      { Authorization: `Bearer ${racerA.token}` }
    );
    expect(rBlocked.status).toBe(409);
    expect(rBlocked.json.error.code).toBe('ISSUE_UNAVAILABLE');
    expect(rBlocked.json.error.reason).toBe('BLOCKED');

    const rDone = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/issues/${doneIssueId}/claim`,
      { Authorization: `Bearer ${racerA.token}` }
    );
    expect(rDone.status).toBe(409);
    expect(rDone.json.error.reason).toBe('DONE');

    const rAssigned = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/issues/${assignedIssueId}/claim`,
      { Authorization: `Bearer ${racerA.token}` }
    );
    expect(rAssigned.status).toBe(409);
    expect(rAssigned.json.error.reason).toBe('ALREADY_ASSIGNED');

    // Cross-project issue -> 404 (never 409)
    const rCross = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/issues/${crossProjectIssueId}/claim`,
      { Authorization: `Bearer ${racerA.token}` }
    );
    expect(rCross.status).toBe(404);

    // Idempotent self claim -> 200
    const rIdem1 = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/issues/${assignedIssueId}/claim`,
      { Authorization: `Bearer ${leadUser.token}` }
    );
    expect(rIdem1.status).toBe(200);
    expect(rIdem1.json.data.alreadyAssignedToYou).toBe(true);

    // 20 concurrent claim races between racerA and racerB
    let winsA = 0;
    let winsB = 0;
    for (let i = 1; i <= 20; i++) {
      const raceIssue = await prisma.issue.create({
        data: {
          projectId,
          creatorId: adminUser.id,
          statusId: todoStatusId,
          title: `Race issue ${i}`,
          priority: Priority.LOW,
          sequenceId: 100 + i,
        },
        select: { id: true },
      });

      const [resA, resB] = await Promise.all([
        apiReq('POST', `/api/projects/${projectId}/onboarding/issues/${raceIssue.id}/claim`, {
          Authorization: `Bearer ${racerA.token}`,
        }),
        apiReq('POST', `/api/projects/${projectId}/onboarding/issues/${raceIssue.id}/claim`, {
          Authorization: `Bearer ${racerB.token}`,
        }),
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const winnerToken = resA.status === 200 ? racerA.id : racerB.id;
      const loserRes = resA.status === 409 ? resA : resB;
      expect(loserRes.json.error.code).toBe('ISSUE_UNAVAILABLE');
      expect(loserRes.json.error.reason).toBe('ALREADY_ASSIGNED');

      const dbIssue = await prisma.issue.findUniqueOrThrow({ where: { id: raceIssue.id } });
      expect(dbIssue.assigneeId).toBe(winnerToken);

      if (winnerToken === racerA.id) winsA++;
      else winsB++;
    }
    console.log('[CLAIM RACE SUMMARY]', JSON.stringify({ total: 20, winsA, winsB }));
  }, 180000);

  it('5 & 6. Poller E2E over HTTP -> READY brief with no leaked emails -> notification exists -> claim starter succeeds', async () => {
    await projectMemberService.addMember(projectId, adminUser.id, {
      userId: e2eUser.id,
      role: ProjectRole.MEMBER,
      assignedModuleId: moduleId,
    });

    const mockProvider: StructuredProviderLike = {
      callStructured: vi.fn(async () => ({
        provider: 'groq' as const,
        model: 'mock-e2e',
        durationMs: 25,
        data: {
          overviewSummary: 'Clean project summary.',
          whyItExists: ['Helps teams onboard quickly.'],
          topDecisions: [{ adrId, impactSummary: 'Defines locking policy.' }],
          whoToTalkTo: [{ userId: adminUser.id, suggestedTopic: 'Module ownership.' }],
          healthSummary: 'Healthy right now.',
          starterIssues: [
            {
              issueId: starterIssueId,
              whySafe: 'Low priority and unblocked.',
              whatYouWillLearn: 'Core API layout.',
            },
          ],
        } as any,
      })),
    };

    registerHandler(OnboardingJobKind.DAY0_BRIEF, (job) =>
      generateDay0Brief(job, { provider: mockProvider })
    );

    const tick = await runPollerTick('http-e2e-poller');
    expect(tick.ran).toBe(true);
    expect(tick.finalized).toBe(true);

    const rBrief = await apiReq('GET', `/api/projects/${projectId}/onboarding/brief`, {
      Authorization: `Bearer ${e2eUser.token}`,
    });
    expect(rBrief.status).toBe(200);
    expect(rBrief.json.data.brief.status).toBe('READY');
    expect(rBrief.json.data.brief.content.topDecisions[0].title).toBe('Use issue row locks for claiming');

    // Leak check: ZERO emails anywhere in HTTP JSON response
    const rawJson = JSON.stringify(rBrief.json);
    expect(rawJson).not.toContain('@private-domain.test');
    expect(rawJson).not.toContain(adminUser.email);
    expect(rawJson).not.toContain(e2eUser.email);

    const notifCount = await prisma.notification.count({
      where: { userId: e2eUser.id, type: NotificationType.ONBOARDING_BRIEF_READY },
    });
    expect(notifCount).toBe(1);

    // Claim the starter issue listed in the brief
    const listedIssueId = rBrief.json.data.brief.content.starterIssues[0].issueId;
    expect(listedIssueId).toBe(starterIssueId);
    const rClaim = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/issues/${listedIssueId}/claim`,
      { Authorization: `Bearer ${e2eUser.token}` }
    );
    expect(rClaim.status).toBe(200);
    expect(rClaim.json.data.claimed).toBe(true);
    expect(rClaim.json.data.issue.assigneeId).toBe(e2eUser.id);
  }, 90000);
});
