export default function RfcsLoading() {
  return (
    <div className="w-full max-w-5xl mx-auto space-y-4">
      {/* Header Skeleton */}
      <div className="flex items-center justify-between pb-3 border-b border-border/60">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-muted animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-5 w-44 bg-muted rounded animate-pulse" />
            <div className="h-3 w-64 bg-muted/60 rounded animate-pulse" />
          </div>
        </div>
        <div className="h-8 w-24 bg-muted rounded-lg animate-pulse" />
      </div>

      {/* Controls Skeleton */}
      <div className="flex gap-2.5">
        <div className="h-9 flex-1 bg-card border border-border rounded-lg animate-pulse" />
        <div className="h-9 w-44 bg-card border border-border rounded-lg animate-pulse" />
      </div>

      {/* List Rows Skeleton */}
      <div className="space-y-2">
        {[1, 2, 3, 4].map((row) => (
          <div
            key={row}
            className="h-20 bg-card border border-border rounded-xl px-4 py-3 flex items-center justify-between"
          >
            <div className="flex items-center gap-3 flex-1">
              <div className="w-8 h-8 rounded-lg bg-muted animate-pulse" />
              <div className="space-y-2 flex-1">
                <div className="h-4 w-2/3 bg-muted rounded animate-pulse" />
                <div className="h-3 w-1/2 bg-muted/60 rounded animate-pulse" />
              </div>
            </div>
            <div className="h-6 w-20 bg-muted rounded-md animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
