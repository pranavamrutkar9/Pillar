import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const apiRequire = createRequire(path.resolve(__dirname, '../../apps/api/package.json'));
const webRequire = createRequire(path.resolve(__dirname, '../../apps/web/package.json'));

const dotenv = apiRequire('dotenv');
const { PrismaClient } = apiRequire('@prisma/client');
const { encode } = webRequire('next-auth/jwt');

const repoRoot = path.resolve(__dirname, '../..');
const apiEnv = dotenv.parse(fs.readFileSync(path.join(repoRoot, 'apps/api/.env')));
const webEnv = dotenv.parse(fs.readFileSync(path.join(repoRoot, 'apps/web/.env.local')));

const dbParsed = new URL(apiEnv.DATABASE_URL || '');
const directParsed = new URL(apiEnv.DIRECT_URL || '');
if (
  dbParsed.hostname.includes('ep-wild-pine-ati5ind9') ||
  directParsed.hostname.includes('ep-wild-pine-ati5ind9') ||
  directParsed.hostname.includes('-pooler')
) {
  throw new Error(`ABORT: bad DB hosts db=${dbParsed.hostname} direct=${directParsed.hostname}`);
}
dbParsed.searchParams.set('connect_timeout', '30');
dbParsed.searchParams.set('pool_timeout', '30');
directParsed.searchParams.set('connect_timeout', '30');
directParsed.searchParams.set('pool_timeout', '30');

const SHARED_SECRET = webEnv.NEXTAUTH_SECRET || apiEnv.NEXTAUTH_SECRET || 'e2e-day7-secret';
const API_PORT = 4094;
const WEB_PORT = 3094;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

const prisma = new PrismaClient({ datasources: { db: { url: dbParsed.toString() } } });

let apiProc: ChildProcess | null = null;
let webProc: ChildProcess | null = null;
let leadId = '';
let joinerId = '';
let workspaceId = '';
let projectId = '';

