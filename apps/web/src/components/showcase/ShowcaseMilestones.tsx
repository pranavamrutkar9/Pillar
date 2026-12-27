import { CheckCircle2 } from 'lucide-react';
import type { PublicProjectShowcaseDto } from '@/lib/showcaseApi';

function formatShippedDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function ShowcaseMilestones({
  milestones,
}: {
  milestones: PublicProjectShowcaseDto['milestones'];
}) {
  if (!milestones.visible) {
    return null;
  }

  return (
    <section aria-labelledby="showcase-milestones-heading" className="flex flex-col gap-3">
      <h2
        id="showcase-milestones-heading"
        className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
      >
        Shipped milestones
      </h2>

      {milestones.items.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 text-sm text-zinc-500 dark:text-zinc-400">
          No shipped milestones published yet.
        </div>
      ) : (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
          {milestones.items.map((item, idx) => (
            <li
              key={`${item.title}-${item.shippedAt}-${idx}`}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-500 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-50 break-words">
                  {item.title}
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs font-mono text-zinc-500 dark:text-zinc-400 shrink-0 pl-6 sm:pl-0">
                <span>
                  {item.shippedIssuesCount}{' '}
                  {item.shippedIssuesCount === 1 ? 'issue' : 'issues'} shipped
                </span>
                <span>{formatShippedDate(item.shippedAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
