import type { PublicProjectShowcaseDto } from '@/lib/showcaseApi';

function formatUtcDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function ShowcaseRoadmap({
  roadmap,
}: {
  roadmap: PublicProjectShowcaseDto['roadmap'];
}) {
  if (!roadmap.visible) {
    return null;
  }

  return (
    <section aria-labelledby="showcase-roadmap-heading" className="flex flex-col gap-3">
      <h2
        id="showcase-roadmap-heading"
        className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
      >
        Roadmap
      </h2>

      {roadmap.cycles.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 text-sm text-zinc-500 dark:text-zinc-400">
          No active or upcoming cycles on the roadmap.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {roadmap.cycles.map((cycle, idx) => {
            const pct =
              cycle.totalIssues > 0
                ? Math.round((cycle.completedIssues / cycle.totalIssues) * 100)
                : 0;

            return (
              <article
                key={`${cycle.name}-${idx}`}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 break-words">
                      {cycle.name}
                    </h3>
                    <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {formatUtcDate(cycle.startsAt)} – {formatUtcDate(cycle.endsAt)}
                    </p>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-medium border shrink-0 ${
                      cycle.status === 'ACTIVE'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {cycle.status}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono text-zinc-600 dark:text-zinc-400">
                    <span>
                      {cycle.completedIssues} / {cycle.totalIssues} issues
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
