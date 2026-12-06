import { describe, expect, it } from 'vitest';
import {
  AdrStatus,
  ContributionType,
  ProfileProjectVisibility,
  ProjectRole,
  ProjectShowcasePolicy,
} from '@prisma/client';
import {
  buildPublicActivity,
  buildPublicProfile,
  ProfileData,
} from '../services/profile.service.js';

function makeFixture(): ProfileData {
  return {
    user: {
      username: 'pranav_dev',
      name: 'Pranav Amrutkar',
      avatarUrl: 'https://avatars.githubusercontent.com/u/198525644?v=4',
    },
    memberships: [
      {
        role: ProjectRole.ADMIN,
        project: {
          id: 'cmrjbrmp4000b4qfis206ic4g',
          name: 'Pillar Core Engine',
          slug: 'PIL',
          description: 'Core issue and architecture platform',
          techStack: ['TypeScript', 'PostgreSQL'],
          showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
          createdAt: new Date('2026-01-10T00:00:00.000Z'),
        },
      },
      {
        role: ProjectRole.MEMBER,
        project: {
          id: 'cmrjlp8ky0002thltmu1z2xuf',
          name: 'Secret Stealth Payments',
          slug: 'SECPAY',
          description: 'Confidential stealth repo acme-corp/stealth-payments',
          techStack: ['Rust', 'Kafka'],
          showcasePolicy: ProjectShowcasePolicy.ANONYMIZED_ONLY,
          createdAt: new Date('2026-02-15T00:00:00.000Z'),
        },
      },
      {
        role: ProjectRole.ADMIN,
        project: {
          id: 'cmv6tyov30002n55xyxbm2bh1',
          name: 'Internal Compliance Vault',
          slug: 'COMP',
          description: 'Strictly private workspace project',
          techStack: ['Go'],
          showcasePolicy: ProjectShowcasePolicy.NONE,
          createdAt: new Date('2026-03-01T00:00:00.000Z'),
        },
      },
      {
        role: ProjectRole.MEMBER,
        project: {
          id: 'cmv7qsc7z0002klftqidlas38',
          name: 'User Hidden Sandbox',
          slug: 'SANDBOX',
          description: 'Hidden by user preference',
          techStack: ['Python'],
          showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
          createdAt: new Date('2026-03-10T00:00:00.000Z'),
        },
      },
    ],
    privacySettings: [
      {
        projectId: 'cmrjbrmp4000b4qfis206ic4g',
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: true,
      },
      {
        projectId: 'cmrjlp8ky0002thltmu1z2xuf',
        // User requested PUBLIC, but workspace ANONYMIZED_ONLY caps it to ANONYMIZED
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: false,
      },
      {
        projectId: 'cmv6tyov30002n55xyxbm2bh1',
        // User requested PUBLIC, but workspace NONE forces PRIVATE
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: true,
      },
      {
        projectId: 'cmv7qsc7z0002klftqidlas38',
        visibility: ProfileProjectVisibility.PRIVATE,
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: true,
      },
    ],
    contributionCounts: [
      // PUBLIC project
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', type: ContributionType.ISSUE_CLOSED, count: 5 },
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', type: ContributionType.ADR_AUTHORED, count: 2 },
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', type: ContributionType.RFC_AUTHORED, count: 1 },
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', type: ContributionType.PR_AUTHORED, count: 3 },
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', type: ContributionType.PR_MERGED, count: 2 },
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', type: ContributionType.PR_LINKED, count: 2 },

      // ANONYMIZED project
      { projectId: 'cmrjlp8ky0002thltmu1z2xuf', type: ContributionType.ISSUE_CLOSED, count: 4 },
      { projectId: 'cmrjlp8ky0002thltmu1z2xuf', type: ContributionType.ADR_AUTHORED, count: 1 },
      { projectId: 'cmrjlp8ky0002thltmu1z2xuf', type: ContributionType.PR_MERGED, count: 3 },

      // NONE policy project (must be excluded)
      { projectId: 'cmv6tyov30002n55xyxbm2bh1', type: ContributionType.ISSUE_CLOSED, count: 99 },

      // User PRIVATE project (must be excluded)
      { projectId: 'cmv7qsc7z0002klftqidlas38', type: ContributionType.ISSUE_CLOSED, count: 77 },

      // Former project where user is no longer a ProjectMember (must be excluded)
      { projectId: 'cmv7swhbn000213zhex7mnfk0', type: ContributionType.ISSUE_CLOSED, count: 50 },
      { projectId: 'cmv7swhbn000213zhex7mnfk0', type: ContributionType.ADR_AUTHORED, count: 10 },
    ],
    ownedModules: [
      { name: 'Event Bus Core', projectId: 'cmrjbrmp4000b4qfis206ic4g' },
      { name: 'Secret Ledger Module', projectId: 'cmrjlp8ky0002thltmu1z2xuf' },
      { name: 'Vault Crypto Module', projectId: 'cmv6tyov30002n55xyxbm2bh1' },
      { name: 'Former Left Module', projectId: 'cmv7swhbn000213zhex7mnfk0' },
    ],
    adrs: [
      {
        title: 'Adopt BullMQ Fan-Out',
        status: AdrStatus.ACCEPTED,
        createdAt: new Date('2026-05-01T12:00:00.000Z'),
        projectId: 'cmrjbrmp4000b4qfis206ic4g',
      },
      {
        title: 'Secret Stealth Settlement Ledger',
        status: AdrStatus.ACCEPTED,
        createdAt: new Date('2026-05-02T12:00:00.000Z'),
        projectId: 'cmrjlp8ky0002thltmu1z2xuf',
      },
      {
        title: 'Private Vault Key Rotation',
        status: AdrStatus.PROPOSED,
        createdAt: new Date('2026-05-03T12:00:00.000Z'),
        projectId: 'cmv6tyov30002n55xyxbm2bh1',
      },
      {
        title: 'Former Project ADR',
        status: AdrStatus.ACCEPTED,
        createdAt: new Date('2026-05-04T12:00:00.000Z'),
        projectId: 'cmv7swhbn000213zhex7mnfk0',
      },
    ],
    rfcs: [],
    dailySummaries: [
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', date: new Date('2026-06-01T00:00:00.000Z'), count: 3 },
      { projectId: 'cmrjlp8ky0002thltmu1z2xuf', date: new Date('2026-06-01T00:00:00.000Z'), count: 8 }, // includeInHeatmap=false
      { projectId: 'cmv6tyov30002n55xyxbm2bh1', date: new Date('2026-06-01T00:00:00.000Z'), count: 20 }, // NONE policy
      { projectId: 'cmv7qsc7z0002klftqidlas38', date: new Date('2026-06-01T00:00:00.000Z'), count: 15 }, // PRIVATE
      { projectId: 'cmv7swhbn000213zhex7mnfk0', date: new Date('2026-06-01T00:00:00.000Z'), count: 40 }, // former member
    ],
  };
}

