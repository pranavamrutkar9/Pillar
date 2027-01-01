import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { encode } from 'next-auth/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AdrStatus,
  NotificationType,
  OnboardingArtifactStatus,
  OnboardingEntityType,
  OnboardingJobKind,
  OnboardingJobStatus,
  Priority,
  ProjectRole,
  RfcStatus,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import onboardingRouter from '../routes/onboarding.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { runDueReadinessCheck } from '../services/onboarding/readinessScheduler.js';
import { claimDueJob } from '../services/onboarding/dispatch/generationQueue.js';
import { finalizeJob } from '../services/onboarding/dispatch/finalize.js';
import {
  generateDay7Readiness,
  type Day7MetricsSnapshot,
} from '../services/onboarding/generateDay7Readiness.js';
import { projectMemberService } from '../services/projectMember.service.js';
import { runRetention } from '../services/onboarding/retention.js';
import type { StructuredProviderLike } from '../services/onboarding/generateDay0Brief.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(
    `ABORT: day7Readiness.integration.test.ts requires a non-production DATABASE_URL (got host: ${dbHost || 'empty'})`
  );
}

const RUN_ID = `d7int_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const shortHex = crypto.randomBytes(4).toString('hex');
const SECRET = process.env.NEXTAUTH_SECRET || 'phase4b-test-secret';
process.env.NEXTAUTH_SECRET = SECRET;

async function makeToken(user: { id: string; email: string }): Promise<string> {
  return encode({ secret: SECRET, token: { sub: user.id, email: user.email } });
}

describe('Phase 4b — Day 7 scheduler, finalize, privacy, auth, and lifecycle (real DB)', () => {
  let server: http.Server;
  let baseUrl: string;

  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const createdProjectIds: string[] = [];

  let workspaceId: string;
  let projectId: string;
  let todoStatusId: string;
  let moduleId: string;
  let adrId: string;
  let rfcId: string;
  let secretIssueId: string;
  let ownershipIssueId: string;
  let shareToken: string;

  let adminUser: { id: string; email: string; token: string };
  let lead1: { id: string; email: string; token: string };
  let lead2: { id: string; email: string; token: string };
  let joinerDue: { id: string; email: string; token: string };
  let joinerDay6: { id: string; email: string; token: string };
  let joinerEmpty: { id: string; email: string; token: string };
  let otherMember: { id: string; email: string; token: string };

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

    const mkUser = async (suffix: string, name: string) => {
      const user = await prisma.user.create({
        data: {
          email: `${RUN_ID}_${suffix}@private-domain.test`,
          username: `d7_${shortHex}_${suffix}`.toLowerCase().slice(0, 28),
          name,
        },
        select: { id: true, email: true },
      });
      createdUserIds.push(user.id);
      return { ...user, token: await makeToken(user) };
    };

    adminUser = await mkUser('adm', 'Admin Boss');
    lead1 = await mkUser('l1', 'Lead One');
    lead2 = await mkUser('l2', 'Lead Two');
    joinerDue = await mkUser('due', 'Joiner Due');
    joinerDay6 = await mkUser('d6', 'Joiner DaySix');
    joinerEmpty = await mkUser('emp', 'Joiner Empty');
    otherMember = await mkUser('oth', 'Other Member');

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${RUN_ID}`,
        slug: `${RUN_ID}-ws`,
        ownerId: adminUser.id,
        members: {
          createMany: {
            data: [
              { userId: adminUser.id, role: WorkspaceRole.ADMIN },
              { userId: lead1.id, role: WorkspaceRole.MEMBER },
              { userId: lead2.id, role: WorkspaceRole.MEMBER },
              { userId: joinerDue.id, role: WorkspaceRole.MEMBER },
              { userId: joinerDay6.id, role: WorkspaceRole.MEMBER },
              { userId: joinerEmpty.id, role: WorkspaceRole.MEMBER },
              { userId: otherMember.id, role: WorkspaceRole.MEMBER },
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
        slug: `R${RUN_ID.slice(-5).toUpperCase()}`,
        createdBy: adminUser.id,
        members: {
          createMany: {
            data: [
              { userId: adminUser.id, role: ProjectRole.ADMIN, onboardingEnabled: false },
              { userId: lead1.id, role: ProjectRole.MEMBER, onboardingEnabled: false },
              { userId: lead2.id, role: ProjectRole.MEMBER, onboardingEnabled: false },
              { userId: otherMember.id, role: ProjectRole.MEMBER, onboardingEnabled: false },
            ],
          },
        },
        issueStatuses: {
          create: { name: 'Todo', position: 1, isDefault: true, isDone: false },
        },
      },
      include: { issueStatuses: true },
    });
    projectId = project.id;
    createdProjectIds.push(project.id);
    todoStatusId = project.issueStatuses[0].id;

    shareToken = `share_${RUN_ID}`;
    await prisma.projectShare.create({
      data: { projectId, createdBy: adminUser.id, token: shareToken },
    });

    const mod = await prisma.module.create({
      data: { projectId, name: 'Core', ownerId: adminUser.id },
      select: { id: true },
    });
    moduleId = mod.id;

    const adr = await prisma.adr.create({
      data: {
        projectId,
        authorId: adminUser.id,
        title: 'Accepted Architecture Decision',
        context: 'ctx',
        decision: 'dec',
        status: AdrStatus.ACCEPTED,
      },
      select: { id: true },
    });
    adrId = adr.id;

    const rfc = await prisma.rfc.create({
      data: {
        projectId,
        authorId: adminUser.id,
        title: 'Active Design RFC',
        status: RfcStatus.IN_REVIEW,
      },
      select: { id: true },
    });
    rfcId = rfc.id;

    const secIss = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminUser.id,
        statusId: todoStatusId,
        moduleId,
        title: 'PRIVATE_OPENED_ISSUE_SECRET',
        priority: Priority.LOW,
        sequenceId: 1,
      },
      select: { id: true },
    });
    secretIssueId = secIss.id;

    const ownIss = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminUser.id,
        statusId: todoStatusId,
        moduleId,
        title: 'Real ownership task',
        priority: Priority.MEDIUM,
        sequenceId: 2,
      },
      select: { id: true },
    });
    ownershipIssueId = ownIss.id;

    const day8Ago = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const day6Ago = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    const day1Ago = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

    await prisma.projectMember.createMany({
      data: [
        {
          projectId,
          userId: joinerDue.id,
          role: ProjectRole.MEMBER,
          assignedModuleId: moduleId,
          leadId: lead1.id,
          onboardingEnabled: true,
          joinedAt: day8Ago,
        },
        {
          projectId,
          userId: joinerDay6.id,
          role: ProjectRole.MEMBER,
          leadId: lead1.id,
          onboardingEnabled: true,
          joinedAt: day6Ago,
        },
        {
          projectId,
          userId: joinerEmpty.id,
          role: ProjectRole.MEMBER,
          onboardingEnabled: true,
          joinedAt: day1Ago,
        },
      ],
    });

    // Seed matching non-ARCHIVED OnboardingBrief rows (required by Phase 5 scheduler enrollment guard)
    await prisma.onboardingBrief.createMany({
      data: [
        {
          projectId,
          userId: joinerDue.id,
          memberJoinedAt: day8Ago,
          status: OnboardingArtifactStatus.READY,
          version: 1,
        },
        {
          projectId,
          userId: joinerDay6.id,
          memberJoinedAt: day6Ago,
          status: OnboardingArtifactStatus.READY,
          version: 1,
        },
      ],
    });

    // Seed an exploration event for joinerDue on secretIssueId inside their window
    await prisma.onboardingExplorationEvent.create({
      data: {
        projectId,
        userId: joinerDue.id,
        entityType: OnboardingEntityType.ISSUE,
        entityId: secretIssueId,
        viewDate: new Date(day8Ago.getTime() + 24 * 60 * 60 * 1000),
        firstAt: new Date(day8Ago.getTime() + 24 * 60 * 60 * 1000),
        lastAt: new Date(day8Ago.getTime() + 24 * 60 * 60 * 1000),
      },
    });
  }, 90000);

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

  it('1. Scheduler: day 6 gets nothing; 5 concurrent runs schedule day 7 exactly once', async () => {
    const runs = await Promise.all([
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
      runDueReadinessCheck({ projectId }),
    ]);
    console.log('[DAY7_SCHEDULER_CONCURRENCY]', JSON.stringify(runs));

    const dueReports = await prisma.onboardingReadinessReport.findMany({
      where: { projectId, userId: joinerDue.id },
    });
    const dueJobs = await prisma.onboardingGenerationJob.findMany({
      where: { projectId, userId: joinerDue.id, kind: OnboardingJobKind.DAY7_READINESS },
    });
    const day6Reports = await prisma.onboardingReadinessReport.count({
      where: { projectId, userId: joinerDay6.id },
    });

    expect(dueReports).toHaveLength(1);
    expect(dueJobs).toHaveLength(1);
    expect(day6Reports).toBe(0);
  }, 90000);

  it('2, 3, 4, 6, 9, 10. Finalize with mid-flight lead change, strict joiner/lead privacy split, /team scoping, AI switch off, PATCH leadId, removal archive, retention keeps metricsSnapshot', async () => {
    const job = await claimDueJob('d7-worker-1', [OnboardingJobKind.DAY7_READINESS]);
    expect(job).not.toBeNull();
    expect(job!.userId).toBe(joinerDue.id);

    // Mid-flight lead change from lead1 -> lead2 BEFORE finalize
    await prisma.projectMember.update({
      where: { projectId_userId: { projectId, userId: joinerDue.id } },
      data: { leadId: lead2.id },
    });

    let capturedPrompt = '';
    const mockProvider: StructuredProviderLike = {
      callStructured: vi.fn(async (input) => {
        capturedPrompt = `${input.system}\n${input.userJson}`;
        return {
          provider: 'groq' as const,
          model: 'mock-d7',
          durationMs: 20,
          data: {
            joiner: {
              headline: 'First-week activity snapshot',
              exploredSummary: 'You opened key project items.',
              nextSteps: ['Review the Active Design RFC next.'],
              ownershipRationale: {
                issueId: ownershipIssueId,
                whyFit: 'Matches your assigned module and is unblocked.',
                successCriteria: 'Open a linked PR with tests.',
              },
            },
            lead: {
              executiveSummary: 'Activity observed across project basics.',
              strengths: ['Started opening issues in the Core module.'],
              blindSpots: ['Active Design RFC has no recorded activity yet.'],
              checkInPrompts: ['Ask what areas need a walkthrough.'],
            },
          } as any,
        };
      }),
    };

    const generated = await generateDay7Readiness(job!, { provider: mockProvider });
    expect(capturedPrompt).not.toContain('PRIVATE_OPENED_ISSUE_SECRET');
    expect(capturedPrompt).not.toContain('Joiner Due');
    expect(capturedPrompt).not.toContain(joinerDue.email);

    const fin = await finalizeJob(job!, generated);
    expect(fin.finalized).toBe(true);

    // Only joiner (1) and CURRENT lead lead2 (1) notified — lead1 gets 0!
    const joinerNotifs = await prisma.notification.count({
      where: { userId: joinerDue.id, type: NotificationType.ONBOARDING_READINESS_READY },
    });
    const lead1Notifs = await prisma.notification.count({
      where: { userId: lead1.id, type: NotificationType.ONBOARDING_READINESS_READY },
    });
    const lead2Notifs = await prisma.notification.count({
      where: { userId: lead2.id, type: NotificationType.ONBOARDING_READINESS_READY },
    });
    expect(joinerNotifs).toBe(1);
    expect(lead1Notifs).toBe(0);
    expect(lead2Notifs).toBe(1);

    // Auth & strict privacy split
    const rShare = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/readiness?viewerToken=${shareToken}`,
      { 'x-viewer-token': shareToken }
    );
    expect(rShare.status).toBe(401);

    const rOther = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/readiness?userId=${joinerDue.id}`,
      { Authorization: `Bearer ${otherMember.token}` }
    );
    expect(rOther.status).toBe(403);

    const rJoiner = await apiReq('GET', `/api/projects/${projectId}/onboarding/readiness`, {
      Authorization: `Bearer ${joinerDue.token}`,
    });
    expect(rJoiner.status).toBe(200);
    expect(rJoiner.json.data.viewerRole).toBe('JOINER');
    expect(rJoiner.json.data.report.joinerContent).toBeTruthy();
    expect(rJoiner.json.data.report.leadContent).toBeUndefined();
    expect(JSON.stringify(rJoiner.json)).toContain('PRIVATE_OPENED_ISSUE_SECRET');

    const rLead = await apiReq(
      'GET',
      `/api/projects/${projectId}/onboarding/readiness?userId=${joinerDue.id}`,
      { Authorization: `Bearer ${lead2.token}` }
    );
    expect(rLead.status).toBe(200);
    expect(rLead.json.data.viewerRole).toBe('LEAD');
    expect(rLead.json.data.report.leadContent).toBeTruthy();
    expect(rLead.json.data.report.joinerContent).toBeUndefined();
    const leadSerialized = JSON.stringify(rLead.json);
    expect(leadSerialized).not.toContain('PRIVATE_OPENED_ISSUE_SECRET');
    expect(leadSerialized).not.toContain(secretIssueId);
    expect(leadSerialized).not.toContain('exploredHighlights');

    // /team scoping
    const rTeamAdmin = await apiReq('GET', `/api/projects/${projectId}/onboarding/team`, {
      Authorization: `Bearer ${adminUser.token}`,
    });
    expect(rTeamAdmin.status).toBe(200);
    expect(rTeamAdmin.json.data.members).toHaveLength(3);
    expect(JSON.stringify(rTeamAdmin.json)).not.toContain('PRIVATE_OPENED_ISSUE_SECRET');

    const rTeamLead2 = await apiReq('GET', `/api/projects/${projectId}/onboarding/team`, {
      Authorization: `Bearer ${lead2.token}`,
    });
    expect(rTeamLead2.status).toBe(200);
    expect(rTeamLead2.json.data.members.map((m: any) => m.userId)).toEqual([joinerDue.id]);

    const rTeamOther = await apiReq('GET', `/api/projects/${projectId}/onboarding/team`, {
      Authorization: `Bearer ${otherMember.token}`,
    });
    expect(rTeamOther.status).toBe(403);

    // PATCH leadId after READY notifies ONLY the new lead (lead1) without regenerating
    await projectMemberService.updateMember(projectId, joinerDue.id, adminUser.id, {
      leadId: lead1.id,
    });
    expect(
      await prisma.notification.count({
        where: { userId: lead1.id, type: NotificationType.ONBOARDING_READINESS_READY },
      })
    ).toBe(1);

    // Retention keeps metricsSnapshot after backdated exploration row is purged
    await prisma.$executeRaw`
      UPDATE "onboarding_exploration_events"
      SET "viewDate" = ((NOW() AT TIME ZONE 'UTC')::date - 95)
      WHERE "projectId" = ${projectId} AND "userId" = ${joinerDue.id}
    `;
    await runRetention();
    const afterPurgeEvents = await prisma.onboardingExplorationEvent.count({
      where: { projectId, userId: joinerDue.id },
    });
    const reportAfterPurge = await prisma.onboardingReadinessReport.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joinerDue.id } },
    });
    expect(afterPurgeEvents).toBe(0);
    expect((reportAfterPurge.metricsSnapshot as unknown as Day7MetricsSnapshot).tierCounts.viewed).toBe(1);

    // Empty member manual preview (< 3 days) -> INSUFFICIENT_EVIDENCE, 429 cooldown on immediate retry
    const rPrev = await apiReq('POST', `/api/projects/${projectId}/onboarding/readiness/generate`, {
      Authorization: `Bearer ${joinerEmpty.token}`,
    });
    expect(rPrev.status).toBe(202);
    const rPrevCool = await apiReq('POST', `/api/projects/${projectId}/onboarding/readiness/generate`, {
      Authorization: `Bearer ${joinerEmpty.token}`,
    });
    expect(rPrevCool.status).toBe(429);

    const empJob = await claimDueJob('d7-worker-emp', [OnboardingJobKind.DAY7_READINESS]);
    expect(empJob).not.toBeNull();
    expect(empJob!.projectId).toBe(projectId);
    const neverProvider: StructuredProviderLike = {
      callStructured: vi.fn(async () => {
        throw new Error('Must not call provider for empty member or disabled AI');
      }),
    };
    const empGen = await generateDay7Readiness(empJob!, { provider: neverProvider });
    expect(empGen.activityLevel).toBe('INSUFFICIENT_EVIDENCE');
    expect(neverProvider.callStructured).not.toHaveBeenCalled();

    const empFin = await finalizeJob(empJob!, empGen);
    expect(empFin.finalized).toBe(true);

    // AI switch off -> zero provider calls, usedFallback: true
    await prisma.project.update({
      where: { id: projectId },
      data: { aiAssistEnabled: false },
    });
    const disabledGen = await generateDay7Readiness(
      { projectId, userId: joinerDue.id, payload: null },
      { provider: neverProvider }
    );
    expect(disabledGen.usedFallback).toBe(true);
    expect(disabledGen.generationModel).toBe('deterministic-ai-disabled');
    expect(neverProvider.callStructured).not.toHaveBeenCalled();

    // Removal archives readiness report
    await projectMemberService.removeMember(projectId, joinerEmpty.id, adminUser.id);
    const empReport = await prisma.onboardingReadinessReport.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joinerEmpty.id } },
    });
    expect(empReport.status).toBe(OnboardingArtifactStatus.ARCHIVED);

    // Mid-flight removal stale finalize check
    const d6Backdated = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await prisma.projectMember.update({
      where: { projectId_userId: { projectId, userId: joinerDay6.id } },
      data: { joinedAt: d6Backdated },
    });
    await prisma.onboardingBrief.update({
      where: { projectId_userId: { projectId, userId: joinerDay6.id } },
      data: { memberJoinedAt: d6Backdated },
    });
    await runDueReadinessCheck({ projectId });
    const d6Job = await claimDueJob('d7-worker-d6', [OnboardingJobKind.DAY7_READINESS]);
    await projectMemberService.removeMember(projectId, joinerDay6.id, adminUser.id);
    const staleFin = await finalizeJob(d6Job!, disabledGen);
    expect(staleFin.finalized).toBe(false);
    expect(
      await prisma.notification.count({
        where: { userId: joinerDay6.id, type: NotificationType.ONBOARDING_READINESS_READY },
      })
    ).toBe(0);

    // Confirm d6 job marked CANCELLED
    const dbD6Job = await prisma.onboardingGenerationJob.findUniqueOrThrow({
      where: { id: d6Job!.id },
    });
    expect(dbD6Job.status).toBe(OnboardingJobStatus.CANCELLED);
  }, 180000);
});
