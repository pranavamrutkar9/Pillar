export default function BoardLoading() {
  return (
    <div className="flex flex-col flex-1 w-full h-full min-h-0 gap-3">
      {/* Header Skeleton */}
      <div className="flex items-center justify-between w-full shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 bg-muted rounded-xl animate-pulse" />
          <div className="flex flex-col gap-1.5">
            <div className="h-5 w-24 bg-muted rounded animate-pulse" />
            <div className="h-3 w-44 bg-muted/60 rounded animate-pulse" />
          </div>
        </div>
        <div className="flex gap-2">
          <div className="h-12 w-24 bg-card border border-border rounded-xl animate-pulse" />
          <div className="h-12 w-24 bg-card border border-border rounded-xl animate-pulse" />
          <div className="h-12 w-24 bg-card border border-border rounded-xl animate-pulse" />
          <div className="h-12 w-24 bg-card border border-border rounded-xl animate-pulse" />
        </div>
      </div>

      {/* Toolbar Skeleton */}
      <div className="h-12 w-full bg-card border border-border rounded-xl animate-pulse shrink-0" />

      {/* Board Columns Skeleton */}
      <div className="flex flex-1 gap-3.5 overflow-hidden min-h-0">
        {[1, 2, 3].map((col) => (
          <div key={col} className="flex-1 min-w-[280px] flex flex-col gap-3 h-full bg-muted/25 p-3 rounded-xl border border-border">
            <div className="flex items-center justify-between px-1">
              <div className="h-4 w-24 bg-muted rounded animate-pulse" />
              <div className="h-4 w-6 bg-muted rounded animate-pulse" />
            </div>
            
            <div className="flex flex-col gap-2.5">
              {[1, 2, 3].map((card) => (
                <div key={card} className="h-28 bg-card rounded-xl shadow-2xs border border-border p-3.5 flex flex-col justify-between">
                  <div className="h-3 w-16 bg-muted rounded animate-pulse" />
                  <div className="h-4 w-3/4 bg-muted rounded animate-pulse" />
                  <div className="flex items-center justify-between">
                    <div className="h-4 w-20 bg-muted/70 rounded animate-pulse" />
                    <div className="h-4 w-8 bg-muted/70 rounded animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
