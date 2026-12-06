import { PublicProjectDto, PublicProjectMetrics } from '@/lib/profileApi';

const PROJECT_METRIC_LABELS: Array<{
  key: keyof PublicProjectMetrics;
  label: string;
}> = [
  { key: 'issuesClosed', label: 'Issues closed' },
  { key: 'adrsAuthored', label: 'ADRs authored' },
  { key: 'rfcsAuthored', label: 'RFCs authored' },
  { key: 'prsAuthored', label: 'PRs authored' },
  { key: 'prsMerged', label: 'PRs merged' },
  { key: 'prsLinked', label: 'PRs linked' },
  { key: 'modulesOwned', label: 'Modules owned' },
];

export function ProjectsShowcase({ projects }: { projects: PublicProjectDto[] }) {
  return (
    <section aria-labelledby="projects-heading" className="flex flex-col gap-3">
      <h2
        id="projects-heading"
        className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
      >
        Projects
      </h2>

      {projects.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 text-sm text-zinc-500 dark:text-zinc-400">
          No projects are shared on this profile.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {projects.map((project, idx) => {
            const visibleMetrics = PROJECT_METRIC_LABELS.filter(
              ({ key }) => project.metrics[key] !== undefined
            );

            return (
              <article
                key={`${project.visibility}-${project.slug ?? project.label}-${idx}`}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 flex flex-col gap-4"
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50 truncate">
                        {project.label}
                      </h3>
                      {project.visibility === 'PUBLIC' && project.slug && (
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-mono bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-800">
                          {project.slug}
                        </span>
                      )}
                    </div>

                    {project.visibility === 'PUBLIC' && project.role && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800">
                        {project.role}
                      </span>
                    )}
                  </div>

                  {project.visibility === 'PUBLIC' &&
                    project.description &&
                    project.description.trim().length > 0 && (
                      <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {project.description}
                      </p>
                    )}
                </div>

                {project.techStack.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {project.techStack.map((tech) => (
                      <span
                        key={tech}
                        className="px-2 py-0.5 rounded text-xs bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                )}

                {visibleMetrics.length > 0 && (
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-900">
                    {visibleMetrics.map(({ key, label }) => {
                      const val = project.metrics[key] ?? 0;
                      return (
                        <div key={key} className="flex flex-col">
                          <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {label}
                          </dt>
                          <dd
                            className={
                              val === 0
                                ? 'text-sm font-semibold tabular-nums text-zinc-400 dark:text-zinc-600'
                                : 'text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100'
                            }
                          >
                            {val}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}

                {project.visibility === 'PUBLIC' &&
                  project.ownedModules &&
                  project.ownedModules.length > 0 && (
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-900">
                      <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Owned modules
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {project.ownedModules.map((modName) => (
                          <span
                            key={modName}
                            className="px-2 py-0.5 rounded text-xs bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                          >
                            {modName}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
