import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const apiRequire = createRequire(path.resolve(__dirname, '../../apps/api/package.json'));
const webRequire = createRequire(path.resolve(__dirname, '../../apps/web/package.json'));

const dotenv = apiRequire('dotenv');
const { PrismaClient } = apiRequire('@prisma/client');
const { encode } = webRequire('next-auth/jwt');

const repoRoot = path.resolve(__dirname, '../..');
const apiDir = path.join(repoRoot, 'apps/api');
const webDir = path.join(repoRoot, 'apps/web');
const apiEnv = dotenv.parse(fs.readFileSync(path.join(apiDir, '.env')));
const webEnv = dotenv.parse(fs.readFileSync(path.join(webDir, '.env.local')));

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

const SHARED_SECRET = webEnv.NEXTAUTH_SECRET || apiEnv.NEXTAUTH_SECRET || 'e2e-lifecycle-secret';
// Port 4000 / 3000 so NotificationCenter's baked default NEXT_PUBLIC_API_URL hits the live API directly.
const API_PORT = 4000;
const WEB_PORT = 3000;
const API_URL = `http://localhost:${API_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;

const prisma = new PrismaClient({ datasources: { db: { url: dbParsed.toString() } } });

let apiProc: ChildProcess | null = null;
let webProc: ChildProcess | null = null;

const runId = `e2eob_${Date.now()}`;
let adminId = '';
let joinerId = '';
let thirdMemberId = '';
let workspaceId = '';
let projectId = '';
let moduleId = '';
let adrId = '';
let starterIssueId = '';
let starterIssueSeq = 1;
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

function runProjectTick(action: 'day0' | 'day7', targetProjectId: string) {
  const tsxCli = path.join(apiDir, 'node_modules/tsx/dist/cli.mjs');
  const helperPath = path.join(repoRoot, 'e2e/helpers/run-onboarding-tick.ts');
  const out = execFileSync(process.execPath, [tsxCli, helperPath, action, targetProjectId], {
    cwd: apiDir,
    env: {
      ...process.env,
      DATABASE_URL: dbParsed.toString(),
      DIRECT_URL: directParsed.toString(),
      DISABLE_REDIS: 'true',
      DISABLE_WORKER: 'true',
      DISABLE_ONBOARDING_POLLER: 'true',
    },
    encoding: 'utf8',
    timeout: 90_000,
  });
  console.log(`[ONBOARDING_E2E_TICK_${action.toUpperCase()}]`, out.trim());
  return JSON.parse(out.trim().split(/\r?\n/).pop() || '{}');
}

async function mintCookie(user: { id: string; email: string; name: string }) {
  const token = await encode({
    secret: SHARED_SECRET,
    token: { sub: user.id, id: user.id, email: user.email, name: user.name },
  });
  return {
    name: 'next-auth.session-token',
    value: token,
    url: WEB_URL,
    httpOnly: true,
    sameSite: 'Lax' as const,
  };
}

test.describe('Phase 5 — Full Onboarding Accelerator lifecycle (Playwright)', () => {
  test.beforeAll(async () => {
    test.setTimeout(120_000);

    const mkUser = async (suffix: string, name: string) => {
      const email = `${runId}_${suffix}@private-domain.test`;
      const u = await prisma.user.create({
        data: {
          email,
          username: `ob_${String(Date.now()).slice(-6)}_${suffix}`.slice(0, 24),
          name,
        },
        select: { id: true, email: true, name: true },
      });
      return u;
    };

    const admin = await mkUser('adm', 'Lifecycle Admin');
    const joiner = await mkUser('jnr', 'Lifecycle Joiner');
    const third = await mkUser('thr', 'Lifecycle Third');
    adminId = admin.id;
    joinerId = joiner.id;
    thirdMemberId = third.id;

    const ws = await prisma.workspace.create({
      data: {
        name: `WS ${runId}`,
        slug: `${runId}-ws`,
        ownerId: adminId,
        members: {
          createMany: {
            data: [
              { userId: adminId, role: 'ADMIN' },
              { userId: joinerId, role: 'MEMBER' },
              { userId: thirdMemberId, role: 'MEMBER' },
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
        slug: `L${String(Date.now()).slice(-4)}`,
        createdBy: adminId,
        description: 'Full lifecycle onboarding test project.',
        techStack: ['TypeScript', 'Next.js'],
        // Deterministic mode keeps E2E fast, quota-free, and reproducible.
        aiAssistEnabled: false,
        members: {
          createMany: {
            data: [
              { userId: adminId, role: 'ADMIN', onboardingEnabled: false },
              { userId: thirdMemberId, role: 'MEMBER', onboardingEnabled: false },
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
      data: { projectId, name: 'Payments', ownerId: adminId },
      select: { id: true },
    });
    moduleId = mod.id;

    const adr = await prisma.adr.create({
      data: {
        projectId,
        authorId: adminId,
        title: 'LIFECYCLE_PRIVATE_ADR_TITLE',
        context: 'We need idempotent payment processing.',
        decision: 'Always require an idempotency key header.',
        consequences: 'Gotcha: careful with retry backoff when keys expire.',
        status: 'ACCEPTED',
        modules: { create: { moduleId } },
      },
      select: { id: true },
    });
    adrId = adr.id;

    const issue = await prisma.issue.create({
      data: {
        projectId,
        creatorId: adminId,
        statusId: project.issueStatuses[0].id,
        moduleId,
        title: 'Starter Onboarding Task',
        priority: 'LOW',
        estimate: 1,
        sequenceId: starterIssueSeq,
      },
      select: { id: true, sequenceId: true },
    });
    starterIssueId = issue.id;
    starterIssueSeq = issue.sequenceId;

    await prisma.adrIssue.create({
      data: { adrId, issueId: starterIssueId },
    });

    await prisma.comment.create({
      data: {
        issueId: starterIssueId,
        authorId: adminId,
        body: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Gotcha: careful not to skip signature checks on local webhooks.',
                },
              ],
            },
          ],
        },
      },
    });

    shareToken = `share_${runId}`;
    await prisma.projectShare.create({
      data: { projectId, createdBy: adminId, token: shareToken },
    });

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
          // Disable background polling of unrelated branch rows; drive only this project via runProjectTick.
          DISABLE_ONBOARDING_POLLER: 'true',
          NEXTAUTH_SECRET: SHARED_SECRET,
          FRONTEND_URL: WEB_URL,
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
        'localhost',
      ],
      {
        cwd: webDir,
        env: {
          ...process.env,
          API_URL,
          NEXT_PUBLIC_API_URL: API_URL,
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
    const uids = [adminId, joinerId, thirdMemberId].filter(Boolean);
    if (uids.length) {
      await prisma.notification.deleteMany({ where: { userId: { in: uids } } });
    }
    if (projectId) {
      await prisma.project.deleteMany({ where: { id: projectId } });
    }
    if (workspaceId) {
      await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    }
    if (uids.length) {
      await prisma.user.deleteMany({ where: { id: { in: uids } } });
    }
    await prisma.$disconnect();
  });

  test('full lifecycle: add member -> Day 0 brief & bell -> claim -> context sidebar -> ADR beacon -> Day 7 split -> remove/rejoin -> share-link denial', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    const adminCookie = await mintCookie({
      id: adminId,
      email: `${runId}_adm@private-domain.test`,
      name: 'Lifecycle Admin',
    });
    const joinerCookie = await mintCookie({
      id: joinerId,
      email: `${runId}_jnr@private-domain.test`,
      name: 'Lifecycle Joiner',
    });
    const thirdCookie = await mintCookie({
      id: thirdMemberId,
      email: `${runId}_thr@private-domain.test`,
      name: 'Lifecycle Third',
    });
    const thirdJwt = thirdCookie.value;

    // 1. Admin adds joiner in Settings > Members
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await adminCtx.addCookies([adminCookie]);
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${WEB_URL}/projects/${projectId}/settings?tab=members`, {
      waitUntil: 'networkidle',
    });

    await adminPage.locator('form select').nth(0).selectOption(joinerId);
    await adminPage.locator('form select').nth(2).selectOption(moduleId);
    await adminPage.locator('form select').nth(3).selectOption(adminId);
    await adminPage.getByRole('button', { name: 'Add Member' }).click();
    await expect(adminPage.getByText('Lifecycle Joiner added to the project.')).toBeVisible({ timeout: 30_000 });

    // 2. Process Day 0 job (project-scoped) -> Day 0 Brief appears and bell shows notification
    const day0Tick = runProjectTick('day0', projectId);
    expect(day0Tick.claimed).toBe(true);
    expect(day0Tick.fin?.finalized).toBe(true);

    const joinerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await joinerCtx.addCookies([joinerCookie]);
    // apps/web/.next bakes NEXT_PUBLIC_API_URL from .env.local (Render URL);
    // forward browser /api/notifications calls to the local E2E API with zero mocking.
    await joinerCtx.route('**/*notifications*', async (route) => {
      const req = route.request();
      const targetUrl = req.url().replace(/^https?:\/\/[^/]+\/+/, `${API_URL}/`);
      const resp = await route.fetch({ url: targetUrl });
      const text = await resp.text().catch(() => '');
      console.log('[E2E_NOTIF_PROXY]', req.url(), '->', targetUrl, resp.status(), text.slice(0, 200));
      await route.fulfill({ response: resp, body: text });
    });
    const joinerPage = await joinerCtx.newPage();
    await joinerPage.goto(`${WEB_URL}/projects/${projectId}/onboarding`, {
      waitUntil: 'networkidle',
    });

    await expect(joinerPage.getByText('Day 0 Brief', { exact: false }).first()).toBeVisible();
    await expect(joinerPage.getByText('Starter Onboarding Task')).toBeVisible();
    await expect(
      joinerPage.getByText(/areas with no recorded activity\. They never see a list of what you opened\./i)
    ).toBeVisible();

    // Check notification bell shows Day 0 notification, then close dropdown
    await joinerPage.getByRole('button', { name: 'Notifications' }).click();
    await expect(joinerPage.getByText(/Day 0 Brief ready for/i)).toBeVisible({ timeout: 20_000 });
    await joinerPage.getByRole('button', { name: 'Notifications' }).click();

    // 3. Member clicks "Assign to Me" on the starter issue
    await joinerPage.getByRole('button', { name: 'Assign to Me' }).click();
    await expect(joinerPage.getByRole('button', { name: 'Assigned to You' })).toBeVisible({ timeout: 30_000 });
    const updatedIssue = await prisma.issue.findUniqueOrThrow({ where: { id: starterIssueId } });
    expect(updatedIssue.assigneeId).toBe(joinerId);

    // 4. Context sidebar renders on the issue at 1280px and 375px with zero horizontal overflow
    await joinerPage.goto(`${WEB_URL}/projects/${projectId}/issues/${starterIssueSeq}`, {
      waitUntil: 'networkidle',
    });
    const sidebar = joinerPage.locator('aside[aria-label="Issue context"]');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText('Why this issue exists')).toBeVisible();
    await expect(sidebar.getByText('LIFECYCLE_PRIVATE_ADR_TITLE', { exact: true })).toBeVisible();
    const overflow1280 = await joinerPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    console.log('[PLAYWRIGHT_OB_ISSUE_1280]', JSON.stringify(overflow1280));
    expect(overflow1280.scrollWidth).toBeLessThanOrEqual(overflow1280.innerWidth);

    await joinerPage.setViewportSize({ width: 375, height: 812 });
    await joinerPage.waitForTimeout(200);
    const overflow375 = await joinerPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    console.log('[PLAYWRIGHT_OB_ISSUE_375]', JSON.stringify(overflow375));
    expect(overflow375.scrollWidth).toBeLessThanOrEqual(overflow375.innerWidth);
    await joinerPage.setViewportSize({ width: 1280, height: 800 });

    // 5. Member opens ADR for >3s -> ExplorationBeacon fires server action -> 1 exploration row exists
    await joinerPage.goto(`${WEB_URL}/projects/${projectId}/adrs/${adrId}`, {
      waitUntil: 'networkidle',
    });
    await expect
      .poll(
        () =>
          prisma.onboardingExplorationEvent.count({
            where: { projectId, userId: joinerId, entityType: 'ADR', entityId: adrId },
          }),
        { timeout: 20_000, intervals: [1000] }
      )
      .toBe(1);

    // 6. Backdate joinedAt (and OnboardingBrief.memberJoinedAt + exploration viewDate) by 8 days via SQL, run scheduler + process job
    const backdated = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const inWindowDate = new Date(backdated.getTime() + 24 * 60 * 60 * 1000);
    await prisma.projectMember.update({
      where: { projectId_userId: { projectId, userId: joinerId } },
      data: { joinedAt: backdated },
    });
    await prisma.onboardingBrief.update({
      where: { projectId_userId: { projectId, userId: joinerId } },
      data: { memberJoinedAt: backdated },
    });
    await prisma.onboardingExplorationEvent.updateMany({
      where: { projectId, userId: joinerId },
      data: { viewDate: inWindowDate, firstAt: inWindowDate, lastAt: inWindowDate },
    });

    const day7Tick = runProjectTick('day7', projectId);
    expect(day7Tick.scheduled?.enqueued).toBe(1);
    expect(day7Tick.claimed).toBe(true);
    expect(day7Tick.fin?.finalized).toBe(true);

    // 7. Joiner sees opened list; lead sees NO opened list + disclaimer + "Areas with no recorded activity"; third member gets 403
    await joinerPage.goto(`${WEB_URL}/projects/${projectId}/onboarding?tab=readiness`, {
      waitUntil: 'networkidle',
    });
    await expect(joinerPage.getByText('What was recorded')).toBeVisible();
    await expect(joinerPage.getByText('LIFECYCLE_PRIVATE_ADR_TITLE')).toBeVisible();
    await joinerCtx.close();

    await adminPage.goto(`${WEB_URL}/projects/${projectId}/onboarding?tab=team`, {
      waitUntil: 'networkidle',
    });
    await expect(adminPage.getByText('Lifecycle Joiner')).toBeVisible();
    await adminPage.getByRole('link', { name: 'View' }).click();
    await adminPage.waitForURL(/tab=readiness/);
    await expect(adminPage.getByText(/not a performance evaluation/i)).toBeVisible();
    await expect(adminPage.getByText('Areas with no recorded activity')).toBeVisible();
    await expect(adminPage.getByText('What was recorded')).toHaveCount(0);
    await expect(adminPage.getByText('LIFECYCLE_PRIVATE_ADR_TITLE')).toHaveCount(0);

    const thirdReadinessRes = await fetch(
      `${API_URL}/api/projects/${projectId}/onboarding/readiness?userId=${joinerId}`,
      { headers: { Authorization: `Bearer ${thirdJwt}` } }
    );
    expect(thirdReadinessRes.status).toBe(403);

    // 8. Admin removes member -> brief & report ARCHIVED; re-adding starts a new window with bumped version
    await adminPage.goto(`${WEB_URL}/projects/${projectId}/settings?tab=members`, {
      waitUntil: 'networkidle',
    });
    await adminPage.getByRole('button', { name: 'Remove Lifecycle Joiner' }).click();
    await expect(adminPage.getByText('Lifecycle Joiner removed from project.')).toBeVisible({ timeout: 30_000 });

    const archivedBrief = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joinerId } },
    });
    const archivedReport = await prisma.onboardingReadinessReport.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joinerId } },
    });
    expect(archivedBrief.status).toBe('ARCHIVED');
    expect(archivedReport.status).toBe('ARCHIVED');

    // Re-add same member -> new brief version 2 PENDING
    await adminPage.locator('form select').nth(0).selectOption(joinerId);
    await adminPage.getByRole('button', { name: 'Add Member' }).click();
    await expect(adminPage.getByText('Lifecycle Joiner added to the project.')).toBeVisible({ timeout: 30_000 });

    const rejoinedBrief = await prisma.onboardingBrief.findUniqueOrThrow({
      where: { projectId_userId: { projectId, userId: joinerId } },
    });
    expect(rejoinedBrief.status).toBe('PENDING');
    expect(rejoinedBrief.version).toBe(2);
    await adminCtx.close();

    // 9. Share-link viewer denied on EVERY onboarding route (API 401 + Onboarding nav hidden)
    const shareHeaders = { 'x-viewer-token': shareToken };
    const checks = [
      ['GET', `/api/projects/${projectId}/onboarding/brief?viewerToken=${shareToken}`],
      ['POST', `/api/projects/${projectId}/onboarding/brief/generate?viewerToken=${shareToken}`],
      ['POST', `/api/projects/${projectId}/onboarding/brief/dismiss?viewerToken=${shareToken}`],
      ['POST', `/api/projects/${projectId}/onboarding/issues/${starterIssueId}/claim?viewerToken=${shareToken}`],
      ['GET', `/api/projects/${projectId}/onboarding/issues/${starterIssueId}/context?viewerToken=${shareToken}`],
      ['POST', `/api/projects/${projectId}/onboarding/issues/${starterIssueId}/context/gotchas?viewerToken=${shareToken}`],
      ['POST', `/api/projects/${projectId}/onboarding/telemetry?viewerToken=${shareToken}`],
      ['GET', `/api/projects/${projectId}/onboarding/readiness?viewerToken=${shareToken}`],
      ['POST', `/api/projects/${projectId}/onboarding/readiness/generate?viewerToken=${shareToken}`],
      ['GET', `/api/projects/${projectId}/onboarding/team?viewerToken=${shareToken}`],
    ] as const;

    const results: Array<{ route: string; status: number }> = [];
    for (const [method, urlPath] of checks) {
      const res = await fetch(`${API_URL}${urlPath}`, { method, headers: shareHeaders });
      results.push({ route: `${method} ${urlPath.split('?')[0]}`, status: res.status });
      expect(res.status).toBe(401);
    }
    console.log('[PLAYWRIGHT_OB_SHARE_DENIAL]', JSON.stringify(results));

    const viewerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const viewerPage = await viewerCtx.newPage();
    await viewerPage.goto(`${WEB_URL}/projects/${projectId}/issues?viewerToken=${shareToken}`, {
      waitUntil: 'networkidle',
    });
    await expect(viewerPage.getByRole('link', { name: 'Onboarding' })).toHaveCount(0);
    await viewerCtx.close();
  });
});
