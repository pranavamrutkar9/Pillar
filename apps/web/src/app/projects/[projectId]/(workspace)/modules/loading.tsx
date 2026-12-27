export default function ModulesLoading() {
  return (
    <div className="w-full h-full flex flex-col flex-1 min-h-0 gap-3">
      {/* Heading Skeleton */}
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-muted animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-5 w-28 bg-muted rounded animate-pulse" />
            <div className="h-3 w-64 bg-muted/60 rounded animate-pulse" />
          </div>
        </div>
        <div className="h-8 w-28 bg-muted rounded-lg animate-pulse" />
      </div>

      {/* Controls Skeleton */}
      <div className="h-12 w-full bg-card border border-border rounded-xl animate-pulse shrink-0" />

      {/* 2-Column Card Grid Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-32 bg-card border border-border rounded-xl p-4 flex flex-col justify-between"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-muted animate-pulse" />
                <div className="h-4 w-40 bg-muted rounded animate-pulse" />
              </div>
              <div className="h-3 w-5/6 bg-muted/60 rounded animate-pulse ml-9" />
            </div>
            <div className="h-3 w-full bg-muted/40 rounded animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
