import { PublicAdrDto } from '@/lib/profileApi';

function formatUtcDate(iso: string): string {
  const date = new Date(iso);
  return date.toISOString().slice(0, 10);
}

export function AdrArchive({ adrs }: { adrs: PublicAdrDto[] }) {
  if (adrs.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="adr-archive-heading" className="flex flex-col gap-3">
      <h2
        id="adr-archive-heading"
        className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
      >
        Architecture Decision Records
      </h2>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 divide-y divide-zinc-200 dark:divide-zinc-800">
        {adrs.map((adr, idx) => (
          <div
            key={`${adr.projectLabel}-${adr.title}-${adr.createdAt}-${idx}`}
            className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
          >
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {adr.title}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {adr.projectLabel} ·{' '}
                <time dateTime={adr.createdAt}>{formatUtcDate(adr.createdAt)}</time>
              </span>
            </div>

            <span className="self-start sm:self-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 shrink-0">
              {adr.status}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
