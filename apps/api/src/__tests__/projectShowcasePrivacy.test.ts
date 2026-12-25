import { describe, expect, it } from 'vitest';
import {
  CycleStatus,
  ProfileProjectVisibility,
  ProjectRole,
  ProjectShowcasePolicy,
  ProjectStatus,
} from '@prisma/client';
import { buildPublicShowcase, ShowcaseData } from '../services/projectShowcase.service.js';

function makeBaseData(overrides: Partial<ShowcaseData['project']> = {}): ShowcaseData {
  return {
    project: {
      name: 'Apollo Engine',
      showcaseSlug: 'apollo-engine',
      showcaseSummary: 'Distributed task runner and workflow dashboard.',
      status: ProjectStatus.ACTIVE,
      showcasePolicy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
      isShowcasePublic: true,
      liveDemoUrl: 'https://apollo.example.com',
      showRepositoryLink: true,
      showTeam: true,
      showMilestones: true,
      showRoadmap: true,
      techStack: ['TypeScript', 'PostgreSQL', 'Redis'],
      ...overrides,
    },
    repo: {
      fullName: 'acme/apollo-engine',
      visibility: 'public',
    },
    members: [
      {
        role: ProjectRole.ADMIN,
        user: {
          id: 'cm1234567890abcdefghijkl1',
          username: 'alice_dev',
          name: 'Alice Public',
          avatarUrl: 'https://avatars.githubusercontent.com/u/1',
          isProfilePublic: true,
        },
      },
      {
        role: ProjectRole.MEMBER,
        user: {
          id: 'cm1234567890abcdefghijkl2',
          username: 'bob_public_prof',
          name: 'Bob PrivateOnProject',
          avatarUrl: 'https://avatars.githubusercontent.com/u/2',
          isProfilePublic: true,
        },
      },
      {
        role: ProjectRole.MEMBER,
        user: {
          id: 'cm1234567890abcdefghijkl3',
          username: 'carol_anon',
          name: 'Carol Anonymized',
          avatarUrl: 'https://avatars.githubusercontent.com/u/3',
          isProfilePublic: true,
        },
      },
      {
        role: ProjectRole.VIEWER,
        user: {
          id: 'cm1234567890abcdefghijkl4',
          username: 'dave_unset',
          name: 'Dave UnsetPref',
          avatarUrl: null,
          isProfilePublic: true,
        },
      },
      {
        role: ProjectRole.MEMBER,
        user: {
          id: 'cm1234567890abcdefghijkl5',
          username: 'eve_private_prof',
          name: 'Eve PrivateProfile',
          avatarUrl: null,
          isProfilePublic: false,
        },
      },
      {
        role: ProjectRole.MEMBER,
        user: {
          id: 'cm1234567890abcdefghijkl6',
          username: 'frank_public_norole',
          name: 'Frank NoRole',
          avatarUrl: null,
          isProfilePublic: true,
        },
      },
    ],
    memberPrivacies: [
      {
        userId: 'cm1234567890abcdefghijkl1',
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: true,
      },
      {
        userId: 'cm1234567890abcdefghijkl2',
        visibility: ProfileProjectVisibility.PRIVATE,
        showRole: true,
      },
      {
        userId: 'cm1234567890abcdefghijkl3',
        visibility: ProfileProjectVisibility.ANONYMIZED,
        showRole: true,
      },
      {
        userId: 'cm1234567890abcdefghijkl5',
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: true,
      },
      {
        userId: 'cm1234567890abcdefghijkl6',
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: false,
      },
    ],
    cycles: [
      {
        name: 'Sprint 4',
        status: CycleStatus.ACTIVE,
        startsAt: new Date('2026-12-01T00:00:00.000Z'),
        endsAt: new Date('2026-12-14T00:00:00.000Z'),
        totalIssues: 10,
        completedIssues: 6,
      },
    ],
    milestones: [
      {
        title: 'Sprint 3 Shipped',
        shippedIssuesCount: 12,
        shippedAt: new Date('2026-11-30T18:00:00.000Z'),
        isHidden: false,
      },
      {
        title: 'Secret Internal Milestone',
        shippedIssuesCount: 3,
        shippedAt: new Date('2026-11-15T18:00:00.000Z'),
        isHidden: true,
      },
    ],
    followerCount: 17,
  };
}

