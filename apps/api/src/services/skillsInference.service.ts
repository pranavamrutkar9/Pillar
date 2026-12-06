export type SkillTier = 'STRONG_EVIDENCE' | 'DEMONSTRATED' | 'EMERGING';
export type SkillSource = 'DECLARED' | 'REPOSITORY';

export const SKILL_TIER_THRESHOLDS = {
  STRONG_MIN_PROJECTS: 2,
  STRONG_MIN_CONTRIBUTIONS: 10,
  DEMONSTRATED_MIN_CONTRIBUTIONS: 5,
  EMERGING_MIN_CONTRIBUTIONS: 1,
  MAX_SKILLS: 15,
} as const;

const TIER_RANK: Record<SkillTier, number> = {
  STRONG_EVIDENCE: 3,
  DEMONSTRATED: 2,
  EMERGING: 1,
};

export const SKILL_ALIASES: Record<string, string> = {
  js: 'JavaScript',
  javascript: 'JavaScript',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  node: 'Node.js',
  nodejs: 'Node.js',
  'node.js': 'Node.js',
  react: 'React',
  reactjs: 'React',
  'react.js': 'React',
  postgres: 'PostgreSQL',
  postgresql: 'PostgreSQL',
  next: 'Next.js',
  nextjs: 'Next.js',
  'next.js': 'Next.js',
  golang: 'Go',
  go: 'Go',
  py: 'Python',
  python: 'Python',
  'c#': 'C#',
  csharp: 'C#',
};

export interface SkillInferencePermittedCounts {
  issuesClosed?: number;
  adrsAuthored?: number;
  rfcsAuthored?: number;
  prsAuthored?: number;
  prsMerged?: number;
}

export interface SkillInferenceProjectInput {
  visibility: 'PUBLIC' | 'ANONYMIZED';
  label: string;
  techStack: string[];
  repoLanguage: string | null;
  permittedCounts: SkillInferencePermittedCounts;
  ownsModule: boolean;
}

export interface SkillEvidence {
  projectCount: number;
  contributionCount: number;
  ownsModule: boolean;
  architecturalWork: boolean;
}

export interface PublicSkillDto {
  name: string;
  tier: SkillTier;
  sources: SkillSource[];
  evidence: SkillEvidence;
  publicProjects: string[];
}

interface SkillAccumulator {
  name: string;
  sources: Set<SkillSource>;
  projectCount: number;
  contributionCount: number;
  ownsModule: boolean;
  architecturalWork: boolean;
  publicProjects: Set<string>;
}

function resolveSkillKeyAndName(raw: string): { key: string; name: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  const aliased = SKILL_ALIASES[lower];
  if (aliased) {
    return { key: aliased.toLowerCase(), name: aliased };
  }

  return { key: lower, name: trimmed };
}

function classifySkillTier(evidence: SkillEvidence): SkillTier | null {
  if (
    (evidence.ownsModule &&
      evidence.contributionCount >= SKILL_TIER_THRESHOLDS.DEMONSTRATED_MIN_CONTRIBUTIONS) ||
    (evidence.projectCount >= SKILL_TIER_THRESHOLDS.STRONG_MIN_PROJECTS &&
      evidence.contributionCount >= SKILL_TIER_THRESHOLDS.STRONG_MIN_CONTRIBUTIONS &&
      evidence.architecturalWork)
  ) {
    return 'STRONG_EVIDENCE';
  }

  if (evidence.contributionCount >= SKILL_TIER_THRESHOLDS.DEMONSTRATED_MIN_CONTRIBUTIONS) {
    return 'DEMONSTRATED';
  }

  if (evidence.contributionCount >= SKILL_TIER_THRESHOLDS.EMERGING_MIN_CONTRIBUTIONS) {
    return 'EMERGING';
  }

  return null;
}

export function inferSkills(input: SkillInferenceProjectInput[]): PublicSkillDto[] {
  const skillsByKey = new Map<string, SkillAccumulator>();

  for (const project of input) {
    const projectTechs = new Map<string, { name: string; sources: Set<SkillSource> }>();

    const addTech = (raw: string, source: SkillSource) => {
      const resolved = resolveSkillKeyAndName(raw);
      if (!resolved) {
        return;
      }
      let entry = projectTechs.get(resolved.key);
      if (!entry) {
        entry = { name: resolved.name, sources: new Set<SkillSource>() };
        projectTechs.set(resolved.key, entry);
      }
      entry.sources.add(source);
    };

    for (const raw of project.techStack) {
      addTech(raw, 'DECLARED');
    }
    if (project.repoLanguage) {
      addTech(project.repoLanguage, 'REPOSITORY');
    }

    if (projectTechs.size === 0) {
      continue;
    }

    const counts = project.permittedCounts;
    const countableContributions =
      (counts.issuesClosed ?? 0) +
      (counts.adrsAuthored ?? 0) +
      (counts.rfcsAuthored ?? 0) +
      (counts.prsAuthored ?? 0) +
      (counts.prsMerged ?? 0);

    const hasArchitecturalWork =
      (counts.adrsAuthored ?? 0) + (counts.rfcsAuthored ?? 0) > 0;

    for (const [key, techEntry] of projectTechs) {
      let acc = skillsByKey.get(key);
      if (!acc) {
        acc = {
          name: techEntry.name,
          sources: new Set<SkillSource>(),
          projectCount: 0,
          contributionCount: 0,
          ownsModule: false,
          architecturalWork: false,
          publicProjects: new Set<string>(),
        };
        skillsByKey.set(key, acc);
      }

      for (const source of techEntry.sources) {
        acc.sources.add(source);
      }
      acc.projectCount += 1;
      acc.contributionCount += countableContributions;
      if (project.ownsModule) {
        acc.ownsModule = true;
      }
      if (hasArchitecturalWork) {
        acc.architecturalWork = true;
      }
      if (project.visibility === 'PUBLIC') {
        acc.publicProjects.add(project.label);
      }
    }
  }

  const results: PublicSkillDto[] = [];

  for (const acc of skillsByKey.values()) {
    const evidence: SkillEvidence = {
      projectCount: acc.projectCount,
      contributionCount: acc.contributionCount,
      ownsModule: acc.ownsModule,
      architecturalWork: acc.architecturalWork,
    };

    const tier = classifySkillTier(evidence);
    if (!tier) {
      continue;
    }

    results.push({
      name: acc.name,
      tier,
      sources: Array.from(acc.sources).sort(),
      evidence,
      publicProjects: Array.from(acc.publicProjects),
    });
  }

  results.sort((a, b) => {
    const tierDiff = TIER_RANK[b.tier] - TIER_RANK[a.tier];
    if (tierDiff !== 0) return tierDiff;
    const contribDiff = b.evidence.contributionCount - a.evidence.contributionCount;
    if (contribDiff !== 0) return contribDiff;
    return a.name.localeCompare(b.name);
  });

  return results.slice(0, SKILL_TIER_THRESHOLDS.MAX_SKILLS);
}
