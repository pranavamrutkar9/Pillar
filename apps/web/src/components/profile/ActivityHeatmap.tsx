import Link from 'next/link';
import { PublicActivityDto } from '@/lib/profileApi';

const MS_PER_DAY = 86_400_000;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_LABELS: Array<{ row: number; label: string }> = [
  { row: 1, label: 'Mon' },
  { row: 3, label: 'Wed' },
  { row: 5, label: 'Fri' },
];

function toUtcDateKey(ms: number): string {
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getBucketClass(count: number, thresholds: [number, number, number]): string {
  if (count <= 0) {
    return 'fill-zinc-200 dark:fill-zinc-800/80';
  }
  if (count <= thresholds[0]) {
    return 'fill-emerald-200 dark:fill-emerald-950';
  }
  if (count <= thresholds[1]) {
    return 'fill-emerald-400 dark:fill-emerald-800';
  }
  if (count <= thresholds[2]) {
    return 'fill-emerald-500 dark:fill-emerald-600';
  }
  return 'fill-emerald-600 dark:fill-emerald-400';
}

function computeQuartileThresholds(days: PublicActivityDto['days']): [number, number, number] {
  const nonZero = days
    .map((d) => d.count)
    .filter((c) => c > 0)
    .sort((a, b) => a - b);

  if (nonZero.length === 0) {
    return [1, 2, 3];
  }

  const pick = (fraction: number) =>
    nonZero[Math.min(nonZero.length - 1, Math.floor((nonZero.length - 1) * fraction))];

  const q1 = Math.max(1, pick(0.25));
  const q2 = Math.max(q1 + 1, pick(0.5));
  const q3 = Math.max(q2 + 1, pick(0.75));
  return [q1, q2, q3];
}

export function ActivityHeatmap({
  username,
  activity,
  selectedYear,
}: {
  username: string;
  activity: PublicActivityDto;
  selectedYear?: number;
}) {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const years: number[] = [];
  for (let y = 2024; y <= currentYear; y++) {
    years.push(y);
  }

  let rangeStartMs: number;
  let rangeEndMs: number;

  if (typeof activity.year === 'number') {
    rangeStartMs = Date.UTC(activity.year, 0, 1);
    rangeEndMs = Date.UTC(activity.year, 11, 31);
  } else {
    rangeEndMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    rangeStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 364);
  }

  const startDow = new Date(rangeStartMs).getUTCDay();
  const endDow = new Date(rangeEndMs).getUTCDay();
  const gridStartMs = rangeStartMs - startDow * MS_PER_DAY;
  const gridEndMs = rangeEndMs + (6 - endDow) * MS_PER_DAY;

  const totalDays = Math.round((gridEndMs - gridStartMs) / MS_PER_DAY) + 1;
  const weekCount = Math.ceil(totalDays / 7);

  const countsByDate = new Map(activity.days.map((d) => [d.date, d.count]));
  const thresholds = computeQuartileThresholds(activity.days);

  const cellSize = 11;
  const cellGap = 3;
  const step = cellSize + cellGap;
  const leftPad = 28;
  const topPad = 18;
  const svgWidth = leftPad + weekCount * step;
  const svgHeight = topPad + 7 * step;

  const monthLabels: Array<{ col: number; label: string }> = [];
  let lastMonth = -1;

  const cells: Array<{
    key: string;
    col: number;
    row: number;
    count: number;
    bucketClass: string;
  }> = [];

  for (let col = 0; col < weekCount; col++) {
    for (let row = 0; row < 7; row++) {
      const dayMs = gridStartMs + (col * 7 + row) * MS_PER_DAY;
      if (dayMs < rangeStartMs || dayMs > rangeEndMs) {
        continue;
      }

      const d = new Date(dayMs);
      const month = d.getUTCMonth();
      if (month !== lastMonth && (d.getUTCDate() <= 7 || dayMs === rangeStartMs)) {
        monthLabels.push({ col, label: MONTH_NAMES[month] });
        lastMonth = month;
      }

      const dateKey = toUtcDateKey(dayMs);
      const count = countsByDate.get(dateKey) ?? 0;

      cells.push({
        key: dateKey,
        col,
        row,
        count,
        bucketClass: getBucketClass(count, thresholds),
      });
    }
  }

  const periodLabel =
    activity.year === 'rolling' ? 'in the last 12 months' : `in ${activity.year}`;

  return (
    <section aria-labelledby="activity-heading" className="flex flex-col gap-3 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-baseline gap-2 flex-wrap">
          <h2
            id="activity-heading"
            className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
          >
            Activity
          </h2>
          <span className="text-sm text-zinc-700 dark:text-zinc-300 tabular-nums">
            <strong className="font-semibold text-zinc-900 dark:text-zinc-50">
              {activity.total}
            </strong>{' '}
            {activity.total === 1 ? 'contribution' : 'contributions'} {periodLabel}
          </span>
        </div>

        <nav aria-label="Activity timeframe" className="flex items-center gap-1.5 flex-wrap">
          <Link
            href={`/${encodeURIComponent(username)}`}
            className={
              selectedYear === undefined
                ? 'px-2.5 py-1 rounded-md text-xs font-medium bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900'
                : 'px-2.5 py-1 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors'
            }
          >
            Last 12 months
          </Link>
          {years.map((y) => {
            const active = selectedYear === y;
            return (
              <Link
                key={y}
                href={`/${encodeURIComponent(username)}?year=${y}`}
                className={
                  active
                    ? 'px-2.5 py-1 rounded-md text-xs font-medium bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900 tabular-nums'
                    : 'px-2.5 py-1 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors tabular-nums'
                }
              >
                {y}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="w-full min-w-0 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 flex flex-col gap-3">
        <div dir="rtl" className="w-full overflow-x-auto pb-1">
          <div dir="ltr" className="inline-block">
            <svg
              width={svgWidth}
              height={svgHeight}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              role="img"
              aria-label={`Contribution activity heatmap ${periodLabel}`}
              className="block max-w-none"
            >
            {monthLabels.map((m) => (
              <text
                key={`${m.col}-${m.label}`}
                x={leftPad + m.col * step}
                y={11}
                className="fill-zinc-500 dark:fill-zinc-400 text-[10px]"
              >
                {m.label}
              </text>
            ))}

            {DAY_LABELS.map((d) => (
              <text
                key={d.label}
                x={0}
                y={topPad + d.row * step + 9}
                className="fill-zinc-500 dark:fill-zinc-400 text-[10px]"
              >
                {d.label}
              </text>
            ))}

            {cells.map((cell) => (
              <rect
                key={cell.key}
                x={leftPad + cell.col * step}
                y={topPad + cell.row * step}
                width={cellSize}
                height={cellSize}
                rx={2}
                ry={2}
                className={cell.bucketClass}
              >
                <title>{`${cell.count} contributions on ${cell.key}`}</title>
              </rect>
            ))}
            </svg>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>Less</span>
          <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-zinc-200 dark:bg-zinc-800/80" />
          <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-emerald-200 dark:bg-emerald-950" />
          <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-emerald-400 dark:bg-emerald-800" />
          <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-emerald-500 dark:bg-emerald-600" />
          <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-emerald-600 dark:bg-emerald-400" />
          <span>More</span>
        </div>
      </div>
    </section>
  );
}
