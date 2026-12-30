import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { encode } from 'next-auth/jwt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  OnboardingArtifactStatus,
  OnboardingEntityType,
  OnboardingJobKind,
  OnboardingJobStatus,
  ProjectRole,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import onboardingRouter from '../routes/onboarding.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { runRetention } from '../services/onboarding/retention.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(
    `ABORT: onboardingTelemetry.integration.test.ts requires a non-production DATABASE_URL (got host: ${dbHost || 'empty'})`
  );
}

const RUN_ID = `obtel_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const shortHex = crypto.randomBytes(4).toString('hex');
const SECRET = process.env.NEXTAUTH_SECRET || 'phase4a-test-secret';
process.env.NEXTAUTH_SECRET = SECRET;

async function makeToken(user: { id: string; email: string }): Promise<string> {
  return encode({ secret: SECRET, token: { sub: user.id, email: user.email } });
}

describe('Phase 4a — Exploration telemetry & retention (real DB)', () => {
  let server: http.Server;
  let baseUrl: string;

  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const createdProjectIds: string[] = [];

  let workspaceId: string;
  let projectId: string;
  let otherProjectId: string;
  let issueId: string;
  let otherIssueId: string;
  let shareToken: string;

  let activeUser: { id: string; email: string; token: string };
  let expiredUser: { id: string; email: string; token: string };
  let disabledUser: { id: string; email: string; token: string };
  let outsider: { id: string; email: string; token: string };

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
          username: `ot_${shortHex}_${suffix}`.toLowerCase().slice(0, 28),
          name,
        },
        select: { id: true, email: true },
      });
      createdUserIds.push(user.id);
      return { ...user, token: await makeToken(user) };
    };

    activeUser = await mkUser('act', 'Active Joiner');
    expiredUser = await mkUser('exp', 'Expired Joiner');
    disabledUser = await mkUser('dis', 'Disabled Joiner');
    outsider = await mkUser('out', 'Outsider');

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${RUN_ID}`,
        slug: `${RUN_ID}-ws`,
        ownerId: activeUser.id,
        members: {
          createMany: {
            data: [
              { userId: activeUser.id, role: WorkspaceRole.ADMIN },
              { userId: expiredUser.id, role: WorkspaceRole.MEMBER },
              { userId: disabledUser.id, role: WorkspaceRole.MEMBER },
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
        slug: `T${RUN_ID.slice(-5).toUpperCase()}`,
        createdBy: activeUser.id,
        members: {
          createMany: {
            data: [
              { userId: activeUser.id, role: ProjectRole.ADMIN, onboardingEnabled: true },
              {
                userId: expiredUser.id,
                role: ProjectRole.MEMBER,
                onboardingEnabled: true,
                joinedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
              },
              {
                userId: disabledUser.id,
                role: ProjectRole.MEMBER,
                onboardingEnabled: false,
              },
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

    const other = await prisma.project.create({
      data: {
        workspaceId,
        name: `Other ${RUN_ID}`,
        slug: `O${RUN_ID.slice(-5).toUpperCase()}`,
        createdBy: activeUser.id,
        issueStatuses: {
          create: { name: 'Todo', position: 1, isDefault: true, isDone: false },
        },
      },
      include: { issueStatuses: true },
    });
    otherProjectId = other.id;
    createdProjectIds.push(other.id);

    shareToken = `share_${RUN_ID}`;
    await prisma.projectShare.create({
      data: { projectId, createdBy: activeUser.id, token: shareToken },
    });

    const iss = await prisma.issue.create({
      data: {
        projectId,
        creatorId: activeUser.id,
        statusId: project.issueStatuses[0].id,
        title: 'Tracked issue',
        sequenceId: 1,
      },
      select: { id: true },
    });
    issueId = iss.id;

    const otherIss = await prisma.issue.create({
      data: {
        projectId: otherProjectId,
        creatorId: activeUser.id,
        statusId: other.issueStatuses[0].id,
        title: 'Other project issue',
        sequenceId: 1,
      },
      select: { id: true },
    });
    otherIssueId = otherIss.id;
  }, 90000);

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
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

  it('1. Enforces window, onboardingEnabled, auth, cross-project 404, 20/day cap, and multi-day uniqueness', async () => {
    // Share-link viewer rejected
    const rShare = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/telemetry?viewerToken=${shareToken}`,
      { 'x-viewer-token': shareToken },
      { entityType: 'ISSUE', entityId: issueId }
    );
    expect(rShare.status).toBe(401);

    // Non-member -> 403
    const rOut = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/telemetry`,
      { Authorization: `Bearer ${outsider.token}` },
      { entityType: 'ISSUE', entityId: issueId }
    );
    expect(rOut.status).toBe(403);

    // Outside 7-day window -> 204, NO row
    const rExp = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/telemetry`,
      { Authorization: `Bearer ${expiredUser.token}` },
      { entityType: 'ISSUE', entityId: issueId }
    );
    expect(rExp.status).toBe(204);
    expect(
      await prisma.onboardingExplorationEvent.count({
        where: { projectId, userId: expiredUser.id },
      })
    ).toBe(0);

    // onboardingEnabled = false -> 204, NO row
    const rDis = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/telemetry`,
      { Authorization: `Bearer ${disabledUser.token}` },
      { entityType: 'ISSUE', entityId: issueId }
    );
    expect(rDis.status).toBe(204);
    expect(
      await prisma.onboardingExplorationEvent.count({
        where: { projectId, userId: disabledUser.id },
      })
    ).toBe(0);

    // Cross-project entity -> 404, NO row
    const rCross = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/telemetry`,
      { Authorization: `Bearer ${activeUser.token}` },
      { entityType: 'ISSUE', entityId: otherIssueId }
    );
    expect(rCross.status).toBe(404);
    expect(
      await prisma.onboardingExplorationEvent.count({
        where: { projectId, userId: activeUser.id },
      })
    ).toBe(0);

    // 25 views of same item in a day -> 1 row, viewCount capped at 20
    for (let i = 0; i < 25; i++) {
      const r = await apiReq(
        'POST',
        `/api/projects/${projectId}/onboarding/telemetry`,
        { Authorization: `Bearer ${activeUser.token}` },
        { entityType: 'ISSUE', entityId: issueId }
      );
      expect(r.status).toBe(204);
    }

    const rowsDay1 = await prisma.onboardingExplorationEvent.findMany({
      where: { projectId, userId: activeUser.id, entityId: issueId },
    });
    expect(rowsDay1).toHaveLength(1);
    expect(rowsDay1[0].viewCount).toBe(20);

    // Backdate existing row to yesterday and send one more -> 2 rows total
    await prisma.$executeRaw`
      UPDATE "onboarding_exploration_events"
      SET "viewDate" = ((NOW() AT TIME ZONE 'UTC')::date - 1)
      WHERE "id" = ${rowsDay1[0].id}
    `;
    const rDay2 = await apiReq(
      'POST',
      `/api/projects/${projectId}/onboarding/telemetry`,
      { Authorization: `Bearer ${activeUser.token}` },
      { entityType: 'ISSUE', entityId: issueId }
    );
    expect(rDay2.status).toBe(204);

    const twoDays = await prisma.onboardingExplorationEvent.findMany({
      where: { projectId, userId: activeUser.id, entityId: issueId },
      orderBy: { viewDate: 'asc' },
    });
    expect(twoDays).toHaveLength(2);
    expect(twoDays[1].viewCount).toBe(1);
  }, 120000);

  it('3. runRetention deletes events >90d, archived briefs/reports >90d, terminal jobs >30d and keeps newer rows', async () => {
    const now = new Date('2026-12-30T12:00:00Z');
    const oldEventDate = new Date('2026-09-30T00:00:00Z'); // 91 days ago
    const newEventDate = new Date('2026-12-20T00:00:00Z'); // 10 days ago
    const oldArchive = new Date(now.getTime() - 91 * 24 * 60 * 60 * 1000);
    const newArchive = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
    const oldJobTs = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
    const newJobTs = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

    const oldEv = await prisma.onboardingExplorationEvent.create({
      data: {
        projectId,
        userId: expiredUser.id,
        entityType: OnboardingEntityType.ISSUE,
        entityId: issueId,
        viewDate: oldEventDate,
      },
      select: { id: true },
    });
    const newEv = await prisma.onboardingExplorationEvent.create({
      data: {
        projectId,
        userId: expiredUser.id,
        entityType: OnboardingEntityType.ISSUE,
        entityId: issueId,
        viewDate: newEventDate,
      },
      select: { id: true },
    });

    const oldBrief = await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: expiredUser.id,
        memberJoinedAt: oldArchive,
        status: OnboardingArtifactStatus.ARCHIVED,
        archivedAt: oldArchive,
      },
      select: { id: true },
    });
    const newBrief = await prisma.onboardingBrief.create({
      data: {
        projectId,
        userId: disabledUser.id,
        memberJoinedAt: newArchive,
        status: OnboardingArtifactStatus.ARCHIVED,
        archivedAt: newArchive,
      },
      select: { id: true },
    });

    const oldReport = await prisma.onboardingReadinessReport.create({
      data: {
        projectId,
        userId: expiredUser.id,
        memberJoinedAt: oldArchive,
        windowStart: oldArchive,
        windowEnd: oldArchive,
        status: OnboardingArtifactStatus.ARCHIVED,
        archivedAt: oldArchive,
      },
      select: { id: true },
    });
    const newReport = await prisma.onboardingReadinessReport.create({
      data: {
        projectId,
        userId: disabledUser.id,
        memberJoinedAt: newArchive,
        windowStart: newArchive,
        windowEnd: newArchive,
        status: OnboardingArtifactStatus.ARCHIVED,
        archivedAt: newArchive,
      },
      select: { id: true },
    });

    const oldJob = await prisma.onboardingGenerationJob.create({
      data: {
        projectId,
        userId: expiredUser.id,
        kind: OnboardingJobKind.DAY0_BRIEF,
        version: 1,
        memberJoinedAt: oldJobTs,
        status: OnboardingJobStatus.COMPLETED,
      },
      select: { id: true },
    });
    await prisma.$executeRaw`
      UPDATE "onboarding_generation_jobs" SET "updatedAt" = ${oldJobTs} WHERE "id" = ${oldJob.id}
    `;

    const newJob = await prisma.onboardingGenerationJob.create({
      data: {
        projectId,
        userId: disabledUser.id,
        kind: OnboardingJobKind.DAY0_BRIEF,
        version: 1,
        memberJoinedAt: newJobTs,
        status: OnboardingJobStatus.CANCELLED,
      },
      select: { id: true },
    });
    await prisma.$executeRaw`
      UPDATE "onboarding_generation_jobs" SET "updatedAt" = ${newJobTs} WHERE "id" = ${newJob.id}
    `;

    const res = await runRetention(now);
    expect(res.explorationEventsDeleted).toBe(1);
    expect(res.archivedBriefsDeleted).toBe(1);
    expect(res.archivedReportsDeleted).toBe(1);
    expect(res.oldJobsDeleted).toBe(1);

    expect(await prisma.onboardingExplorationEvent.findUnique({ where: { id: oldEv.id } })).toBeNull();
    expect(await prisma.onboardingExplorationEvent.findUnique({ where: { id: newEv.id } })).not.toBeNull();
    expect(await prisma.onboardingBrief.findUnique({ where: { id: oldBrief.id } })).toBeNull();
    expect(await prisma.onboardingBrief.findUnique({ where: { id: newBrief.id } })).not.toBeNull();
    expect(await prisma.onboardingReadinessReport.findUnique({ where: { id: oldReport.id } })).toBeNull();
    expect(await prisma.onboardingReadinessReport.findUnique({ where: { id: newReport.id } })).not.toBeNull();
    expect(await prisma.onboardingGenerationJob.findUnique({ where: { id: oldJob.id } })).toBeNull();
    expect(await prisma.onboardingGenerationJob.findUnique({ where: { id: newJob.id } })).not.toBeNull();
  }, 90000);
});
