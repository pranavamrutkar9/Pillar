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

const sharedSecret =
  process.env.INTERNAL_API_SECRET ||
  webEnv.INTERNAL_API_SECRET ||
  apiEnv.INTERNAL_API_SECRET ||
  'e2e-profiles-internal-secret';
const nextAuthSecret =
  process.env.NEXTAUTH_SECRET || webEnv.NEXTAUTH_SECRET || apiEnv.NEXTAUTH_SECRET;
const baseUrl = (process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL || apiEnv.DATABASE_URL } },
});

const createdUserIds: string[] = [];
const createdWorkspaceIds: string[] = [];

let apiProc: ChildProcess | null = null;
let webProc: ChildProcess | null = null;
let startedApi = false;
let startedWeb = false;

async function isReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url);
    return res.status < 500;
  } catch {
    return false;
  }
}

async function waitForHttp(url: string, timeoutMs = 45000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isReachable(url)) return;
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
    // ignore cleanup error
  }
}

async function mintSessionCookie(user: { id: string; email: string; name: string | null }) {
  if (!nextAuthSecret) {
    throw new Error('NEXTAUTH_SECRET is required to run E2E profile tests');
  }
  const token = await encode({
    token: {
      sub: user.id,
      id: user.id,
      email: user.email,
      name: user.name,
    },
    secret: nextAuthSecret,
  });

  const parsedUrl = new URL(baseUrl);
  return {
    name: 'next-auth.session-token',
    value: token,
    domain: parsedUrl.hostname,
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
  };
}

async function createThrowawayUser(data: {
  email: string;
  name?: string | null;
  username?: string | null;
  isProfilePublic?: boolean;
}) {
  const user = await prisma.user.create({
    data: {
      email: data.email,
      name: data.name ?? null,
      username: data.username ?? null,
      isProfilePublic: data.isProfilePublic ?? false,
    },
    select: { id: true, email: true, name: true, username: true },
  });
  createdUserIds.push(user.id);
  return user;
}

async function cleanupFixtures() {
  if (createdWorkspaceIds.length > 0) {
    await prisma.workspace.deleteMany({
      where: { id: { in: [...createdWorkspaceIds] } },
    });
  }
  if (createdUserIds.length > 0) {
    await prisma.event.deleteMany({
      where: { actorId: { in: [...createdUserIds] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [...createdUserIds] } },
    });
  }
}

const slowExpect = expect.configure({ timeout: 40000 });

test.describe.configure({ mode: 'serial' });