async function waitForHttp(url: string, timeoutMs = 45_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killTree(child: ChildProcess | null) {
  if (!child || child.killed || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {}
}

test.describe('Phase 4b — Day 7 Readiness & Team View (Playwright)', () => {
  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const runId = `e2ed7_${Date.now()}`;

    const lead = await prisma.user.create({
      data: {
        email: `${runId}_lead@private-domain.test`,
        username: `d7_l_${Date.now()}`.slice(0, 24),
        name: 'Team Lead',
      },
      select: { id: true },
    });
    leadId = lead.id;

    const joiner = await prisma.user.create({
      data: {
        email: `${runId}_j@private-domain.test`,
        username: `d7_j_${Date.now()}`.slice(0, 24),
        name: 'New Joiner',
      },
      select: { id: true },
    });
    joinerId = joiner.id;

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${runId}`,
        slug: `${runId}-ws`,
        ownerId: leadId,
        members: {
          createMany: {
            data: [
              { userId: leadId, role: 'ADMIN' },
              { userId: joinerId, role: 'MEMBER' },
            ],
          },
        },
      },
      select: { id: true },
    });
    workspaceId = ws.id;

    const project = await prisma.project.create({
      data: {
        workspaceId,
        name: `Proj ${runId}`,
        slug: `D${String(Date.now()).slice(-4)}`,
        createdBy: leadId,
        members: {
          createMany: {
            data: [
              { userId: leadId, role: 'ADMIN', onboardingEnabled: false },
              {
                userId: joinerId,
                role: 'MEMBER',
                leadId,
                onboardingEnabled: true,
                joinedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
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

    const ownIssue = await prisma.issue.create({
      data: {
        projectId,
        creatorId: leadId,
        statusId: project.issueStatuses[0].id,
        title: 'First ownership task',
        priority: 'MEDIUM',
        sequenceId: 1,
      },
      select: { id: true, sequenceId: true },
    });

    await prisma.onboardingReadinessReport.create({
      data: {
        projectId,
        userId: joinerId,
        resolvedLeadId: leadId,
        memberJoinedAt: (await prisma.projectMember.findUniqueOrThrow({
          where: { projectId_userId: { projectId, userId: joinerId } },
        })).joinedAt,
        windowStart: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        windowEnd: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        status: 'READY',
        version: 1,
        activityLevel: 'GROWING_ACTIVITY',
        coverageScore: 45,
        usedFallback: true,
        generatedAt: new Date(),
        joinerContent: {
          schemaVersion: 1,
          activityLevel: 'GROWING_ACTIVITY',
          rule: 'Recorded 1 write action in the window.',
          coverageScore: 45,
          tierCounts: { viewed: 2, practiced: 1, demonstrated: 0 },
          headline: 'First-week summary: 2 opened, 1 worked on, 0 contributed',
          exploredSummary: 'Weighted coverage is 45% across tracked project areas.',
          nextSteps: ['Open the Billing module next.'],
          exploredHighlights: {
            modules: [],
            adrs: [],
            rfcs: [],
            issues: [
              {
                entityId: 'iss_secret',
                entityType: 'ISSUE',
                title: 'JOINER_PRIVATE_OPENED_ITEM',
                href: `/projects/${projectId}/issues/1`,
                viewDate: '2026-12-25',
              },
            ],
          },
          gaps: { modules: [], adrs: [], rfcs: [] },
          suggestedOwnershipIssue: {
            issueId: ownIssue.id,
            sequenceId: ownIssue.sequenceId,
            title: 'First ownership task',
            priority: 'MEDIUM',
            estimate: 2,
            moduleName: null,
            href: `/projects/${projectId}/issues/1`,
            reason: 'MEDIUM priority · Unassigned and unblocked',
            whyFit: 'Open, unassigned, and unblocked project issue.',
            successCriteria: 'Confirm scope and open a linked PR.',
          },
        },
        leadContent: {
          schemaVersion: 1,
          activityLevel: 'GROWING_ACTIVITY',
          rule: 'Recorded 1 write action in the window.',
          coverageScore: 45,
          tierCounts: { viewed: 2, practiced: 1, demonstrated: 0 },
          executiveSummary: 'First-week activity spans 45% of tracked project areas.',
          strengths: ['Recorded 1 write action on issues or RFCs.'],
          blindSpots: ['No major unvisited areas detected.'],
          checkInPrompts: ['Which area needs a walkthrough?'],
          gaps: { modules: [], adrs: [], rfcs: [] },
          suggestedOwnershipIssue: {
            issueId: ownIssue.id,
            sequenceId: ownIssue.sequenceId,
            title: 'First ownership task',
            priority: 'MEDIUM',
            estimate: 2,
            moduleName: null,
            href: `/projects/${projectId}/issues/1`,
            reason: 'MEDIUM priority · Unassigned and unblocked',
            whyFit: 'Open, unassigned, and unblocked project issue.',
            successCriteria: 'Confirm scope and open a linked PR.',
          },
          disclaimer:
            'Onboarding signals summarize project activity and approximate engagement; they are not a performance evaluation.',
        },
      },
    });

    const apiDir = path.join(repoRoot, 'apps/api');
    const webDir = path.join(repoRoot, 'apps/web');

    apiProc = spawn(
      process.execPath,
      [path.join(apiDir, 'node_modules/tsx/dist/cli.mjs'), 'src/index.ts'],
      {
        cwd: apiDir,
        env: {
          ...process.env,
          DATABASE_URL: dbParsed.toString(),
          DIRECT_URL: directParsed.toString(),
          PORT: String(API_PORT),
          DISABLE_REDIS: 'true',
          DISABLE_WORKER: 'true',
          DISABLE_ONBOARDING_POLLER: 'true',
          NEXTAUTH_SECRET: SHARED_SECRET,
          CLIENT_URL: WEB_URL,
        },
        stdio: ['ignore', 'ignore', 'pipe'],
      }
    );
    apiProc.stderr?.on('data', (chunk) => {
      const s = String(chunk).trim();
      if (s) console.error('[API_STDERR]', s.slice(0, 400));
    });

    webProc = spawn(
      process.execPath,
      [
        path.join(webDir, 'node_modules/next/dist/bin/next'),
        'start',
        '-p',
        String(WEB_PORT),
        '-H',
        '127.0.0.1',
      ],
      {
        cwd: webDir,
        env: {
          ...process.env,
          API_URL,
          NEXTAUTH_URL: WEB_URL,
          NEXTAUTH_SECRET: SHARED_SECRET,
        },
        stdio: 'ignore',
      }
    );

    await Promise.all([
      waitForHttp(`${API_URL}/api/health`),
      waitForHttp(`${WEB_URL}/auth`),
    ]);
  });

  test.afterAll(async () => {
    killTree(apiProc);
    killTree(webProc);
    if (projectId) await prisma.project.deleteMany({ where: { id: projectId } });
    if (workspaceId) await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    const ids = [leadId, joinerId].filter(Boolean);
    if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  test('joiner sees opened list; lead sees disclaimer and NO opened list; 375px zero overflow', async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    const joinerToken = await encode({
      secret: SHARED_SECRET,
      token: { sub: joinerId, id: joinerId, email: 'j@private.test', name: 'New Joiner' },
    });
    const leadToken = await encode({
      secret: SHARED_SECRET,
      token: { sub: leadId, id: leadId, email: 'l@private.test', name: 'Team Lead' },
    });

    // Joiner view at 375px
    const jCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await jCtx.addCookies([
      { name: 'next-auth.session-token', value: joinerToken, url: WEB_URL, httpOnly: true, sameSite: 'Lax' },
    ]);
    const jPage = await jCtx.newPage();
    await jPage.goto(`${WEB_URL}/projects/${projectId}/onboarding?tab=readiness`, {
      waitUntil: 'networkidle',
    });

    await expect(jPage.getByText('Opened (approximate)')).toBeVisible();
    await expect(jPage.getByText('Worked on (recorded)')).toBeVisible();
    await expect(jPage.getByText('Contributed (recorded)')).toBeVisible();
    await expect(jPage.getByText('What was recorded')).toBeVisible();
    await expect(jPage.getByText('JOINER_PRIVATE_OPENED_ITEM')).toBeVisible();
    await expect(jPage.getByRole('button', { name: /Take Ownership/i })).toBeVisible();

    const jOverflow = await jPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    console.log('[PLAYWRIGHT_DAY7_JOINER_375]', JSON.stringify(jOverflow));
    expect(jOverflow.scrollWidth).toBeLessThanOrEqual(jOverflow.innerWidth);
    await jCtx.close();

    // Lead Team -> Summary view at 375px
    const lCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await lCtx.addCookies([
      { name: 'next-auth.session-token', value: leadToken, url: WEB_URL, httpOnly: true, sameSite: 'Lax' },
    ]);
    const lPage = await lCtx.newPage();
    await lPage.goto(`${WEB_URL}/projects/${projectId}/onboarding?tab=team`, {
      waitUntil: 'networkidle',
    });
    await expect(lPage.getByText('New Joiner')).toBeVisible();
    await lPage.getByRole('link', { name: 'View' }).click();
    await lPage.waitForURL(/tab=readiness/);

    await expect(
      lPage.getByText(/not a performance evaluation/i)
    ).toBeVisible();
    await expect(lPage.getByText('What was recorded')).toHaveCount(0);
    await expect(lPage.getByText('JOINER_PRIVATE_OPENED_ITEM')).toHaveCount(0);

    const lOverflow = await lPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    console.log('[PLAYWRIGHT_DAY7_LEAD_375]', JSON.stringify(lOverflow));
    expect(lOverflow.scrollWidth).toBeLessThanOrEqual(lOverflow.innerWidth);
    await lCtx.close();
  });
});
