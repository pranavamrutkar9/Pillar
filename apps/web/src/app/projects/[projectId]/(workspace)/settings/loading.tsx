export default function SettingsLoading() {
  return (
    <div className="w-full max-w-5xl mx-auto flex-1 min-h-0 flex flex-col gap-3.5 animate-pulse">
      {/* Header skeleton */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-border/60">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-muted border border-border" />
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="h-5 w-32 rounded bg-muted" />
              <div className="h-4 w-14 rounded bg-muted/70" />
            </div>
            <div className="h-3 w-72 max-w-full rounded bg-muted/60" />
          </div>
        </div>
        <div className="h-6 w-28 rounded-md bg-muted/70 hidden sm:block" />
      </div>

      {/* Tab bar skeleton */}
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <div className="h-7 w-36 rounded-md bg-muted" />
        <div className="h-7 w-28 rounded-md bg-muted/60" />
        <div className="h-7 w-32 rounded-md bg-muted/60" />
        <div className="h-7 w-36 rounded-md bg-muted/60" />
      </div>

      {/* Active tab panel skeleton */}
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="space-y-1.5">
              <div className="h-4 w-32 rounded bg-muted" />
              <div className="h-3 w-64 rounded bg-muted/60" />
            </div>
            <div className="h-5 w-20 rounded bg-muted/70" />
          </div>
          <div className="pt-2 border-t border-border/60 flex gap-2">
            <div className="h-8 flex-1 rounded-lg bg-muted/60" />
            <div className="h-8 w-24 rounded-lg bg-muted" />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card divide-y divide-border/60">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="px-4 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 rounded bg-muted/70" />
                <div className="h-4 w-28 rounded bg-muted" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-6 w-14 rounded bg-muted/60" />
                <div className="h-6 w-14 rounded bg-muted/60" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