describe('buildPublicShowcase privacy & DTO guarantees', () => {
  it('enforces dual-gated team privacy (PRIVATE, ANONYMIZED, unset, private profile, showRole)', () => {
    const dto = buildPublicShowcase(makeBaseData());
    expect(dto).not.toBeNull();

    // Only Alice (PUBLIC + showRole: true) and Frank (PUBLIC + showRole: false) should appear
    expect(dto!.team.visible).toBe(true);
    expect(dto!.team.members).toEqual([
      {
        username: 'alice_dev',
        displayName: 'Alice Public',
        avatarUrl: 'https://avatars.githubusercontent.com/u/1',
        role: ProjectRole.ADMIN,
      },
      {
        username: 'frank_public_norole',
        displayName: 'Frank NoRole',
        avatarUrl: null,
      },
    ]);

    // Bob (public profile + PRIVATE on project), Carol (ANONYMIZED), Dave (unset), Eve (private profile)
    expect(dto!.team.hiddenMemberCount).toBe(4);
    expect('role' in dto!.team.members[1]).toBe(false);

    const serialized = JSON.stringify(dto);
    expect(serialized).not.toContain('bob_public_prof');
    expect(serialized).not.toContain('Bob PrivateOnProject');
    expect(serialized).not.toContain('carol_anon');
    expect(serialized).not.toContain('Carol Anonymized');
    expect(serialized).not.toContain('dave_unset');
    expect(serialized).not.toContain('Dave UnsetPref');
    expect(serialized).not.toContain('eve_private_prof');
    expect(serialized).not.toContain('Eve PrivateProfile');
  });

  it('returns null (fail closed) when policy !== PUBLIC_ALLOWED, unpublished, or slug missing', () => {
    expect(buildPublicShowcase(makeBaseData({ showcasePolicy: ProjectShowcasePolicy.NONE }))).toBeNull();
    expect(
      buildPublicShowcase(makeBaseData({ showcasePolicy: ProjectShowcasePolicy.ANONYMIZED_ONLY }))
    ).toBeNull();
    expect(buildPublicShowcase(makeBaseData({ isShowcasePublic: false }))).toBeNull();
    expect(buildPublicShowcase(makeBaseData({ showcaseSlug: null }))).toBeNull();
  });

  it('gates repositoryUrl on showRepositoryLink and lowercase public repo visibility', () => {
    const privateRepo = makeBaseData();
    privateRepo.repo = { fullName: 'acme/secret-repo', visibility: 'private' };
    expect(buildPublicShowcase(privateRepo)!.overview.repositoryUrl).toBeNull();

    const nullRepo = makeBaseData();
    nullRepo.repo = { fullName: 'acme/unknown-repo', visibility: null };
    expect(buildPublicShowcase(nullRepo)!.overview.repositoryUrl).toBeNull();

    const flagOff = buildPublicShowcase(makeBaseData({ showRepositoryLink: false }));
    expect(flagOff!.overview.repositoryUrl).toBeNull();

    const upperPublic = makeBaseData();
    upperPublic.repo = { fullName: 'acme/apollo-engine', visibility: 'PUBLIC' };
    expect(buildPublicShowcase(upperPublic)!.overview.repositoryUrl).toBe(
      'https://github.com/acme/apollo-engine'
    );
  });

  it('defensively strips non-https liveDemoUrl values at read time', () => {
    for (const unsafeUrl of [
      'http://insecure.example.com',
      'javascript:alert(1)',
      'ftp://files.example.com',
      '   https://leading-space.example.com',
      '',
    ]) {
      const dto = buildPublicShowcase(makeBaseData({ liveDemoUrl: unsafeUrl }));
      expect(dto).not.toBeNull();
      expect(dto!.overview.liveDemoUrl).toBeNull();
    }

    const safeDto = buildPublicShowcase(
      makeBaseData({ liveDemoUrl: 'https://demo.pillar.dev/live' })
    );
    expect(safeDto!.overview.liveDemoUrl).toBe('https://demo.pillar.dev/live');
  });

  it('omits overview.summary when showcaseSummary is empty/whitespace/null', () => {
    for (const emptySummary of [null, '', '   ']) {
      const dto = buildPublicShowcase(makeBaseData({ showcaseSummary: emptySummary }));
      expect(dto).not.toBeNull();
      expect('summary' in dto!.overview).toBe(false);
    }
  });

  it('gates showTeam, showRoadmap, showMilestones and filters hidden milestones cleanly', () => {
    const dto = buildPublicShowcase(
      makeBaseData({ showTeam: false, showRoadmap: false, showMilestones: false })
    );
    expect(dto!.team).toEqual({ visible: false, members: [], hiddenMemberCount: 0 });
    expect(dto!.roadmap).toEqual({ visible: false, cycles: [] });
    expect(dto!.milestones).toEqual({ visible: false, items: [] });

    const shown = buildPublicShowcase(makeBaseData());
    expect(shown!.milestones.items).toEqual([
      {
        title: 'Sprint 3 Shipped',
        shippedIssuesCount: 12,
        shippedAt: '2026-11-30T18:00:00.000Z',
      },
    ]);
  });

  it('never leaks CUID-shaped IDs, emails, Cycle description keys, modules, or hidden milestones', () => {
    const dto = buildPublicShowcase(makeBaseData());
    const serialized = JSON.stringify(dto);

    expect(serialized).not.toMatch(/\bc[a-z0-9]{24}\b/);
    expect(serialized).not.toContain('@');
    expect(serialized).not.toContain('"description"');
    expect(serialized).not.toContain('Secret Internal Milestone');
  });
});
