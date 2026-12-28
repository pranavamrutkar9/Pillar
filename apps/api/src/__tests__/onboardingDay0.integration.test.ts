import 'dotenv/config';
import crypto from 'node:crypto';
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
import { aiService } from '../services/ai.service.js';
import { projectMemberService } from '../services/projectMember.service.js';
import {
  claimDueJob,
} from '../services/onboarding/dispatch/generationQueue.js';
import {
  clearHandlers,
  registerHandler,
  runPollerTick,
} from '../services/onboarding/dispatch/dbPoller.js';
import {
  DAY0_DAILY_LLM_CAP,
  generateDay0Brief,
  type StructuredProviderLike,
} from '../services/onboarding/generateDay0Brief.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(
    `ABORT: onboardingDay0.integration.test.ts requires a non-production DATABASE_URL (got host: ${dbHost || 'empty'})`
  );
}

const RUN_ID = `d0test_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const shortHex = crypto.randomBytes(4).toString('hex');

describe('Phase 2b-i — Day 0 Brief generation & poison-job sweep (real DB)', () => {
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const createdProjectIds: string[] = [];

  let workspaceId: string;
  let richProjectId: string;
  let emptyProjectId: string;
  let capProjectId: string;
  let moduleId: string;
  let adrId: string;
  let starterIssueId: string;

  let adminUser: { id: string; name: string; username: string; email: string };
  let joinerUser: { id: string; name: string; username: string; email: string };
  let poisonUser: { id: string; name: string; username: string; email: string };

  async function mkUser(suffix: string, name: string) {
    const username = `d0_${shortHex}_${suffix}`.toLowerCase().slice(0, 28);
    const email = `${RUN_ID}_${suffix}@secretcorp.test`;
    const user = await prisma.user.create({
      data: { email, username, name },
      select: { id: true, name: true, username: true, email: true },
    });
    createdUserIds.push(user.id);
    return { ...user, name, username, email };
  }

  beforeAll(async () => {
    adminUser = await mkUser('adm', 'Ravi Deshmukh');
    joinerUser = await mkUser('jnr', 'Priya Kulkarni');
    poisonUser = await mkUser('psn', 'Poison CaseUser');

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${RUN_ID}`,
        slug: `${RUN_ID}-ws`,
        ownerId: adminUser.id,
        members: {
          createMany: {
            data: [
              { userId: adminUser.id, role: WorkspaceRole.ADMIN },
              { userId: joinerUser.id, role: WorkspaceRole.MEMBER },
              { userId: poisonUser.id, role: WorkspaceRole.MEMBER },
            ],
          },
        },
      },
      select: { id: true },
    });
    workspaceId = ws.id;
    createdWorkspaceIds.push(ws.id);

    // Rich project
    const rich = await prisma.project.create({
      data: {
        workspaceId,
        name: `Rich ${RUN_ID}`,
        slug: `R${RUN_ID.slice(-5).toUpperCase()}`,
        description: 'Internal developer workflow tracker with automated onboarding.',
        techStack: ['TypeScript', 'PostgreSQL', 'Next.js'],
        createdBy: adminUser.id,
        members: {
          create: { userId: adminUser.id, role: ProjectRole.ADMIN },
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
    richProjectId = rich.id;
    createdProjectIds.push(rich.id);
    const todoStatusId = rich.issueStatuses.find((s) => !s.isDone)!.id;

    const mod = await prisma.module.create({
      data: {
        projectId: richProjectId,
        name: 'Auth & Permissions',
        description: 'Handles RBAC and session tokens',
        ownerId: adminUser.id,
      },
      select: { id: true },
    });
    moduleId = mod.id;

    const adr = await prisma.adr.create({
      data: {
        projectId: richProjectId,
        authorId: adminUser.id,
        title: 'Use PostgreSQL row locks for concurrency',
        context: 'Concurrent joins can duplicate rows.',
        decision: 'Acquire FOR UPDATE lock on the project row first.',
        consequences: 'Simple, deterministic serialization.',
        status: AdrStatus.ACCEPTED,
        modules: { create: { moduleId } },
      },
      select: { id: true },
    });
    adrId = adr.id;

    const iss = await prisma.issue.create({
      data: {
        projectId: richProjectId,
        creatorId: adminUser.id,
        statusId: todoStatusId,
        moduleId,
        title: 'Add inline validation message to role dropdown',
        description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Small UI improvement' }] }] },
        priority: Priority.LOW,
        estimate: 2,
        sequenceId: 1,
      },
      select: { id: true },
    });
    starterIssueId = iss.id;

    await prisma.contribution.create({
      data: {
        userId: adminUser.id,
        projectId: richProjectId,
        type: ContributionType.ADR_AUTHORED,
        sourceId: adr.id,
        occurredAt: new Date(),
      },
    });

    // Empty project (0 ADRs, 0 contributors with contribs, 0 starters, no description)
    const empty = await prisma.project.create({
      data: {
        workspaceId,
        name: `Empty ${RUN_ID}`,
        slug: `E${RUN_ID.slice(-5).toUpperCase()}`,
        createdBy: adminUser.id,
        members: { create: { userId: adminUser.id, role: ProjectRole.ADMIN } },
      },
      select: { id: true },
    });
    emptyProjectId = empty.id;
    createdProjectIds.push(empty.id);

    // Cap project (seeded with DAY0_DAILY_LLM_CAP non-fallback briefs today)
    const cap = await prisma.project.create({
      data: {
        workspaceId,
        name: `Cap ${RUN_ID}`,
        slug: `C${RUN_ID.slice(-5).toUpperCase()}`,
        description: 'Project at daily cap.',
        createdBy: adminUser.id,
        members: { create: { userId: adminUser.id, role: ProjectRole.ADMIN } },
      },
      select: { id: true },
    });
    capProjectId = cap.id;
    createdProjectIds.push(cap.id);

    const capUsers: string[] = [];
    for (let i = 0; i < DAY0_DAILY_LLM_CAP; i++) {
      const cu = await mkUser(`c${i}`, `Cap User ${i}`);
      capUsers.push(cu.id);
    }
    const now = new Date();
    await prisma.onboardingBrief.createMany({
      data: capUsers.map((uid) => ({
        projectId: capProjectId,
        userId: uid,
        memberJoinedAt: now,
        status: OnboardingArtifactStatus.READY,
        usedFallback: false,
        generatedAt: now,
        version: 1,
      })),
    });
  }, 90000);

  afterEach(() => {
    clearHandlers();
    vi.restoreAllMocks();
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
    await prisma.$disconnect();
  }, 60000);

  it('0a. poison job crashed on last attempt (expired lease, attemptCount >= maxAttempts) is swept terminal FAILED and never reclaimed', async () => {
    await projectMemberService.addMember(emptyProjectId, adminUser.id, {
      userId: poisonUser.id,
    });
    const job = await prisma.onboardingGenerationJob.findFirstOrThrow({
      where: { projectId: emptyProjectId, userId: poisonUser.id },
    });
    await prisma.onboardingGenerationJob.update({
      where: { id: job.id },
      data: {
        status: OnboardingJobStatus.CLAIMED,
        leaseOwner: 'crashed-proc',
        leaseExpiresAt: new Date(Date.now() - 120_000),
        attemptCount: job.maxAttempts,
      },
    });

    // Direct claimDueJob must NOT pick it up
    const directClaim = await claimDueJob('other-inst', [OnboardingJobKind.DAY0_BRIEF]);
    expect(directClaim?.id).not.toBe(job.id);

    // Poller tick sweeps it terminally FAILED (and brief FAILED)
    registerHandler(OnboardingJobKind.DAY0_BRIEF, async () => {
      throw new Error('Should never run for exhausted job');
    });
    const tick = await runPollerTick('sweep-inst');
    expect(tick.swept).toBeGreaterThanOrEqual(1);

    const jobAfter = await prisma.onboardingGenerationJob.findUniqueOrThrow({ where: { id: job.id } });
    const briefAfter = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId: emptyProjectId, userId: poisonUser.id } },
    });
    expect(jobAfter.status).toBe(OnboardingJobStatus.FAILED);
    expect(jobAfter.leaseOwner).toBeNull();
    expect(briefAfter.status).toBe(OnboardingArtifactStatus.FAILED);

    // Subsequent claimDueJob still never reclaims it
    const afterClaim = await claimDueJob('other-inst-2', [OnboardingJobKind.DAY0_BRIEF]);
    expect(afterClaim?.id).not.toBe(job.id);

    await prisma.onboardingGenerationJob.delete({ where: { id: job.id } });
  }, 60000);

  it('4. Empty project -> deterministic READY brief, zero LLM calls, never FAILED', async () => {
    const callStructured = vi.fn();
    const provider: StructuredProviderLike = { callStructured };

    const res = await generateDay0Brief(
      { projectId: emptyProjectId, userId: joinerUser.id },
      { provider }
    );
    expect(callStructured).not.toHaveBeenCalled();
    expect(res.usedFallback).toBe(false);
    expect(res.generationModel).toBe('deterministic-empty');
    const content = res.content as any;
    expect(content.schemaVersion).toBe(1);
    expect(content.projectOverview.name).toContain('Empty ');
    expect(content.topDecisions).toEqual([]);
    expect(content.whoToTalkTo).toEqual([]);
    expect(content.starterIssues).toEqual([]);
  }, 60000);

  it('5. Provider throws or aborts -> deterministic READY fallback with usedFallback: true', async () => {
    const hangingProvider: StructuredProviderLike = {
      callStructured: vi.fn(async ({ signal }) => {
        await new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('Aborted')));
          setTimeout(() => reject(new Error('Upstream timeout')), 50);
        });
        throw new Error('unreachable');
      }),
    };

    const res = await generateDay0Brief(
      { projectId: richProjectId, userId: joinerUser.id },
      { provider: hangingProvider }
    );
    expect(res.usedFallback).toBe(true);
    expect(res.generationModel).toBe('deterministic-fallback');
    expect((res.content as any).topDecisions).toHaveLength(1);
  }, 60000);

  it('6. callStructured repairs once on invalid JSON and throws after second invalid JSON (caller falls back)', async () => {
    const prevGroq = process.env.GROQ_API_KEY;
    const prevGem = process.env.GEMINI_API_KEY;
    process.env.GROQ_API_KEY = 'gsk_fake_test_key';
    process.env.GEMINI_API_KEY = '';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '{not valid json' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const res = await generateDay0Brief(
        { projectId: richProjectId, userId: joinerUser.id },
        { provider: aiService }
      );
      expect(res.usedFallback).toBe(true);
      // 3 Groq models * 2 attempts (initial + 1 repair retry) = 6 calls
      expect(fetchSpy).toHaveBeenCalledTimes(6);
    } finally {
      process.env.GROQ_API_KEY = prevGroq;
      process.env.GEMINI_API_KEY = prevGem;
    }
  }, 60000);

  it('7. Daily cap reached -> provider NOT called (0 calls), usedFallback: true', async () => {
    const callStructured = vi.fn();
    const provider: StructuredProviderLike = { callStructured };

    const res = await generateDay0Brief(
      { projectId: capProjectId, userId: joinerUser.id },
      { provider }
    );
    expect(callStructured).not.toHaveBeenCalled();
    expect(res.usedFallback).toBe(true);
    expect(res.generationModel).toBe('deterministic-cap-fallback');
  }, 60000);

  it('8 & 9. End-to-end poller tick creates hydrated READY brief + 1 notification; captured prompt has NO names, emails, or usernames', async () => {
    await projectMemberService.addMember(richProjectId, adminUser.id, {
      userId: joinerUser.id,
      role: ProjectRole.MEMBER,
      assignedModuleId: moduleId,
    });

    let capturedSystem = '';
    let capturedUserJson = '';
    const mockProvider: StructuredProviderLike = {
      callStructured: vi.fn(async ({ system, userJson }) => {
        capturedSystem = system;
        capturedUserJson = userJson;
        return {
          provider: 'groq' as const,
          model: 'mock-groq',
          durationMs: 42,
          data: {
            overviewSummary: 'A workflow tracker focused on safe concurrency.',
            whyItExists: ['Coordinates project tasks with row-level lock safety.'],
            topDecisions: [
              { adrId, impactSummary: 'Directly governs membership & brief writes.' },
              { adrId: 'hallucinated_adr', impactSummary: 'MUST BE DROPPED' },
            ],
            whoToTalkTo: [
              { userId: adminUser.id, suggestedTopic: 'Ask about lock ordering in Auth & Permissions.' },
            ],
            healthSummary: 'No blocked or failing-CI issues right now.',
            starterIssues: [
              {
                issueId: starterIssueId,
                whySafe: 'Small isolated UI change with no blockers.',
                whatYouWillLearn: 'Form validation conventions.',
              },
            ],
          } as any,
        };
      }),
    };

    registerHandler(OnboardingJobKind.DAY0_BRIEF, (job) =>
      generateDay0Brief(job, { provider: mockProvider })
    );

    const tick = await runPollerTick('e2e-day0-inst');
    expect(tick.ran).toBe(true);
    expect(tick.finalized).toBe(true);

    // Print captured prompt for review (Test 9)
    console.log('[CAPTURED PROMPT TEST 9 SYSTEM]', capturedSystem);
    console.log('[CAPTURED PROMPT TEST 9 USER]', capturedUserJson);

    // Assert NO names, emails, or usernames appear anywhere in prompt
    for (const user of [adminUser, joinerUser]) {
      expect(capturedUserJson).not.toContain(user.name);
      expect(capturedUserJson).not.toContain(user.email);
      expect(capturedUserJson).not.toContain(user.username);
    }
    expect(capturedUserJson.length).toBeLessThanOrEqual(18_000);

    const brief = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId: richProjectId, userId: joinerUser.id } },
    });
    const notifs = await prisma.notification.count({
      where: { userId: joinerUser.id, type: NotificationType.ONBOARDING_BRIEF_READY },
    });

    expect(brief.status).toBe(OnboardingArtifactStatus.READY);
    expect(brief.usedFallback).toBe(false);
    expect(brief.generationModel).toBe('groq:mock-groq');
    expect(notifs).toBe(1);

    const content = brief.content as any;
    expect(content.topDecisions).toHaveLength(1);
    expect(content.topDecisions[0].title).toBe('Use PostgreSQL row locks for concurrency');
    expect(content.whoToTalkTo[0].displayName).toBe(adminUser.name);
    expect(content.starterIssues[0].sequenceId).toBe(1);
    expect(content.starterIssues[0].href).toBe(`/projects/${richProjectId}/issues/1`);
  }, 60000);
});