test.describe('Public profiles E2E flows', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test.beforeAll(async () => {
    test.setTimeout(120000);
    const serverEnv = {
      ...process.env,
      ...apiEnv,
      ...webEnv,
      PORT: '4000',
      FRONTEND_URL: baseUrl,
      NEXT_PUBLIC_API_URL: 'http://localhost:4000',
      API_URL: 'http://localhost:4000',
      NEXT_PUBLIC_SITE_URL: baseUrl,
      INTERNAL_API_SECRET: sharedSecret,
      NEXTAUTH_SECRET: nextAuthSecret,
      NEXTAUTH_URL: baseUrl,
      SKIP_REDIS: 'true',
    };

    const apiUp = await isReachable('http://127.0.0.1:4000/api/health').catch(async () =>
      isReachable('http://127.0.0.1:4000/api/profiles/invalid_check'),
    );
    if (!apiUp) {
      apiProc = spawn('node', [path.join(repoRoot, 'apps/api/dist/index.js')], {
        cwd: repoRoot,
        env: serverEnv,
        stdio: 'ignore',
      });
      startedApi = true;
    }

    const webUp = await isReachable(`${baseUrl}/auth`);
    if (!webUp) {
      webProc = spawn(
        process.execPath,
        [path.join(repoRoot, 'apps/web/node_modules/next/dist/bin/next'), 'start', '-p', '3000'],
        {
          cwd: path.join(repoRoot, 'apps/web'),
          env: serverEnv,
          stdio: 'ignore',
        },
      );
      startedWeb = true;
    }

    await Promise.all([
      waitForHttp('http://127.0.0.1:4000/api/profiles/___health_probe___'),
      waitForHttp(`${baseUrl}/auth`),
      (async () => {
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            await prisma.$queryRaw`SELECT 1`;
            return;
          } catch (err) {
            if (attempt === 3) throw err;
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
      })(),
    ]);
  });

  test.afterAll(async () => {
    try {
      await cleanupFixtures();
    } finally {
      if (startedApi) killTree(apiProc);
      if (startedWeb) killTree(webProc);
      await prisma.$disconnect();
    }
  });

  test('1. invalid-handle user sees inline errors for reserved/taken handles and claims a valid handle', async ({
    browser,
  }) => {
    const uniq = `${Date.now().toString(36)}a`;
    const takenHandle = `e2etaken_${uniq}`;
    const validHandle = `e2eclaim_${uniq}`;

    await createThrowawayUser({
      email: `taken-${uniq}@example.com`,
      name: 'Taken User',
      username: takenHandle,
    });
    const claimer = await createThrowawayUser({
      email: `claimer-${uniq}@example.com`,
      name: 'Claimer User',
      username: `Invalid.Name.${uniq}`,
    });

    const ctx = await browser.newContext();
    await ctx.addCookies([await mintSessionCookie(claimer)]);
    const page = await ctx.newPage();

    await page.goto(`${baseUrl}/settings/profile`);
    const claimInput = page.locator('#claim-handle-input');
    const claimBtn = page.getByRole('button', { name: 'Claim handle' });

    await expect(claimInput).toBeVisible();

    const handleSection = page.getByRole('region', { name: 'Public handle & visibility' });
    const handleAlert = handleSection.getByRole('alert');

    // Reserved handle ("admin")
    await claimInput.fill('admin');
    await claimBtn.click();
    await slowExpect(handleAlert).toBeVisible();
    await slowExpect(handleAlert).toContainText(/reserved|not available/i);

    // Already-taken handle
    await claimInput.fill(takenHandle);
    await claimBtn.click();
    await slowExpect(handleAlert).toContainText(/taken/i);

    // Valid handle succeeds and locks into rename state
    await claimInput.fill(validHandle);
    await claimBtn.click();
    await slowExpect(
      page.getByRole('status').filter({ hasText: `Claimed handle /${validHandle}` }),
    ).toBeVisible();
    await slowExpect(page.locator('#rename-handle-input')).toBeVisible();

    await ctx.close();
  });

  test('2. logged-out visitor sees private card and noindex before toggle, then public profile after toggle', async ({
    browser,
  }) => {
    const uniq = `${Date.now().toString(36)}b`;
    const handle = `e2etoggle_${uniq}`;

    const owner = await createThrowawayUser({
      email: `toggle-${uniq}@example.com`,
      name: 'Toggle Owner',
      username: handle,
      isProfilePublic: false,
    });

    const ws = await prisma.workspace.create({
      data: {
        name: `E2E Workspace ${uniq}`,
        slug: `e2e-ws-${uniq}`,
        ownerId: owner.id,
      },
    });
    createdWorkspaceIds.push(ws.id);

    await prisma.workspaceMember.create({
      data: { workspaceId: ws.id, userId: owner.id, role: 'ADMIN' },
    });

    const project = await prisma.project.create({
      data: {
        workspaceId: ws.id,
        name: `Visible Project ${uniq}`,
        slug: `VP${uniq.toUpperCase().slice(0, 6)}`,
        showcasePolicy: 'PUBLIC_ALLOWED',
        techStack: ['TypeScript', 'PostgreSQL'],
        createdBy: owner.id,
      },
    });

    await prisma.projectMember.create({
      data: { projectId: project.id, userId: owner.id, role: 'ADMIN' },
    });

    const day = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    await prisma.dailyContributionSummary.create({
      data: {
        userId: owner.id,
        projectId: project.id,
        date: day,
        count: 3,
        issuesClosed: 3,
      },
    });

    await prisma.userProjectPrivacy.create({
      data: {
        userId: owner.id,
        projectId: project.id,
        visibility: 'PUBLIC',
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: true,
      },
    });

    // Logged-out visitor sees private profile + noindex
    const visitorCtx = await browser.newContext();
    const visitorPage = await visitorCtx.newPage();
    await visitorPage.goto(`${baseUrl}/${handle}`);
    await expect(visitorPage.getByRole('heading', { name: 'This profile is private' })).toBeVisible();
    const robots = await visitorPage.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toMatch(/noindex/i);

    // Owner toggles public profile ON in settings UI
    const ownerCtx = await browser.newContext();
    await ownerCtx.addCookies([await mintSessionCookie(owner)]);
    const ownerPage = await ownerCtx.newPage();
    await ownerPage.goto(`${baseUrl}/settings/profile`);

    const toggle = ownerPage.getByRole('switch', { name: 'Public profile' });
    await slowExpect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await ownerPage.getByRole('button', { name: 'Confirm', exact: true }).click();
    await slowExpect(ownerPage.getByText('Your public profile is now live.')).toBeVisible();

    // Logged-out visitor now sees full public profile
    await visitorPage.goto(`${baseUrl}/${handle}`);
    await slowExpect(visitorPage.getByRole('heading', { name: 'Toggle Owner' })).toBeVisible();
    await slowExpect(visitorPage.getByText(`Visible Project ${uniq}`)).toBeVisible();
    await expect(visitorPage.getByRole('heading', { name: 'This profile is private' })).toHaveCount(0);

    await ownerCtx.close();
    await visitorCtx.close();
  });

  test('3. ANONYMIZED_ONLY with PUBLIC user preference hides project name, slug, and ADR title from DOM and HTML', async ({
    browser,
  }) => {
    const uniq = `${Date.now().toString(36)}c`;
    const handle = `e2eanon_${uniq}`;
    const secretProjectName = `ApolloClassified_${uniq}`;
    const secretProjectSlug = `SEC${uniq.toUpperCase()}`;
    const secretAdrTitle = `SecretVaultArchitecture_${uniq}`;

    const owner = await createThrowawayUser({
      email: `anon-${uniq}@example.com`,
      name: 'Anon Owner',
      username: handle,
      isProfilePublic: true,
    });

    const ws = await prisma.workspace.create({
      data: {
        name: `Anon Workspace ${uniq}`,
        slug: `e2e-anon-ws-${uniq}`,
        ownerId: owner.id,
      },
    });
    createdWorkspaceIds.push(ws.id);

    await prisma.workspaceMember.create({
      data: { workspaceId: ws.id, userId: owner.id, role: 'ADMIN' },
    });

    const project = await prisma.project.create({
      data: {
        workspaceId: ws.id,
        name: secretProjectName,
        slug: secretProjectSlug,
        showcasePolicy: 'ANONYMIZED_ONLY',
        techStack: ['Rust', 'Go'],
        createdBy: owner.id,
      },
    });

    await prisma.projectMember.create({
      data: { projectId: project.id, userId: owner.id, role: 'ADMIN' },
    });

    await prisma.adr.create({
      data: {
        projectId: project.id,
        title: secretAdrTitle,
        context: 'Internal context',
        decision: 'Internal decision',
        status: 'ACCEPTED',
        authorId: owner.id,
      },
    });

    const day = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    await prisma.dailyContributionSummary.create({
      data: {
        userId: owner.id,
        projectId: project.id,
        date: day,
        count: 4,
        issuesClosed: 3,
        adrsAuthored: 1,
      },
    });

    // Explicitly set user preference to PUBLIC to verify policy clamps effective visibility to ANONYMIZED
    await prisma.userProjectPrivacy.create({
      data: {
        userId: owner.id,
        projectId: project.id,
        visibility: 'PUBLIC',
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: true,
      },
    });

    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/${handle}`);

    await expect(page.getByText('Confidential project #1')).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    const rawHtml = await page.content();

    for (const secret of [secretProjectName, secretProjectSlug, secretAdrTitle]) {
      expect(bodyText.toLowerCase()).not.toContain(secret.toLowerCase());
      expect(rawHtml.toLowerCase()).not.toContain(secret.toLowerCase());
    }
    expect(rawHtml).toContain('Confidential project #1');

    await ctx.close();
  });

  test('4. heatmap renders cells with <title> text and year link (?year=...) works', async ({
    browser,
  }) => {
    const uniq = `${Date.now().toString(36)}d`;
    const handle = `e2eheat_${uniq}`;

    const owner = await createThrowawayUser({
      email: `heat-${uniq}@example.com`,
      name: 'Heat Owner',
      username: handle,
      isProfilePublic: true,
    });

    const ws = await prisma.workspace.create({
      data: {
        name: `Heat Workspace ${uniq}`,
        slug: `e2e-heat-ws-${uniq}`,
        ownerId: owner.id,
      },
    });
    createdWorkspaceIds.push(ws.id);

    await prisma.workspaceMember.create({
      data: { workspaceId: ws.id, userId: owner.id, role: 'ADMIN' },
    });

    const project = await prisma.project.create({
      data: {
        workspaceId: ws.id,
        name: `Heat Project ${uniq}`,
        slug: `HT${uniq.toUpperCase().slice(0, 6)}`,
        showcasePolicy: 'PUBLIC_ALLOWED',
        techStack: ['TypeScript'],
        createdBy: owner.id,
      },
    });

    await prisma.projectMember.create({
      data: { projectId: project.id, userId: owner.id, role: 'MEMBER' },
    });

    const currentDay = new Date(
      Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()),
    );
    await prisma.dailyContributionSummary.createMany({
      data: [
        {
          userId: owner.id,
          projectId: project.id,
          date: currentDay,
          count: 2,
          issuesClosed: 2,
        },
        {
          userId: owner.id,
          projectId: project.id,
          date: new Date(Date.UTC(2025, 5, 15)), // 2025-06-15
          count: 5,
          issuesClosed: 5,
        },
      ],
    });

    await prisma.userProjectPrivacy.create({
      data: {
        userId: owner.id,
        projectId: project.id,
        visibility: 'PUBLIC',
        showRole: true,
        showIssues: true,
        showAdrs: false,
        showPullRequests: false,
        showModules: false,
        includeInHeatmap: true,
      },
    });

    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/${handle}`);

    const titles = page.locator('svg rect title');
    expect(await titles.count()).toBeGreaterThan(300);
    const firstTitle = await titles.first().textContent();
    expect(firstTitle).toMatch(/contributions? on \d{4}-\d{2}-\d{2}/);

    await page.locator(`a[href="/${handle}?year=2025"]`).click();
    await expect(page).toHaveURL(new RegExp(`/${handle}\\?year=2025$`));
    await expect(page.getByText('5 contributions in 2025')).toBeVisible();
    await expect(
      page.locator('svg rect title', { hasText: '5 contributions on 2025-06-15' }),
    ).toHaveCount(1);

    await ctx.close();
  });

  test('5. handle rename returns 308 redirect for old handle and blocks another user from claiming it', async ({
    browser,
    request,
  }) => {
    const uniq = `${Date.now().toString(36)}e`;
    const oldHandle = `e2eold_${uniq}`;
    const newHandle = `e2enew_${uniq}`;

    const owner = await createThrowawayUser({
      email: `ren-${uniq}@example.com`,
      name: 'Rename Owner',
      username: oldHandle,
      isProfilePublic: true,
    });
    const otherUser = await createThrowawayUser({
      email: `other-${uniq}@example.com`,
      name: 'Other Claimer',
      username: `Invalid.Other.${uniq}`,
    });

    // Owner renames oldHandle -> newHandle via Settings UI
    const ownerCtx = await browser.newContext();
    await ownerCtx.addCookies([await mintSessionCookie(owner)]);
    const ownerPage = await ownerCtx.newPage();
    await ownerPage.goto(`${baseUrl}/settings/profile`);

    await ownerPage.locator('#rename-handle-input').fill(newHandle);
    await ownerPage.getByRole('button', { name: 'Change handle' }).click();
    await ownerPage.getByRole('button', { name: 'Confirm rename' }).click();
    await slowExpect(
      ownerPage.getByRole('status').filter({ hasText: `Renamed handle to /${newHandle}` }),
    ).toBeVisible();
    await ownerCtx.close();

    // Old handle returns 308 Permanent Redirect to new handle (no auto-follow)
    const redirectRes = await request.get(`${baseUrl}/${oldHandle}`, {
      maxRedirects: 0,
    });
    expect(redirectRes.status()).toBe(308);
    const location = redirectRes.headers()['location'];
    expect(location).toBeTruthy();
    expect(new URL(location, baseUrl).pathname).toBe(`/${newHandle}`);

    // Another user cannot claim the old handle
    const otherCtx = await browser.newContext();
    await otherCtx.addCookies([await mintSessionCookie(otherUser)]);
    const otherPage = await otherCtx.newPage();
    await otherPage.goto(`${baseUrl}/settings/profile`);

    await otherPage.locator('#claim-handle-input').fill(oldHandle);
    await otherPage.getByRole('button', { name: 'Claim handle' }).click();
    await slowExpect(
      otherPage.getByRole('region', { name: 'Public handle & visibility' }).getByRole('alert'),
    ).toContainText(/taken/i);
    await otherCtx.close();
  });

  test('6. turning profile private takes effect immediately on next visit (noindex + private card)', async ({
    browser,
  }) => {
    const uniq = `${Date.now().toString(36)}f`;
    const handle = `e2epriv_${uniq}`;

    const owner = await createThrowawayUser({
      email: `priv-${uniq}@example.com`,
      name: 'Private Toggle Owner',
      username: handle,
      isProfilePublic: true,
    });

    const visitorCtx = await browser.newContext();
    const visitorPage = await visitorCtx.newPage();

    // Visit once while public to verify live page and populate cache
    await visitorPage.goto(`${baseUrl}/${handle}`);
    await expect(visitorPage.getByRole('heading', { name: 'Private Toggle Owner' })).toBeVisible();
    await expect(visitorPage.getByRole('heading', { name: 'This profile is private' })).toHaveCount(0);

    // Owner toggles profile OFF
    const ownerCtx = await browser.newContext();
    await ownerCtx.addCookies([await mintSessionCookie(owner)]);
    const ownerPage = await ownerCtx.newPage();
    await ownerPage.goto(`${baseUrl}/settings/profile`);

    const toggle = ownerPage.getByRole('switch', { name: 'Public profile' });
    await slowExpect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await slowExpect(ownerPage.getByText('Your public profile is now private.')).toBeVisible();
    await ownerCtx.close();

    // Immediate next visit by logged-out visitor must see private card + noindex
    await visitorPage.goto(`${baseUrl}/${handle}`);
    await slowExpect(visitorPage.getByRole('heading', { name: 'This profile is private' })).toBeVisible();
    const robots = await visitorPage.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toMatch(/noindex/i);

    await visitorCtx.close();
  });
});
