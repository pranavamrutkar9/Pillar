import { PublicSkillDto, SkillSource, SkillTier } from '@/lib/profileApi';

const TIER_ORDER: Array<{ tier: SkillTier; heading: string }> = [
  { tier: 'STRONG_EVIDENCE', heading: 'Strong evidence' },
  { tier: 'DEMONSTRATED', heading: 'Demonstrated' },
  { tier: 'EMERGING', heading: 'Emerging' },
];

const SOURCE_LABELS: Record<SkillSource, string> = {
  DECLARED: 'Declared by project',
  REPOSITORY: 'Repository language',
};

export function SkillsSection({ skills }: { skills: PublicSkillDto[] }) {
  const byTier = new Map<SkillTier, PublicSkillDto[]>();
  for (const skill of skills) {
    const list = byTier.get(skill.tier) ?? [];
    list.push(skill);
    byTier.set(skill.tier, list);
  }

  return (
    <section aria-labelledby="skills-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2
          id="skills-heading"
          className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
        >
          Skills
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Inferred from the technologies of the projects this person contributed to.
        </p>
      </div>

      {skills.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 text-sm text-zinc-500 dark:text-zinc-400">
          No inferred skills are visible on this profile yet.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {TIER_ORDER.map(({ tier, heading }) => {
            const tierSkills = byTier.get(tier) ?? [];
            if (tierSkills.length === 0) return null;

            return (
              <div key={tier} className="flex flex-col gap-2.5">
                <h3 className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  {heading}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {tierSkills.map((skill) => (
                    <div
                      key={skill.name}
                      className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                          {skill.name}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {skill.evidence.ownsModule && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                              Module owner
                            </span>
                          )}
                          {skill.sources.map((source) => (
                            <span
                              key={source}
                              className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 text-zinc-600 border border-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-800"
                            >
                              {SOURCE_LABELS[source]}
                            </span>
                          ))}
                        </div>
                      </div>

                      <p className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {skill.evidence.contributionCount}{' '}
                        {skill.evidence.contributionCount === 1
                          ? 'contribution'
                          : 'contributions'}{' '}
                        across {skill.evidence.projectCount}{' '}
                        {skill.evidence.projectCount === 1 ? 'project' : 'projects'}
                      </p>

                      {skill.publicProjects.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {skill.publicProjects.map((projectLabel) => (
                            <span
                              key={projectLabel}
                              className="px-2 py-0.5 rounded text-[11px] bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200/80 dark:border-zinc-800"
                            >
                              {projectLabel}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
