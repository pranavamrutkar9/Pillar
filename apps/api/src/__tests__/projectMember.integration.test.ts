import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { encode } from 'next-auth/jwt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContributionType,
  ProjectRole,
  ProjectShowcasePolicy,
  ProjectSlugKind,
  RfcVoteType,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/client.js';
import projectMembersRouter from '../routes/projectMembers.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { projectShowcaseService } from '../services/projectShowcase.service.js';
import { buildPublicProfile, loadProfileData } from '../services/profile.service.js';
import { rfcService } from '../services/rfc.service.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(
    `ABORT: projectMember.integration.test.ts requires a non-production DATABASE_URL (got host: ${dbHost || 'empty'})`
  );
}

const RUN_ID = `pmtest_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const SHOWCASE_SLUG = `pm-sc-${crypto.randomBytes(4).toString('hex')}`;
const SECRET = process.env.NEXTAUTH_SECRET || 'phase1-test-secret';
process.env.NEXTAUTH_SECRET = SECRET;

async function makeToken(user: { id: string; email: string }): Promise<string> {
  return encode({
    secret: SECRET,
    token: { sub: user.id, email: user.email },
  });
}

describe('Phase 1 — projectMember management (real DB integration)', () => {
  let server: http.Server;
  let baseUrl: string;

  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const createdProjectIds: string[] = [];

  let adminUser: { id: string; email: string; token: string };
  let wsMemberA: { id: string; email: string; token: string };
  let wsMemberB: { id: string; email: string; token: string };
  let wsMemberNoRow: { id: string; email: string; token: string };
  let wsMemberConcurrent: { id: string; email: string; token: string };
  let wsMemberPrivacy: { id: string; email: string; token: string };
  let outsiderUser: { id: string; email: string; token: string };

  let workspaceId: string;
  let projectId: string;
  let otherProjectId: string;
  let moduleInProjectId: string;
  let moduleInOtherProjectId: string;
  let rfcId: string;
  let rfcSectionId: string;

  async function apiRequest(
    method: string,
    path: string,
    token: string,
    body?: unknown
  ): Promise<{ status: number; json: any }> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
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
    app.use('/api/projects/:projectId/members', projectMembersRouter);
    app.use(errorHandler);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const shortHex = crypto.randomBytes(4).toString('hex');
    const mkUser = async (suffix: string, extra: Record<string, unknown> = {}) => {
      const handleBase = `pm_${shortHex}_${suffix}`.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 28);
      const user = await prisma.user.create({
        data: {
          email: `${RUN_ID}_${suffix}@example.test`,
          username: handleBase,
          name: `Test ${suffix}`,
          ...extra,
        },
        select: { id: true, email: true },
      });
      createdUserIds.push(user.id);
      const token = await makeToken(user);
      return { ...user, token };
    };

    adminUser = await mkUser('admin');
    wsMemberA = await mkUser('mema');
    wsMemberB = await mkUser('memb');
    wsMemberNoRow = await mkUser('norow');
    wsMemberConcurrent = await mkUser('conc');
    wsMemberPrivacy = await mkUser('priv', { isProfilePublic: true });
    outsiderUser = await mkUser('out');

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${RUN_ID}`,
        slug: `${RUN_ID}-ws`,
        ownerId: adminUser.id,
        members: {
          createMany: {
            data: [
              { userId: adminUser.id, role: WorkspaceRole.ADMIN },
              { userId: wsMemberA.id, role: WorkspaceRole.MEMBER },
              { userId: wsMemberB.id, role: WorkspaceRole.MEMBER },
              { userId: wsMemberNoRow.id, role: WorkspaceRole.MEMBER },
              { userId: wsMemberConcurrent.id, role: WorkspaceRole.MEMBER },
              { userId: wsMemberPrivacy.id, role: WorkspaceRole.MEMBER },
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
        slug: `P${RUN_ID.slice(-6).toUpperCase()}`,
        createdBy: adminUser.id,
        showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
        isShowcasePublic: true,
        showcaseSlug: SHOWCASE_SLUG,
        showTeam: true,
        members: {
          create: {
            userId: adminUser.id,
            role: ProjectRole.ADMIN,
          },
        },
        slugEntries: {
          create: {
            slug: SHOWCASE_SLUG,
            kind: ProjectSlugKind.ACTIVE,
          },
        },
      },
      select: { id: true },
    });
    projectId = project.id;
    createdProjectIds.push(project.id);

    const otherProject = await prisma.project.create({
      data: {
        workspaceId,
        name: `Other ${RUN_ID}`,
        slug: `O${RUN_ID.slice(-6).toUpperCase()}`,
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
    otherProjectId = otherProject.id;
    createdProjectIds.push(otherProject.id);

    const mod1 = await prisma.module.create({
      data: { projectId, name: `Core ${RUN_ID}` },
      select: { id: true },
    });
    moduleInProjectId = mod1.id;

    const mod2 = await prisma.module.create({
      data: { projectId: otherProjectId, name: `OtherMod ${RUN_ID}` },
      select: { id: true },
    });
    moduleInOtherProjectId = mod2.id;

    const rfc = await prisma.rfc.create({
      data: {
        projectId,
        authorId: adminUser.id,
        title: `RFC ${RUN_ID}`,
        summary: 'Test RFC',
        sections: {
          create: {
            title: 'Proposal',
            content: 'Body',
            position: 1,
          },
        },
      },
      include: { sections: true },
    });
    rfcId = rfc.id;
    rfcSectionId = rfc.sections[0].id;
  }, 180000);

  afterAll(async () => {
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
      await prisma.contribution.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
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
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await prisma.$disconnect();
  }, 180000);

  it('1. POST happy path, validation guards (400), PATCH strictness, and DELETE cleanup', async () => {
    // Non-workspace user -> 400
    const rOutsider = await apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
      userId: outsiderUser.id,
    });
    expect(rOutsider.status).toBe(400);

    // Module from another project -> 400
    const rBadMod = await apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
      userId: wsMemberA.id,
      assignedModuleId: moduleInOtherProjectId,
    });
    expect(rBadMod.status).toBe(400);

    // Self as lead -> 400
    const rSelfLead = await apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
      userId: wsMemberA.id,
      leadId: wsMemberA.id,
    });
    expect(rSelfLead.status).toBe(400);

    // Non-eligible lead (workspace MEMBER with no ProjectMember row) -> 400
    const rBadLead = await apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
      userId: wsMemberA.id,
      leadId: wsMemberNoRow.id,
    });
    expect(rBadLead.status).toBe(400);

    // Happy path POST
    const rAdd = await apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
      userId: wsMemberA.id,
      role: 'MEMBER',
      assignedModuleId: moduleInProjectId,
      leadId: adminUser.id,
      onboardingEnabled: true,
    });
    expect(rAdd.status).toBe(201);
    expect(rAdd.json.data.userId).toBe(wsMemberA.id);
    expect(rAdd.json.data.assignedModuleId).toBe(moduleInProjectId);
    expect(rAdd.json.data.leadId).toBe(adminUser.id);
    expect(rAdd.json.data.onboardingEnabled).toBe(true);

    const joinedEvent = await prisma.event.findFirst({
      where: {
        projectId,
        eventType: 'project.member_joined',
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(joinedEvent).not.toBeNull();

    // PATCH with onboardingEnabled MUST be rejected (400)
    const rPatchForbiddenField = await apiRequest(
      'PATCH',
      `/api/projects/${projectId}/members/${wsMemberA.id}`,
      adminUser.token,
      { onboardingEnabled: false }
    );
    expect(rPatchForbiddenField.status).toBe(400);

    // PATCH happy path
    const rPatch = await apiRequest(
      'PATCH',
      `/api/projects/${projectId}/members/${wsMemberA.id}`,
      adminUser.token,
      { role: 'VIEWER', assignedModuleId: null }
    );
    expect(rPatch.status).toBe(200);
    expect(rPatch.json.data.role).toBe('VIEWER');
    expect(rPatch.json.data.assignedModuleId).toBeNull();

    // Add wsMemberB so DELETE can be exercised without breaking test 5
    const rAddB = await apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
      userId: wsMemberB.id,
    });
    expect(rAddB.status).toBe(201);

    const rDelB = await apiRequest(
      'DELETE',
      `/api/projects/${projectId}/members/${wsMemberB.id}`,
      adminUser.token
    );
    expect(rDelB.status).toBe(200);
    expect(rDelB.json.data.removed).toBe(true);

    const checkDeleted = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: wsMemberB.id } },
    });
    expect(checkDeleted).toBeNull();
  }, 90000);

  it('2. Two concurrent identical POSTs -> exactly one 201, one 409, one row', async () => {
    const [res1, res2] = await Promise.all([
      apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
        userId: wsMemberConcurrent.id,
        role: 'MEMBER',
      }),
      apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
        userId: wsMemberConcurrent.id,
        role: 'MEMBER',
      }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    const rows = await prisma.projectMember.findMany({
      where: { projectId, userId: wsMemberConcurrent.id },
    });

    console.log('[CONCURRENCY RESULT]', JSON.stringify({ statuses, rowCount: rows.length }));
    expect(statuses).toEqual([201, 409]);
    expect(rows).toHaveLength(1);
  }, 30000);

  it('3. Non-admin workspace MEMBER cannot POST/PATCH/DELETE (403) and can GET (200)', async () => {
    const rGet = await apiRequest('GET', `/api/projects/${projectId}/members`, wsMemberNoRow.token);
    expect(rGet.status).toBe(200);

    const rPost = await apiRequest('POST', `/api/projects/${projectId}/members`, wsMemberNoRow.token, {
      userId: wsMemberB.id,
    });
    expect(rPost.status).toBe(403);

    const rPatch = await apiRequest(
      'PATCH',
      `/api/projects/${projectId}/members/${wsMemberA.id}`,
      wsMemberNoRow.token,
      { role: 'ADMIN' }
    );
    expect(rPatch.status).toBe(403);

    const rDelete = await apiRequest(
      'DELETE',
      `/api/projects/${projectId}/members/${wsMemberA.id}`,
      wsMemberNoRow.token
    );
    expect(rDelete.status).toBe(403);
  }, 30000);

  it('4. PRIVACY: adding member to PUBLIC_ALLOWED showcase exposes neither team listing nor contributions without preference', async () => {
    await prisma.contribution.create({
      data: {
        userId: wsMemberPrivacy.id,
        projectId,
        type: ContributionType.ISSUE_CLOSED,
        sourceId: `${RUN_ID}_iss_1`,
        occurredAt: new Date(),
      },
    });

    const rAdd = await apiRequest('POST', `/api/projects/${projectId}/members`, adminUser.token, {
      userId: wsMemberPrivacy.id,
      role: 'MEMBER',
    });
    expect(rAdd.status).toBe(201);

    const showcase = await projectShowcaseService.getPublicShowcase(SHOWCASE_SLUG);
    const profileData = await loadProfileData(wsMemberPrivacy.id);
    const publicProfile = buildPublicProfile(profileData);

    console.log(
      '[PRIVACY SHOWCASE TEAM]',
      JSON.stringify(showcase && 'team' in showcase ? showcase.team : showcase)
    );
    console.log(
      '[PRIVACY PUBLIC PROFILE]',
      JSON.stringify({
        status: publicProfile.status,
        totals: publicProfile.status === 'PUBLIC' ? publicProfile.totals : null,
        projects: publicProfile.status === 'PUBLIC' ? publicProfile.projects : null,
      })
    );

    expect(showcase).not.toBeNull();
    expect(showcase && 'team' in showcase ? showcase.team.members : []).toEqual([]);
    expect(publicProfile.status).toBe('PUBLIC');
    if (publicProfile.status === 'PUBLIC') {
      expect(publicProfile.projects).toEqual([]);
      expect(publicProfile.totals.issuesClosed).toBe(0);
    }
  }, 30000);

  it('5. RFC comment and vote succeed for added member and still fail for workspace member with no row', async () => {
    // Added member succeeds
    const comment = await rfcService.addSectionComment(
      rfcSectionId,
      projectId,
      wsMemberA.id,
      'Looks solid'
    );
    expect(comment.authorId).toBe(wsMemberA.id);

    const vote = await rfcService.castVote(
      rfcId,
      projectId,
      wsMemberA.id,
      RfcVoteType.APPROVE
    );
    expect(vote.vote).toBe(RfcVoteType.APPROVE);

    // Workspace member with no ProjectMember row still fails
    await expect(
      rfcService.addSectionComment(rfcSectionId, projectId, wsMemberNoRow.id, 'Blocked')
    ).rejects.toThrow('Only project members can comment on RFCs');

    await expect(
      rfcService.castVote(rfcId, projectId, wsMemberNoRow.id, RfcVoteType.APPROVE)
    ).rejects.toThrow('Only project members can vote');
  }, 30000);
});
