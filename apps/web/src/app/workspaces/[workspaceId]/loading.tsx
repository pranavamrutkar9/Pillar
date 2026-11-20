export default function DashboardLoading() {
  return (
    <div className="flex flex-col flex-1 items-center bg-background text-foreground min-h-screen transition-colors">
      {/* Header Skeleton */}
      <div className="h-14 w-full border-b border-border px-4 sm:px-6 flex items-center justify-between bg-card/80">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 rounded-md bg-muted animate-pulse" />
          <div className="h-4 w-12 bg-muted rounded animate-pulse" />
          <span className="text-border select-none">/</span>
          <div className="h-3.5 w-20 bg-muted rounded animate-pulse" />
          <span className="text-border select-none">/</span>
          <div className="h-3.5 w-24 bg-muted rounded animate-pulse" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-7 w-48 bg-muted rounded-lg animate-pulse hidden sm:block" />
          <div className="w-8 h-8 rounded-lg bg-muted animate-pulse" />
          <div className="w-8 h-8 rounded-full bg-muted animate-pulse" />
          <div className="w-8 h-8 rounded-full bg-muted animate-pulse" />
        </div>
      </div>

      {/* Main Skeleton */}
      <div className="w-full max-w-7xl px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6 flex-1">
        {/* Back to Workspaces Action Skeleton */}
        <div className="h-7 w-36 bg-muted rounded-lg animate-pulse" />

        {/* Workspace Identity Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-muted animate-pulse shrink-0" />
            <div className="flex flex-col gap-1.5">
              <div className="h-6 w-44 bg-muted rounded animate-pulse" />
              <div className="h-3 w-56 bg-muted/60 rounded animate-pulse" />
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-24 bg-muted rounded-lg animate-pulse" />
            <div className="h-7 w-24 bg-muted rounded-lg animate-pulse" />
            <div className="h-7 w-28 bg-muted rounded-lg animate-pulse" />
          </div>
        </div>

        {/* Tab Row Skeleton */}
        <div className="flex items-center gap-6 border-b border-border pb-2.5">
          <div className="h-4 w-16 bg-muted rounded animate-pulse" />
          <div className="h-4 w-16 bg-muted/60 rounded animate-pulse" />
          <div className="h-4 w-16 bg-muted/60 rounded animate-pulse" />
          <div className="h-4 w-16 bg-muted/60 rounded animate-pulse" />
        </div>

        {/* 2-Column Grid Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (8 cols): Projects + Assigned / Members */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            <div className="p-5 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="h-4 w-24 bg-muted rounded animate-pulse" />
                <div className="h-3 w-20 bg-muted rounded animate-pulse" />
              </div>
              <div className="flex flex-col gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-10 bg-muted/30 rounded-lg animate-pulse" />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-5 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
                <div className="h-4 w-28 bg-muted rounded animate-pulse" />
                <div className="flex flex-col gap-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-10 bg-muted/30 rounded-lg animate-pulse" />
                  ))}
                </div>
              </div>
              <div className="p-5 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
                <div className="h-4 w-32 bg-muted rounded animate-pulse" />
                <div className="flex flex-col gap-2">
                  {[1, 2].map((i) => (
                    <div key={i} className="h-10 bg-muted/30 rounded-lg animate-pulse" />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (4 cols): Metrics Block + Deadlines + Activity */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            {/* Unified Metrics Block Skeleton */}
            <div className="p-5 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3.5">
              <div className="h-4 w-32 bg-muted rounded animate-pulse" />
              <div className="grid grid-cols-2 gap-2.5">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="p-3 rounded-lg border border-border/60 bg-muted/20 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-md bg-muted animate-pulse shrink-0" />
                      <div className="flex flex-col gap-1">
                        <div className="h-4 w-6 bg-muted rounded animate-pulse" />
                        <div className="h-2.5 w-12 bg-muted/60 rounded animate-pulse" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Upcoming Deadlines Skeleton */}
            <div className="p-5 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
              <div className="h-4 w-36 bg-muted rounded animate-pulse" />
              <div className="h-16 bg-muted/30 rounded-lg animate-pulse" />
            </div>

            {/* Activity Skeleton */}
            <div className="p-5 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
              <div className="h-4 w-32 bg-muted rounded animate-pulse" />
              <div className="flex flex-col gap-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-muted/30 rounded-lg animate-pulse" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
