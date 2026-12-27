import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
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
  'e2e-showcase-internal-secret';
const nextAuthSecret =
  process.env.NEXTAUTH_SECRET || webEnv.NEXTAUTH_SECRET || apiEnv.NEXTAUTH_SECRET;
const baseUrl = (process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000').replace(
  /\/+$/,
  '',
);
const apiBaseUrl = 'http://127.0.0.1:4000';
const dbUrl = process.env.DATABASE_URL || apiEnv.DATABASE_URL;

const prisma = new PrismaClient({
  datasources: { db: { url: dbUrl } },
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

async function mintJwt(user: { id: string; email: string; name: string | null }) {
  if (!nextAuthSecret) {
    throw new Error('NEXTAUTH_SECRET is required to run E2E showcase tests');
  }
  return encode({
    token: {
      sub: user.id,
      id: user.id,
      email: user.email,
      name: user.name,
    },
    secret: nextAuthSecret,
  });
}

async function mintSessionCookie(user: { id: string; email: string; name: string | null }) {
  const token = await mintJwt(user);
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

async function apiJson(
  user: { id: string; email: string; name: string | null },
  method: string,
  route: string,
  body?: unknown,
) {
  const token = await mintJwt(user);
  const res = await fetch(`${apiBaseUrl}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function cleanupFixtures() {
  if (createdUserIds.length > 0) {
    await prisma.notification.deleteMany({
      where: { userId: { in: [...createdUserIds] } },
    });
  }
  if (createdWorkspaceIds.length > 0 || createdUserIds.length > 0) {
    await prisma.event.deleteMany({
      where: {
        OR: [
          ...(createdWorkspaceIds.length > 0
            ? [{ workspaceId: { in: [...createdWorkspaceIds] } }]
            : []),
          ...(createdUserIds.length > 0 ? [{ actorId: { in: [...createdUserIds] } }] : []),
        ],
      },
    });
  }
  if (createdWorkspaceIds.length > 0) {
    await prisma.workspace.deleteMany({
      where: { id: { in: [...createdWorkspaceIds] } },
    });
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: [...createdUserIds] } },
    });
  }
}

const slowExpect = expect.configure({ timeout: 40000 });

test.describe.configure({ mode: 'serial' });

test.describe('Project showcase E2E flows', () => {
  const runId = Date.now().toString(36);
  const slugA = `e2e-show-a-${runId}`;
  const slugB = `e2e-show-b-${runId}`;
  const xssSummary = 'Built cleanly </script><script>alert(1)</script> end';
  const secretProjectDesc = `SECRET_INTERNAL_PROJECT_DESC_${runId}`;
  const secretCycleDesc = `SECRET_CYCLE_DESC_${runId}`;
  const secretIssueTitle = `SECRET_ISSUE_TITLE_${runId}`;
  const secretModuleName = `SECRET_MODULE_NAME_${runId}`;

  let adminUser: { id: string; email: string; name: string | null; username: string | null };
  let privMember1: { id: string; email: string; name: string | null; username: string | null };
  let privMember2: { id: string; email: string; name: string | null; username: string | null };
  let followerUser: { id: string; email: string; name: string | null; username: string | null };
  let lateFollower: { id: string; email: string; name: string | null; username: string | null };
  let otherAdmin: { id: string; email: string; name: string | null; username: string | null };

  let wsId = '';
  let projId = '';
  let otherWsId = '';
  let otherProjId = '';
  let doneStatusId = '';
  let openStatusId = '';
  let cycle1Id = '';

  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test.beforeAll(async () => {
    test.setTimeout(120000);
    console.log('E2E_SHOWCASE_DB_HOST:', new URL(dbUrl).hostname);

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
      DISABLE_REDIS: 'true',
      DISABLE_WORKER: 'true',
      SKIP_REDIS: 'true',
    };

    const apiUp = await isReachable(`${apiBaseUrl}/api/health`).catch(async () =>
      isReachable(`${apiBaseUrl}/api/showcase/projects/___health_probe___`),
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
      waitForHttp(`${apiBaseUrl}/api/showcase/projects/___health_probe___`),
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

    adminUser = await prisma.user.create({
      data: {
        email: `p6admin-${runId}@example.com`,
        name: 'Showcase Admin',
        username: `p6admin_${runId}`,
        isProfilePublic: true,
      },
      select: { id: true, email: true, name: true, username: true },
    });
    privMember1 = await prisma.user.create({
      data: {
        email: `p6priv1-${runId}@example.com`,
        name: 'Hidden PublicProfile Member',
        username: `p6priv1_${runId}`,
        isProfilePublic: true,
      },
      select: { id: true, email: true, name: true, username: true },
    });
    privMember2 = await prisma.user.create({
      data: {
        email: `p6priv2-${runId}@example.com`,
        name: 'Hidden OptOut Member',
        username: `p6priv2_${runId}`,
        isProfilePublic: false,
      },
      select: { id: true, email: true, name: true, username: true },
    });
    followerUser = await prisma.user.create({
      data: {
        email: `p6follower-${runId}@example.com`,
        name: 'Early Follower',
        username: `p6follow_${runId}`,
      },
      select: { id: true, email: true, name: true, username: true },
    });
    lateFollower = await prisma.user.create({
      data: {
        email: `p6late-${runId}@example.com`,
        name: 'Late Follower',
        username: `p6late_${runId}`,
      },
      select: { id: true, email: true, name: true, username: true },
    });
    otherAdmin = await prisma.user.create({
      data: {
        email: `p6other-${runId}@example.com`,
        name: 'Other Admin',
        username: `p6other_${runId}`,
      },
      select: { id: true, email: true, name: true, username: true },
    });
    createdUserIds.push(
      adminUser.id,
      privMember1.id,
      privMember2.id,
      followerUser.id,
      lateFollower.id,
      otherAdmin.id,
    );

    const ws = await prisma.workspace.create({
      data: {
        name: `P6 Showcase WS ${runId}`,
        slug: `p6-ws-${runId}`,
        ownerId: adminUser.id,
        members: {
          create: [
            { userId: adminUser.id, role: 'ADMIN' },
            { userId: privMember1.id, role: 'MEMBER' },
            { userId: privMember2.id, role: 'MEMBER' },
          ],
        },
      },
    });
    wsId = ws.id;
    createdWorkspaceIds.push(wsId);

    const proj = await prisma.project.create({
      data: {
        workspaceId: wsId,
        name: `Apollo Showcase ${runId}`,
        slug: `S6${runId.slice(-4).toUpperCase()}`,
        description: secretProjectDesc,
        createdBy: adminUser.id,
        showcasePolicy: 'NONE',
        techStack: ['TypeScript', 'PostgreSQL'],
        members: {
          create: [
            { userId: adminUser.id, role: 'ADMIN' },
            { userId: privMember1.id, role: 'MEMBER' },
            { userId: privMember2.id, role: 'MEMBER' },
          ],
        },
      },
    });
    projId = proj.id;

    await prisma.userProjectPrivacy.createMany({
      data: [
        { userId: adminUser.id, projectId: projId, visibility: 'PUBLIC', showRole: true },
        // Public user profile, but kept this project PRIVATE
        { userId: privMember1.id, projectId: projId, visibility: 'PRIVATE', showRole: true },
        { userId: privMember2.id, projectId: projId, visibility: 'PUBLIC', showRole: true },
      ],
    });

    const openStatus = await prisma.issueStatus.create({
      data: {
        projectId: projId,
        name: 'In Progress',
        position: 0,
        isDone: false,
      },
    });
    const doneStatus = await prisma.issueStatus.create({
      data: {
        projectId: projId,
        name: 'Done',
        position: 1,
        isDone: true,
      },
    });
    openStatusId = openStatus.id;
    doneStatusId = doneStatus.id;

    const mod = await prisma.module.create({
      data: {
        projectId: projId,
        name: secretModuleName,
        ownerId: adminUser.id,
      },
    });

    cycle1Id = (
      await prisma.cycle.create({
        data: {
          projectId: projId,
          name: 'Sprint Ship V1',
          description: secretCycleDesc,
          status: 'ACTIVE',
          startsAt: new Date(Date.now() - 7 * 86400_000),
          endsAt: new Date(Date.now() + 7 * 86400_000),
        },
      })
    ).id;

    await prisma.issue.createMany({
      data: [
        {
          projectId: projId,
          sequenceId: 1,
          title: secretIssueTitle,
          statusId: doneStatusId,
          creatorId: adminUser.id,
          cycleId: cycle1Id,
          moduleId: mod.id,
        },
        {
          projectId: projId,
          sequenceId: 2,
          title: `Second Shipped Issue ${runId}`,
          statusId: doneStatusId,
          creatorId: adminUser.id,
          cycleId: cycle1Id,
        },
        {
          projectId: projId,
          sequenceId: 3,
          title: `Unfinished Issue ${runId}`,
          statusId: openStatusId,
          creatorId: adminUser.id,
          cycleId: cycle1Id,
        },
      ],
    });

    const otherWs = await prisma.workspace.create({
      data: {
        name: `P6 Other WS ${runId}`,
        slug: `p6-other-ws-${runId}`,
        ownerId: otherAdmin.id,
        members: { create: [{ userId: otherAdmin.id, role: 'ADMIN' }] },
      },
    });
    otherWsId = otherWs.id;
    createdWorkspaceIds.push(otherWsId);

    const otherProj = await prisma.project.create({
      data: {
        workspaceId: otherWsId,
        name: `Other Project ${runId}`,
        slug: `O6${runId.slice(-4).toUpperCase()}`,
        createdBy: otherAdmin.id,
        showcasePolicy: 'PUBLIC_ALLOWED',
        members: { create: [{ userId: otherAdmin.id, role: 'ADMIN' }] },
      },
    });
    otherProjId = otherProj.id;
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

  test('1. policy NONE blocks publish (400), PUBLIC_ALLOWED publishes via UI with SEO tags and XSS-safe JSON-LD', async ({
    browser,
  }) => {
    // Policy NONE blocks publish at API
    const blocked = await apiJson(
      adminUser,
      'PATCH',
      `/api/projects/${projId}/showcase-settings`,
      { isShowcasePublic: true, showcaseSlug: slugA },
    );
    expect(blocked.status).toBe(400);

    // Enable PUBLIC_ALLOWED via workspace admin route
    const policyRes = await apiJson(
      adminUser,
      'PUT',
      `/api/workspaces/${wsId}/projects/${projId}/showcase-policy`,
      { showcasePolicy: 'PUBLIC_ALLOWED' },
    );
    expect(policyRes.status).toBe(200);

    // Publish through real settings UI
    const adminCtx = await browser.newContext();
    await adminCtx.addCookies([await mintSessionCookie(adminUser)]);
    const adminPage = await adminCtx.newPage();

    await adminPage.goto(`${baseUrl}/projects/${projId}/settings?tab=profile`);
    await slowExpect(adminPage.locator('#claim-showcase-slug')).toBeVisible();
    await adminPage.locator('#claim-showcase-slug').fill(slugA);
    await adminPage.locator('#showcase-summary').fill(xssSummary);
    await adminPage.locator('#showcase-demo-url').fill('https://demo.example.com');

    await adminPage.getByLabel(/Show team/i).check();
    await adminPage.getByLabel(/Show roadmap/i).check();
    await adminPage.getByLabel(/Show milestones/i).check();

    await adminPage.getByRole('button', { name: 'Publish showcase' }).click();
    await adminPage.getByRole('button', { name: 'Confirm publish' }).click();
    await slowExpect(
      adminPage.getByRole('status').filter({ hasText: 'Published project showcase page.' }),
    ).toBeVisible();
    await adminCtx.close();

    // Logged-out visit checks SEO tags, JSON-LD, and zero XSS execution
    let dialogFired = false;
    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();
    anonPage.on('dialog', async (d) => {
      dialogFired = true;
      await d.dismiss();
    });

    await anonPage.goto(`${baseUrl}/projects/${slugA}`);
    await slowExpect(anonPage.getByRole('heading', { name: `Apollo Showcase ${runId}` })).toBeVisible();
    expect(dialogFired).toBe(false);

    const canonicalHref = await anonPage.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonicalHref).toMatch(new RegExp(`/projects/${slugA}$`));

    const ogImage = await anonPage.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogImage).toContain(`/projects/${slugA}/opengraph-image`);

    const robotsMeta = await anonPage.locator('meta[name="robots"]').getAttribute('content');
    expect(robotsMeta).toContain('index');

    const jsonLdRaw = await anonPage.locator('script[type="application/ld+json"]').innerHTML();
    expect(jsonLdRaw).not.toContain('</script>');
    expect(jsonLdRaw).toContain('\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e');
    const jsonLdParsed = JSON.parse(jsonLdRaw);
    expect(jsonLdParsed['@type']).toBe('CreativeWork');
    expect(jsonLdParsed.name).toBe(`Apollo Showcase ${runId}`);
    expect(jsonLdParsed.description).toBe(xssSummary);
    expect(jsonLdParsed.keywords).toEqual(['TypeScript', 'PostgreSQL']);
    await anonCtx.close();

    // Check raw SSR HTML explicitly for escaped JSON-LD
    const htmlRes = await fetch(`${baseUrl}/projects/${slugA}`);
    expect(htmlRes.status).toBe(200);
    const rawHtml = await htmlRes.text();
    expect(rawHtml).not.toContain('</script><script>alert(1)</script>');
    expect(rawHtml).toContain('\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e');
  });

  test('2. privacy gates private members, cycle descriptions, issue titles, module names, and Project.description', async ({
    browser,
  }) => {
    const res = await fetch(`${baseUrl}/projects/${slugA}`);
    expect(res.status).toBe(200);
    const rawHtml = await res.text();

    const anonCtx = await browser.newContext();
    const page = await anonCtx.newPage();
    await page.goto(`${baseUrl}/projects/${slugA}`);
    const bodyText = await page.locator('body').innerText();

    // Private member with public profile + Opt-out member must not appear in DOM or SSR HTML
    expect(bodyText).not.toContain('Hidden PublicProfile Member');
    expect(bodyText).not.toContain(privMember1.username!);
    expect(rawHtml).not.toContain('Hidden PublicProfile Member');
    expect(rawHtml).not.toContain(privMember1.username!);
    expect(rawHtml).not.toContain('Hidden OptOut Member');
    expect(rawHtml).not.toContain(privMember2.username!);

    // Hidden members summary appears
    expect(bodyText).toContain('2 private team members');

    // Public + showRole member has /@handle link and role badge
    const memberLink = page.locator(`a[href="/${adminUser.username}"]`);
    await slowExpect(memberLink).toBeVisible();
    await slowExpect(memberLink).toContainText('ADMIN');

    // Confidential internals never appear in DOM or HTML
    for (const secret of [secretCycleDesc, secretIssueTitle, secretModuleName, secretProjectDesc]) {
      expect(bodyText).not.toContain(secret);
      expect(rawHtml).not.toContain(secret);
    }

    await anonCtx.close();
  });

  test('3. follow BFF, milestone snapshot on completeCycle, actor exclusion, late-follow exclusion, and showMilestones=false gating', async ({
    browser,
  }) => {
    // Logged-in follower follows via UI + BFF route
    const followCtx = await browser.newContext();
    await followCtx.addCookies([await mintSessionCookie(followerUser)]);
    const followPage = await followCtx.newPage();
    await followPage.goto(`${baseUrl}/projects/${slugA}`);
    const followBtn = followPage.getByRole('button', { name: 'Follow project' });
    await slowExpect(followBtn).toBeVisible();
    await followBtn.click();
    await slowExpect(followPage.getByRole('button', { name: 'Following' })).toBeVisible();
    await followCtx.close();

    // Complete cycle1 -> 2 DONE issues out of 3
    const comp1 = await apiJson(
      adminUser,
      'POST',
      `/api/projects/${projId}/cycles/${cycle1Id}/complete`,
    );
    expect(comp1.status).toBe(200);

    const milestones1 = await prisma.projectMilestone.findMany({ where: { projectId: projId } });
    expect(milestones1).toHaveLength(1);
    expect(milestones1[0].shippedIssuesCount).toBe(2);

    const followerNotifs1 = await prisma.notification.findMany({
      where: { userId: followerUser.id, type: 'PROJECT_MILESTONE_SHIPPED' },
    });
    const actorNotifs1 = await prisma.notification.findMany({
      where: { userId: adminUser.id, type: 'PROJECT_MILESTONE_SHIPPED' },
    });
    expect(followerNotifs1).toHaveLength(1);
    expect(actorNotifs1).toHaveLength(0);

    // Second complete call is idempotent
    const comp1Again = await apiJson(
      adminUser,
      'POST',
      `/api/projects/${projId}/cycles/${cycle1Id}/complete`,
    );
    expect(comp1Again.status).toBe(200);
    expect(await prisma.projectMilestone.count({ where: { projectId: projId } })).toBe(1);
    expect(
      await prisma.notification.count({
        where: { userId: followerUser.id, type: 'PROJECT_MILESTONE_SHIPPED' },
      }),
    ).toBe(1);

    // Late follower following after milestone shipped receives nothing retroactively
    const lateCtx = await browser.newContext();
    await lateCtx.addCookies([await mintSessionCookie(lateFollower)]);
    const latePage = await lateCtx.newPage();
    await latePage.goto(`${baseUrl}/projects/${slugA}`);
    await latePage.getByRole('button', { name: 'Follow project' }).click();
    await slowExpect(latePage.getByRole('button', { name: 'Following' })).toBeVisible();
    await lateCtx.close();

    expect(
      await prisma.notification.count({
        where: { userId: lateFollower.id, type: 'PROJECT_MILESTONE_SHIPPED' },
      }),
    ).toBe(0);

    // Toggle showMilestones=false -> completing cycle2 creates milestone row but sends 0 notifications
    const hideMilestones = await apiJson(
      adminUser,
      'PATCH',
      `/api/projects/${projId}/showcase-settings`,
      { showMilestones: false },
    );
    expect(hideMilestones.status).toBe(200);

    const cycle2 = await prisma.cycle.create({
      data: {
        projectId: projId,
        name: 'Sprint Hidden Notify',
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 3 * 86400_000),
        endsAt: new Date(Date.now() + 4 * 86400_000),
      },
    });
    await prisma.issue.create({
      data: {
        projectId: projId,
        sequenceId: 4,
        title: `Cycle2 Shipped Issue ${runId}`,
        statusId: doneStatusId,
        creatorId: adminUser.id,
        cycleId: cycle2.id,
      },
    });

    const comp2 = await apiJson(
      adminUser,
      'POST',
      `/api/projects/${projId}/cycles/${cycle2.id}/complete`,
    );
    expect(comp2.status).toBe(200);
    expect(await prisma.projectMilestone.count({ where: { projectId: projId } })).toBe(2);
    expect(
      await prisma.notification.count({
        where: { userId: followerUser.id, type: 'PROJECT_MILESTONE_SHIPPED' },
      }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { userId: lateFollower.id, type: 'PROJECT_MILESTONE_SHIPPED' },
      }),
    ).toBe(0);

    // Turn showMilestones back ON so Flow 4 checks visible milestone after cycle deletion
    const showAgain = await apiJson(
      adminUser,
      'PATCH',
      `/api/projects/${projId}/showcase-settings`,
      { showMilestones: true },
    );
    expect(showAgain.status).toBe(200);
  });

  test('4. rename slug-a -> slug-b (308), old slug protected (409), and deleted cycle preserves milestone', async ({
    browser,
  }) => {
    const renameRes = await apiJson(
      adminUser,
      'PATCH',
      `/api/projects/${projId}/showcase-slug`,
      { slug: slugB },
    );
    expect(renameRes.status).toBe(200);

    // GET /projects/slug-a returns 308 -> /projects/slug-b
    const redirRes = await fetch(`${baseUrl}/projects/${slugA}`, { redirect: 'manual' });
    expect(redirRes.status).toBe(308);
    expect(redirRes.headers.get('location')).toMatch(new RegExp(`/projects/${slugB}$`));

    // Another project cannot steal old slug-a -> 409
    const stealRes = await apiJson(
      otherAdmin,
      'PATCH',
      `/api/projects/${otherProjId}/showcase-settings`,
      { isShowcasePublic: true, showcaseSlug: slugA },
    );
    expect(stealRes.status).toBe(409);

    // Delete completed cycle1 -> milestone remains visible with cycleId null
    const delCycle = await apiJson(
      adminUser,
      'DELETE',
      `/api/projects/${projId}/cycles/${cycle1Id}`,
    );
    expect(delCycle.status).toBe(200);

    const remaining = await prisma.projectMilestone.findMany({
      where: { projectId: projId, title: 'Sprint Ship V1' },
    });
    expect(remaining).toHaveLength(1);
    expect(remaining[0].cycleId).toBeNull();

    const anonCtx = await browser.newContext();
    const page = await anonCtx.newPage();
    await page.goto(`${baseUrl}/projects/${slugB}`);
    await slowExpect(page.getByText('Sprint Ship V1')).toBeVisible();
    await anonCtx.close();
  });

  test('5. unpublish and policy NONE purge showcase + redirect + sitemap immediately', async () => {
    const sitemapBefore = await (await fetch(`${baseUrl}/sitemap.xml`)).text();
    expect(sitemapBefore).toContain(`/projects/${slugB}`);

    // Unpublish
    const unpub = await apiJson(
      adminUser,
      'PATCH',
      `/api/projects/${projId}/showcase-settings`,
      { isShowcasePublic: false },
    );
    expect(unpub.status).toBe(200);
    expect(unpub.json?.data?.cachePurged).toBe(true);

    expect((await fetch(`${baseUrl}/projects/${slugB}`, { redirect: 'manual' })).status).toBe(404);
    expect((await fetch(`${baseUrl}/projects/${slugA}`, { redirect: 'manual' })).status).toBe(404);
    const sitemapAfterUnpub = await (await fetch(`${baseUrl}/sitemap.xml`)).text();
    expect(sitemapAfterUnpub).not.toContain(slugB);
    expect(sitemapAfterUnpub).not.toContain(slugA);

    // Republish, then tighten policy to NONE
    const repub = await apiJson(
      adminUser,
      'PATCH',
      `/api/projects/${projId}/showcase-settings`,
      { isShowcasePublic: true },
    );
    expect(repub.status).toBe(200);
    expect((await fetch(`${baseUrl}/projects/${slugB}`, { redirect: 'manual' })).status).toBe(200);

    const tighten = await apiJson(
      adminUser,
      'PUT',
      `/api/workspaces/${wsId}/projects/${projId}/showcase-policy`,
      { showcasePolicy: 'NONE' },
    );
    expect(tighten.status).toBe(200);

    expect((await fetch(`${baseUrl}/projects/${slugB}`, { redirect: 'manual' })).status).toBe(404);
    expect((await fetch(`${baseUrl}/projects/${slugA}`, { redirect: 'manual' })).status).toBe(404);
    const sitemapAfterTighten = await (await fetch(`${baseUrl}/sitemap.xml`)).text();
    expect(sitemapAfterTighten).not.toContain(slugB);
  });

  test('6. /projects/<cuid> redirects to /issues, workspace carries noindex, and CUID OG card is generic', async ({
    browser,
  }) => {
    const cuidRedir = await fetch(`${baseUrl}/projects/${projId}`, { redirect: 'manual' });
    expect([307, 308]).toContain(cuidRedir.status);
    expect(cuidRedir.headers.get('location')).toMatch(new RegExp(`/projects/${projId}/issues$`));

    // Workspace page carries noindex
    const adminCtx = await browser.newContext();
    await adminCtx.addCookies([await mintSessionCookie(adminUser)]);
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${baseUrl}/projects/${projId}/issues`);
    const wsRobots = await adminPage.locator('meta[name="robots"]').getAttribute('content');
    expect(wsRobots).toContain('noindex');
    await adminCtx.close();

    // CUID opengraph-image matches generic non-existent card byte-for-byte
    const cuidOgRes = await fetch(`${baseUrl}/projects/${projId}/opengraph-image`);
    expect(cuidOgRes.status).toBe(200);
    expect(cuidOgRes.headers.get('content-type')).toContain('image/png');
    const cuidOgBuf = Buffer.from(await cuidOgRes.arrayBuffer());

    const missingOgRes = await fetch(`${baseUrl}/projects/nonexistent-card-${runId}/opengraph-image`);
    expect(missingOgRes.status).toBe(200);
    const missingOgBuf = Buffer.from(await missingOgRes.arrayBuffer());

    const cuidHash = createHash('sha256').update(cuidOgBuf).digest('hex');
    const missingHash = createHash('sha256').update(missingOgBuf).digest('hex');
    expect(cuidHash).toBe(missingHash);
  });
});
