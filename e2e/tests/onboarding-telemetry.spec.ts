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
directParsed.searchParams.set('connect_timeout', '30');

const SHARED_SECRET = webEnv.NEXTAUTH_SECRET || apiEnv.NEXTAUTH_SECRET || 'e2e-telemetry-secret';
const API_PORT = 4093;
const WEB_PORT = 3093;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

const prisma = new PrismaClient({ datasources: { db: { url: dbParsed.toString() } } });

let apiProc: ChildProcess | null = null;
let webProc: ChildProcess | null = null;
let activeUserId = '';
let oldUserId = '';
let workspaceId = '';
let projectId = '';
let issue1Seq = 1;
let issue1Id = '';
let issue2Seq = 2;
let issue2Id = '';
let shareToken = '';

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

test.describe('Phase 4a — Exploration Beacon & Privacy Notice (Playwright)', () => {
  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const runId = `e2etel_${Date.now()}`;

    const active = await prisma.user.create({
      data: {
        email: `${runId}_act@private-domain.test`,
        username: `et_a_${Date.now()}`.slice(0, 24),
        name: 'Active Joiner',
      },
      select: { id: true },
    });
    activeUserId = active.id;

    const old = await prisma.user.create({
      data: {
        email: `${runId}_old@private-domain.test`,
        username: `et_o_${Date.now()}`.slice(0, 24),
        name: 'Expired Joiner',
      },
      select: { id: true },
    });
    oldUserId = old.id;

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${runId}`,
        slug: `${runId}-ws`,
        ownerId: activeUserId,
        members: {
          createMany: {
            data: [
              { userId: activeUserId, role: 'ADMIN' },
              { userId: oldUserId, role: 'MEMBER' },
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
        slug: `B${String(Date.now()).slice(-4)}`,
        createdBy: activeUserId,
        members: {
          createMany: {
            data: [
              { userId: activeUserId, role: 'ADMIN', onboardingEnabled: true },
              {
                userId: oldUserId,
                role: 'MEMBER',
                onboardingEnabled: true,
                joinedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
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

    shareToken = `share_${runId}`;
    await prisma.projectShare.create({
      data: { projectId, createdBy: activeUserId, token: shareToken },
    });

    const i1 = await prisma.issue.create({
      data: {
        projectId,
        creatorId: activeUserId,
        statusId: project.issueStatuses[0].id,
        title: 'Visible tab issue',
        sequenceId: 1,
      },
      select: { id: true, sequenceId: true },
    });
    issue1Id = i1.id;
    issue1Seq = i1.sequenceId;

    const i2 = await prisma.issue.create({
      data: {
        projectId,
        creatorId: activeUserId,
        statusId: project.issueStatuses[0].id,
        title: 'Hidden tab issue',
        sequenceId: 2,
      },
      select: { id: true, sequenceId: true },
    });
    issue2Id = i2.id;
    issue2Seq = i2.sequenceId;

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
          NEXTAUTH_SECRET: SHARED_SECRET,
          CLIENT_URL: WEB_URL,
        },
        stdio: 'ignore',
      }
    );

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
    const ids = [activeUserId, oldUserId].filter(Boolean);
    if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  test('fires once after 3s visible, skips hidden tab and share viewer, shows notice only in window', async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    const activeToken = await encode({
      secret: SHARED_SECRET,
      token: { sub: activeUserId, id: activeUserId, email: 'act@private.test', name: 'Active Joiner' },
    });
    const oldToken = await encode({
      secret: SHARED_SECRET,
      token: { sub: oldUserId, id: oldUserId, email: 'old@private.test', name: 'Expired Joiner' },
    });

    // 1. Visible tab >= 3s records exactly 1 row
    const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx1.addCookies([
      { name: 'next-auth.session-token', value: activeToken, url: WEB_URL, httpOnly: true, sameSite: 'Lax' },
    ]);
    const page1 = await ctx1.newPage();
    await page1.goto(`${WEB_URL}/projects/${projectId}/issues/${issue1Seq}`, { waitUntil: 'networkidle' });
    await page1.waitForTimeout(4500);
    await expect
      .poll(async () =>
        prisma.onboardingExplorationEvent.count({
          where: { projectId, userId: activeUserId, entityId: issue1Id },
        })
      )
      .toBe(1);

    // Notice MUST be visible on Onboarding page for in-window member
    await page1.goto(`${WEB_URL}/projects/${projectId}/onboarding`, { waitUntil: 'networkidle' });
    await expect(
      page1.getByText(/For your first 7 days, Pillar records which issues, ADRs, RFCs and modules you open/i)
    ).toBeVisible();
    await ctx1.close();

    // 2. Hidden tab records NO row
    const ctxHidden = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctxHidden.addInitScript(() => {
      Object.defineProperty(document, 'visibilityState', {
        get: () => 'hidden',
        configurable: true,
      });
    });
    await ctxHidden.addCookies([
      { name: 'next-auth.session-token', value: activeToken, url: WEB_URL, httpOnly: true, sameSite: 'Lax' },
    ]);
    const pageHidden = await ctxHidden.newPage();
    await pageHidden.goto(`${WEB_URL}/projects/${projectId}/issues/${issue2Seq}`, { waitUntil: 'networkidle' });
    await pageHidden.waitForTimeout(4000);
    expect(
      await prisma.onboardingExplorationEvent.count({
        where: { projectId, userId: activeUserId, entityId: issue2Id },
      })
    ).toBe(0);
    await ctxHidden.close();

    // 3. Share-link viewer records NO row
    const ctxViewer = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageViewer = await ctxViewer.newPage();
    await pageViewer.goto(
      `${WEB_URL}/projects/${projectId}/issues/${issue2Seq}?viewerToken=${encodeURIComponent(shareToken)}`,
      { waitUntil: 'networkidle' }
    );
    await pageViewer.waitForTimeout(4000);
    expect(
      await prisma.onboardingExplorationEvent.count({
        where: { projectId, entityId: issue2Id },
      })
    ).toBe(0);
    await ctxViewer.close();

    // 4. Out-of-window member does NOT see notice
    const ctxOld = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctxOld.addCookies([
      { name: 'next-auth.session-token', value: oldToken, url: WEB_URL, httpOnly: true, sameSite: 'Lax' },
    ]);
    const pageOld = await ctxOld.newPage();
    await pageOld.goto(`${WEB_URL}/projects/${projectId}/onboarding`, { waitUntil: 'networkidle' });
    await expect(
      pageOld.getByText(/For your first 7 days, Pillar records which issues, ADRs, RFCs and modules you open/i)
    ).toHaveCount(0);
    await ctxOld.close();
  });
});
