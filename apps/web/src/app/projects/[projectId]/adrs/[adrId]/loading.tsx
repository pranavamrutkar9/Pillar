export default function AdrDetailLoading() {
  return (
    <div className="w-full space-y-4 pb-8">
      <div className="h-7 w-28 bg-muted rounded-lg animate-pulse" />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
        {/* Left Main Content Skeleton */}
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-2xl p-6 space-y-3">
            <div className="flex gap-2">
              <div className="h-5 w-16 bg-muted rounded animate-pulse" />
              <div className="h-5 w-24 bg-muted rounded-full animate-pulse" />
            </div>
            <div className="h-7 w-3/4 bg-muted rounded animate-pulse" />
            <div className="h-4 w-1/2 bg-muted/60 rounded animate-pulse" />
          </div>

          <div className="bg-card border border-border rounded-2xl p-6 space-y-6">
            <div className="space-y-2">
              <div className="h-3 w-28 bg-muted rounded animate-pulse" />
              <div className="h-20 w-full bg-muted/60 rounded animate-pulse" />
            </div>
            <div className="space-y-2">
              <div className="h-3 w-32 bg-muted rounded animate-pulse" />
              <div className="h-24 w-full bg-muted/60 rounded-xl animate-pulse" />
            </div>
          </div>
        </div>

        {/* Right Sidebar Skeleton */}
        <div className="space-y-4">
          <div className="h-40 bg-card border border-border rounded-2xl animate-pulse" />
          <div className="h-64 bg-card border border-border rounded-2xl animate-pulse" />
        </div>
      </div>
    </div>
  );
}
