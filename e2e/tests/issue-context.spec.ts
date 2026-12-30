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

const rawDbUrl = apiEnv.DATABASE_URL || '';
const rawDirectUrl = apiEnv.DIRECT_URL || '';
const dbParsed = new URL(rawDbUrl);
const directParsed = new URL(rawDirectUrl);

if (
  dbParsed.hostname.includes('ep-wild-pine-ati5ind9') ||
  directParsed.hostname.includes('ep-wild-pine-ati5ind9') ||
  directParsed.hostname.includes('-pooler')
) {
  throw new Error(`ABORT: bad DB hosts db=${dbParsed.hostname} direct=${directParsed.hostname}`);
}
dbParsed.searchParams.set('connect_timeout', '30');
directParsed.searchParams.set('connect_timeout', '30');

const SHARED_SECRET =
  webEnv.NEXTAUTH_SECRET || apiEnv.NEXTAUTH_SECRET || 'e2e-issue-context-secret';
const API_PORT = 4092;
const WEB_PORT = 3092;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

const prisma = new PrismaClient({
  datasources: { db: { url: dbParsed.toString() } },
});

let apiProc: ChildProcess | null = null;
let webProc: ChildProcess | null = null;
let userId = '';
let ownerId = '';
let workspaceId = '';
let projectId = '';
let issueSequenceId = 1;

async function waitForHttp(url: string, timeoutMs = 45_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // keep polling
    }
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
  } catch {
    // ignore
  }
}

test.describe('Phase 3 — Issue Context Sidebar (Playwright)', () => {
  test.setTimeout(120_000);

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const runId = `e2eictx_${Date.now()}`;

    const owner = await prisma.user.create({
      data: {
        email: `${runId}_own@private-domain.test`,
        username: `ec_o_${Date.now()}`.slice(0, 24),
        name: 'Context Owner',
      },
      select: { id: true },
    });
    ownerId = owner.id;

    const member = await prisma.user.create({
      data: {
        email: `${runId}_mem@private-domain.test`,
        username: `ec_m_${Date.now()}`.slice(0, 24),
        name: 'Context Viewer',
      },
      select: { id: true },
    });
    userId = member.id;

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${runId}`,
        slug: `${runId}-ws`,
        ownerId,
        members: {
          createMany: {
            data: [
              { userId: ownerId, role: 'ADMIN' },
              { userId: member.id, role: 'MEMBER' },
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
        slug: `E${String(Date.now()).slice(-4)}`,
        description: 'Playwright test project',
        createdBy: ownerId,
        members: {
          createMany: {
            data: [
              { userId: ownerId, role: 'ADMIN', onboardingEnabled: false },
              { userId: member.id, role: 'MEMBER', onboardingEnabled: false },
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

    const mod = await prisma.module.create({
      data: { projectId, name: 'Billing', ownerId },
      select: { id: true },
    });

    const issue = await prisma.issue.create({
      data: {
        projectId,
        creatorId: ownerId,
        statusId: project.issueStatuses[0].id,
        moduleId: mod.id,
        title: 'Prevent double webhook processing',
        priority: 'MEDIUM',
        sequenceId: 1,
      },
      select: { id: true, sequenceId: true },
    });
    issueSequenceId = issue.sequenceId;

    await prisma.adr.create({
      data: {
        projectId,
        authorId: ownerId,
        title: 'Use idempotency keys',
        context: 'Webhook retries occur.',
        decision: 'Key by delivery id.',
        consequences: 'Careful: keep unique index on delivery id.',
        status: 'ACCEPTED',
        issues: { create: { issueId: issue.id } },
      },
    });

    await prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: ownerId,
        body: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Gotcha: retries can arrive out of order.' },
              ],
            },
          ],
        },
      },
    });

    await prisma.issueContextCache.create({
      data: {
        issueId: issue.id,
        projectId,
        evidenceHash: 'seed-stale-hash',
        content: {
          schemaVersion: 1,
          items: [
            {
              sourceId: 'adr:seed',
              sourceType: 'ADR_CONSEQUENCE',
              sourceLabel: 'ADR consequences: Use idempotency keys',
              href: `/projects/${projectId}/issues/1`,
              title: 'Safe hydrated gotcha title',
              detail: 'Safe detail text with script stripped alert(1).',
              severity: 'HIGH',
            },
          ],
        },
        generationModel: 'playwright:mock',
        usedFallback: false,
        generatedAt: new Date(),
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
    if (projectId) {
      await prisma.project.deleteMany({ where: { id: projectId } });
    }
    if (workspaceId) {
      await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    }
    const ids = [userId, ownerId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.$disconnect();
  });

  test('renders sidebar at 1280px and 375px with zero horizontal overflow and no injected scripts', async ({
    browser,
  }) => {
    const token = await encode({
      secret: SHARED_SECRET,
      token: {
        sub: userId,
        id: userId,
        email: 'e2e_viewer@private-domain.test',
        name: 'Context Viewer',
      },
    });

    // Desktop 1280px
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await desktopCtx.addCookies([
      {
        name: 'next-auth.session-token',
        value: token,
        url: WEB_URL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    const page = await desktopCtx.newPage();
    await page.goto(`${WEB_URL}/projects/${projectId}/issues/${issueSequenceId}`, {
      waitUntil: 'networkidle',
    });

    const sidebar = page.locator('aside[aria-label="Issue context"]');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText('Why this issue exists')).toBeVisible();
    await expect(sidebar.getByText('Use idempotency keys', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Linked', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Who to ask if stuck')).toBeVisible();
    await expect(sidebar.getByText('Context Owner')).toBeVisible();
    await expect(sidebar.getByText('Known gotchas')).toBeVisible();
    await expect(
      sidebar.getByText('Inline GitHub PR review comments are not included yet.')
    ).toBeVisible();
    await expect(sidebar.getByText('Safe hydrated gotcha title')).toBeVisible();

    const sidebarHtml = await sidebar.innerHTML();
    expect(sidebarHtml.toLowerCase()).not.toContain('<script');

    await desktopCtx.close();

    // Mobile 375px
    const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await mobileCtx.addCookies([
      {
        name: 'next-auth.session-token',
        value: token,
        url: WEB_URL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    const mPage = await mobileCtx.newPage();
    await mPage.goto(`${WEB_URL}/projects/${projectId}/issues/${issueSequenceId}`, {
      waitUntil: 'networkidle',
    });

    const mSidebar = mPage.locator('aside[aria-label="Issue context"]');
    await expect(mSidebar).toBeVisible();
    // Expand mobile collapsible card
    await mSidebar.getByRole('button', { name: /Issue Context/i }).click();
    await expect(mSidebar.getByText('Why this issue exists')).toBeVisible();

    const overflow = await mPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    console.log('[PLAYWRIGHT_375_OVERFLOW]', JSON.stringify(overflow));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Also check Day 0 Onboarding page at 375px (requested in small findings)
    await mPage.goto(`${WEB_URL}/projects/${projectId}/onboarding`, {
      waitUntil: 'networkidle',
    });
    const onboardOverflow = await mPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    console.log('[PLAYWRIGHT_ONBOARDING_375_OVERFLOW]', JSON.stringify(onboardOverflow));
    expect(onboardOverflow.scrollWidth).toBeLessThanOrEqual(onboardOverflow.innerWidth);

    await mobileCtx.close();
  });
});