describe('buildPublicProfile & buildPublicActivity', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');

  it('(a) redacts project name, slug, description, ADR titles, module names and repo name in ANONYMIZED mode', () => {
    const dto = buildPublicProfile(makeFixture());
    const serialized = JSON.stringify(dto);

    expect(dto.projects).toHaveLength(2);
    expect(dto.projects[1]).toMatchObject({
      visibility: 'ANONYMIZED',
      label: 'Confidential project #1',
      techStack: ['Rust', 'Kafka'],
    });
    expect(dto.projects[1].slug).toBeUndefined();
    expect(dto.projects[1].description).toBeUndefined();
    expect(dto.projects[1].role).toBeUndefined();
    expect(dto.projects[1].ownedModules).toBeUndefined();

    expect(serialized).not.toContain('Secret Stealth Payments');
    expect(serialized).not.toContain('SECPAY');
    expect(serialized).not.toContain('acme-corp/stealth-payments');
    expect(serialized).not.toContain('Secret Stealth Settlement Ledger');
    expect(serialized).not.toContain('Secret Ledger Module');

    const rustSkill = dto.skills.find((s) => s.name === 'Rust');
    expect(rustSkill).toBeDefined();
    expect(rustSkill?.publicProjects).toEqual([]);
    const skillsSerialized = JSON.stringify(dto.skills);
    expect(skillsSerialized).not.toContain('Confidential project');
    expect(skillsSerialized).not.toContain('Secret Stealth Payments');
    expect(skillsSerialized).not.toContain('SECPAY');
    expect(skillsSerialized).not.toContain('Secret Stealth Settlement Ledger');
  });

  it('(b) & (e) excludes NONE-policy, PRIVATE, and former-member projects from totals, projects, adrs, and heatmap', () => {
    const fixture = makeFixture();
    const profileDto = buildPublicProfile(fixture);
    const activityDto = buildPublicActivity(fixture, undefined, now);
    const serialized = JSON.stringify({ profileDto, activityDto });

    // Totals only include PUBLIC (5+4=9 issues, 2+1=3 ADRs, 1 RFC, 3 PRs authored, 2+3=5 PRs merged, 2 linked, 1+1=2 modules)
    expect(profileDto.totals).toEqual({
      issuesClosed: 9,
      adrsAuthored: 3,
      rfcsAuthored: 1,
      prsAuthored: 3,
      prsMerged: 5,
      prsLinked: 2,
      modulesOwned: 2,
    });

    expect(serialized).not.toContain('Internal Compliance Vault');
    expect(serialized).not.toContain('Vault Crypto Module');
    expect(serialized).not.toContain('Private Vault Key Rotation');
    expect(serialized).not.toContain('User Hidden Sandbox');
    expect(serialized).not.toContain('Former Project ADR');
    expect(serialized).not.toContain('Former Left Module');

    const skillNames = profileDto.skills.map((s) => s.name);
    expect(skillNames).not.toContain('Go');
    expect(skillNames).not.toContain('Python');

    // Only PUBLIC project has includeInHeatmap=true (count=3)
    expect(activityDto.total).toBe(3);
    expect(activityDto.days).toEqual([{ date: '2026-06-01', count: 3 }]);
  });

  it('(c) excludes includeInHeatmap=false rows from heatmap', () => {
    const fixture = makeFixture();
    fixture.privacySettings[0].includeInHeatmap = false;
    const activityDto = buildPublicActivity(fixture, undefined, now);

    expect(activityDto.total).toBe(0);
    expect(activityDto.days).toEqual([]);
  });

  it('(d) gates role, metrics, ownedModules, and adrs by privacy flags', () => {
    const fixture = makeFixture();
    fixture.privacySettings[0] = {
      projectId: 'cmrjbrmp4000b4qfis206ic4g',
      visibility: ProfileProjectVisibility.PUBLIC,
      showRole: false,
      showIssues: false,
      showAdrs: false,
      showPullRequests: false,
      showModules: false,
      includeInHeatmap: true,
    };

    const dto = buildPublicProfile(fixture);
    const publicProject = dto.projects[0];

    expect(publicProject.role).toBeUndefined();
    expect(publicProject.ownedModules).toBeUndefined();
    expect(publicProject.metrics).toEqual({});
    expect(dto.adrs).toEqual([]);
    // Only ANONYMIZED project's permitted metrics remain in totals
    expect(dto.totals).toEqual({
      issuesClosed: 4,
      adrsAuthored: 1,
      rfcsAuthored: 0,
      prsAuthored: 0,
      prsMerged: 3,
      prsLinked: 0,
      modulesOwned: 1,
    });
  });

  it('(f) contains no cuid-like id (/c[a-z0-9]{24}/) anywhere in profile, skills, or activity DTOs', () => {
    const fixture = makeFixture();
    const profileDto = buildPublicProfile(fixture);
    const activityDto = buildPublicActivity(fixture, undefined, now);

    expect(profileDto.skills.length).toBeGreaterThan(0);
    expect(JSON.stringify(profileDto)).not.toMatch(/c[a-z0-9]{24}/);
    expect(JSON.stringify(profileDto.skills)).not.toMatch(/c[a-z0-9]{24}/);
    expect(JSON.stringify(activityDto)).not.toMatch(/c[a-z0-9]{24}/);
  });

  it('excludes issue closes from skills when showIssues is off and only issuesClosed exist', () => {
    const fixture = makeFixture();
    fixture.memberships = [fixture.memberships[0]];
    fixture.ownedModules = [];
    fixture.adrs = [];
    fixture.contributionCounts = [
      { projectId: 'cmrjbrmp4000b4qfis206ic4g', type: ContributionType.ISSUE_CLOSED, count: 12 },
    ];
    fixture.privacySettings = [
      {
        projectId: 'cmrjbrmp4000b4qfis206ic4g',
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: false,
        showIssues: false,
        showAdrs: false,
        showPullRequests: false,
        showModules: false,
        includeInHeatmap: false,
      },
    ];

    const dto = buildPublicProfile(fixture);
    expect(dto.skills).toEqual([]);
  });

  it('skills never include tech from PRIVATE or NONE-policy projects', () => {
    const fixture = makeFixture();
    const dto = buildPublicProfile(fixture);
    const skillNames = dto.skills.map((s) => s.name);

    // NONE-policy project has techStack ['Go'], PRIVATE project has techStack ['Python']
    expect(skillNames).not.toContain('Go');
    expect(skillNames).not.toContain('Python');
  });

  it("skills JSON never contains an anonymized project's name, slug or ADR titles", () => {
    const fixture = makeFixture();
    const dto = buildPublicProfile(fixture);
    const skillsJson = JSON.stringify(dto.skills);

    expect(dto.skills.some((s) => s.name === 'Rust')).toBe(true);
    expect(skillsJson).not.toContain('Secret Stealth Payments');
    expect(skillsJson).not.toContain('SECPAY');
    expect(skillsJson).not.toContain('Secret Stealth Settlement Ledger');
    expect(skillsJson).not.toContain('Confidential project');
  });
});

