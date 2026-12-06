import { PublicProfileDto } from '@/lib/profileApi';

const METRIC_ITEMS: Array<{
  key: keyof PublicProfileDto['totals'];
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

export function WorkMetricsGrid({ totals }: { totals: PublicProfileDto['totals'] }) {
  return (
    <section aria-labelledby="work-metrics-heading" className="flex flex-col gap-3">
      <h2
        id="work-metrics-heading"
        className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
      >
        Engineering output
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {METRIC_ITEMS.map(({ key, label }) => {
          const value = totals[key];
          const isZero = value === 0;
          return (
            <div
              key={key}
              className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3.5 flex flex-col justify-between gap-2"
            >
              <span className="text-xs text-zinc-500 dark:text-zinc-400 leading-tight">
                {label}
              </span>
              <span
                className={
                  isZero
                    ? 'text-2xl font-semibold tabular-nums text-zinc-400 dark:text-zinc-600'
                    : 'text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50'
                }
              >
                {value}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
