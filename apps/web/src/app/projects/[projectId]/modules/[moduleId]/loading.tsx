export default function ModuleDetailLoading() {
  return (
    <div className="w-full flex-1 min-h-0 flex flex-col gap-2.5 lg:h-full">
      {/* Overview Header Skeleton */}
      <div className="h-14 bg-card border border-border rounded-xl animate-pulse shrink-0" />

      {/* Stats Strip Skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 shrink-0">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-11 bg-card border border-border rounded-xl animate-pulse" />
        ))}
      </div>

      {/* Toolbar Skeleton */}
      <div className="h-11 bg-card border border-border rounded-xl animate-pulse shrink-0" />

      {/* Board Columns Skeleton */}
      <div className="flex-1 min-h-0 flex gap-3.5 overflow-hidden">
        {[1, 2, 3].map((col) => (
          <div
            key={col}
            className="flex-1 min-w-[215px] bg-muted/25 border border-border rounded-xl p-2.5 flex flex-col gap-2.5"
          >
            <div className="h-4 w-24 bg-muted rounded animate-pulse" />
            <div className="h-24 bg-card border border-border rounded-xl animate-pulse" />
            <div className="h-24 bg-card border border-border rounded-xl animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
