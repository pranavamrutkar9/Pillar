import { describe, expect, it } from 'vitest';
import { inferSkills, SkillInferenceProjectInput } from '../services/skillsInference.service.js';

function makeProject(
  overrides: Partial<SkillInferenceProjectInput> = {}
): SkillInferenceProjectInput {
  return {
    visibility: 'PUBLIC',
    label: 'Alpha Project',
    techStack: [],
    repoLanguage: null,
    permittedCounts: {},
    ownsModule: false,
    ...overrides,
  };
}

describe('inferSkills', () => {
  it('(c) yields no skill when only non-countable or hidden contributions exist', () => {
    const skills = inferSkills([
      makeProject({
        techStack: ['TypeScript', 'PostgreSQL'],
        repoLanguage: 'TypeScript',
        permittedCounts: {}, // e.g., showIssues off so issuesClosed is undefined
        ownsModule: false,
      }),
    ]);

    expect(skills).toEqual([]);
  });

  it('(d) classifies tier boundaries at 0, 1, 4, 5, 9, 10 and ownsModule override', () => {
    // 0 -> omitted
    expect(
      inferSkills([makeProject({ techStack: ['ZeroSkill'], permittedCounts: { issuesClosed: 0 } })])
    ).toEqual([]);

    // 1 -> EMERGING
    expect(
      inferSkills([makeProject({ techStack: ['OneSkill'], permittedCounts: { issuesClosed: 1 } })])[0]
        ?.tier
    ).toBe('EMERGING');

    // 4 -> EMERGING
    expect(
      inferSkills([makeProject({ techStack: ['FourSkill'], permittedCounts: { issuesClosed: 4 } })])[0]
        ?.tier
    ).toBe('EMERGING');

    // 5 -> DEMONSTRATED
    expect(
      inferSkills([makeProject({ techStack: ['FiveSkill'], permittedCounts: { issuesClosed: 5 } })])[0]
        ?.tier
    ).toBe('DEMONSTRATED');

    // 9 -> DEMONSTRATED
    expect(
      inferSkills([makeProject({ techStack: ['NineSkill'], permittedCounts: { issuesClosed: 9 } })])[0]
        ?.tier
    ).toBe('DEMONSTRATED');

    // 10 across 1 project (even with architecturalWork) -> DEMONSTRATED
    expect(
      inferSkills([
        makeProject({
          techStack: ['SingleProjectTen'],
          permittedCounts: { issuesClosed: 9, adrsAuthored: 1 },
        }),
      ])[0]?.tier
    ).toBe('DEMONSTRATED');

    // 10 across 2 projects WITHOUT architecturalWork -> DEMONSTRATED
    expect(
      inferSkills([
        makeProject({ label: 'P1', techStack: ['TwoProjNoArch'], permittedCounts: { issuesClosed: 6 } }),
        makeProject({ label: 'P2', techStack: ['TwoProjNoArch'], permittedCounts: { prsMerged: 4 } }),
      ])[0]?.tier
    ).toBe('DEMONSTRATED');

    // 10 across 2 projects WITH architecturalWork -> STRONG_EVIDENCE
    expect(
      inferSkills([
        makeProject({ label: 'P1', techStack: ['StrongByVolume'], permittedCounts: { issuesClosed: 9 } }),
        makeProject({ label: 'P2', techStack: ['StrongByVolume'], permittedCounts: { adrsAuthored: 1 } }),
      ])[0]?.tier
    ).toBe('STRONG_EVIDENCE');

    // ownsModule with 0 contributions -> omitted
    expect(
      inferSkills([
        makeProject({
          techStack: ['OwnedAtZero'],
          permittedCounts: {},
          ownsModule: true,
        }),
      ])
    ).toEqual([]);

    // ownsModule with 4 contributions -> EMERGING
    const ownedAtFour = inferSkills([
      makeProject({
        techStack: ['OwnedAtFour'],
        permittedCounts: { issuesClosed: 4 },
        ownsModule: true,
      }),
    ]);
    expect(ownedAtFour).toHaveLength(1);
    expect(ownedAtFour[0].tier).toBe('EMERGING');

    // ownsModule with 5 contributions -> STRONG_EVIDENCE
    const ownedAtFive = inferSkills([
      makeProject({
        techStack: ['OwnedAtFive'],
        permittedCounts: { issuesClosed: 5 },
        ownsModule: true,
      }),
    ]);
    expect(ownedAtFive).toHaveLength(1);
    expect(ownedAtFive[0].tier).toBe('STRONG_EVIDENCE');
    expect(ownedAtFive[0].evidence).toEqual({
      projectCount: 1,
      contributionCount: 5,
      ownsModule: true,
      architecturalWork: false,
    });
  });

  it('tracks sorted sources (DECLARED, REPOSITORY, or both)', () => {
    const skills = inferSkills([
      makeProject({
        label: 'P1',
        techStack: ['Prisma', 'TypeScript'],
        repoLanguage: 'ts',
        permittedCounts: { issuesClosed: 2 },
      }),
      makeProject({
        label: 'P2',
        techStack: [],
        repoLanguage: 'Go',
        permittedCounts: { issuesClosed: 1 },
      }),
    ]);

    const byName = new Map(skills.map((s) => [s.name, s]));
    expect(byName.get('Prisma')?.sources).toEqual(['DECLARED']);
    expect(byName.get('Go')?.sources).toEqual(['REPOSITORY']);
    expect(byName.get('TypeScript')?.sources).toEqual(['DECLARED', 'REPOSITORY']);
  });

  it('(e) groups known aliases case-insensitively and preserves first-seen spelling for unknown names', () => {
    const skills = inferSkills([
      makeProject({
        label: 'P1',
        techStack: ['ts', 'js', 'nodejs', 'reactjs', 'postgres', 'nextjs', 'golang', 'py', 'csharp', 'GraphQL'],
        repoLanguage: 'TypeScript',
        permittedCounts: { issuesClosed: 2 },
      }),
      makeProject({
        label: 'P2',
        techStack: ['typescript', 'javascript', 'node.js', 'React.js', 'PostgreSQL', 'Next.js', 'go', 'python', 'c#', 'graphql'],
        repoLanguage: 'ts',
        permittedCounts: { issuesClosed: 3 },
      }),
    ]);

    const byName = new Map(skills.map((s) => [s.name, s]));
    expect(byName.get('TypeScript')?.evidence.projectCount).toBe(2);
    expect(byName.get('TypeScript')?.evidence.contributionCount).toBe(5);
    expect(byName.has('JavaScript')).toBe(true);
    expect(byName.has('Node.js')).toBe(true);
    expect(byName.has('React')).toBe(true);
    expect(byName.has('PostgreSQL')).toBe(true);
    expect(byName.has('Next.js')).toBe(true);
    expect(byName.has('Go')).toBe(true);
    expect(byName.has('Python')).toBe(true);
    expect(byName.has('C#')).toBe(true);
    expect(byName.get('GraphQL')?.evidence.projectCount).toBe(2);
    expect(byName.has('graphql')).toBe(false);
  });

  it('(f) sorts deterministically by tier rank, contributionCount desc, name asc and caps at 15', () => {
    const techNames = Array.from({ length: 18 }, (_, i) => `Skill_${String(18 - i).padStart(2, '0')}`);
    const projects: SkillInferenceProjectInput[] = [
      // Give each skill its own contribution count or group cleanly
      makeProject({
        label: 'Public Alpha',
        techStack: techNames.slice(0, 12),
        permittedCounts: { issuesClosed: 5 },
      }),
      makeProject({
        label: 'Public Beta',
        techStack: techNames.slice(12),
        permittedCounts: { issuesClosed: 2 },
      }),
      makeProject({
        label: 'Public Gamma',
        techStack: ['ZetaStrong', 'AlphaStrong'],
        permittedCounts: { issuesClosed: 5 },
        ownsModule: true,
      }),
    ];

    const skills = inferSkills(projects);
    expect(skills).toHaveLength(15);

    // Top two are STRONG_EVIDENCE sorted alphabetically since both have contributionCount=5
    expect(skills[0].name).toBe('AlphaStrong');
    expect(skills[0].tier).toBe('STRONG_EVIDENCE');
    expect(skills[1].name).toBe('ZetaStrong');
    expect(skills[1].tier).toBe('STRONG_EVIDENCE');

    // Next 12 are DEMONSTRATED (count=5), sorted alphabetically Skill_07..Skill_18
    expect(skills[2].tier).toBe('DEMONSTRATED');
    expect(skills[2].name).toBe('Skill_07');
    expect(skills[13].tier).toBe('DEMONSTRATED');
    expect(skills[13].name).toBe('Skill_18');

    // Last 1 is first alphabetical EMERGING (count=2)
    expect(skills[14].tier).toBe('EMERGING');
    expect(skills[14].name).toBe('Skill_01');
  });
});
