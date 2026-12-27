export default function AdrsLoading() {
  return (
    <div className="w-full h-full flex flex-col flex-1 min-h-0 gap-3">
      {/* Heading Skeleton */}
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-muted animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-5 w-52 bg-muted rounded animate-pulse" />
            <div className="h-3 w-72 bg-muted/60 rounded animate-pulse" />
          </div>
        </div>
        <div className="h-8 w-24 bg-muted rounded-lg animate-pulse" />
      </div>

      {/* Controls Skeleton */}
      <div className="h-12 w-full bg-card border border-border rounded-xl animate-pulse shrink-0" />

      {/* Table Skeleton */}
      <div className="flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden">
        <div className="h-10 border-b border-border bg-muted/50 animate-pulse" />
        <div className="divide-y divide-border/60">
          {[1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 flex-1">
                <div className="h-5 w-14 bg-muted rounded animate-pulse" />
                <div className="h-4 w-2/3 bg-muted rounded animate-pulse" />
              </div>
              <div className="h-5 w-20 bg-muted/70 rounded-full animate-pulse" />
              <div className="h-4 w-24 bg-muted/60 rounded animate-pulse" />
              <div className="h-4 w-20 bg-muted/60 rounded animate-pulse" />
              <div className="h-4 w-20 bg-muted/60 rounded animate-pulse" />
              <div className="h-7 w-16 bg-muted/70 rounded-lg animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
