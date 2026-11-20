export default function WorkspacesLoading() {
  return (
    <div className="flex flex-col flex-1 items-center bg-background text-foreground min-h-screen transition-colors">
      {/* Header skeleton */}
      <header className="h-14 w-full border-b border-border px-4 sm:px-6 flex items-center justify-between bg-card/80 backdrop-blur-md sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-muted animate-pulse" />
          <div className="w-16 h-4 rounded bg-muted animate-pulse" />
          <span className="text-border">/</span>
          <div className="w-20 h-4 rounded bg-muted animate-pulse" />
          <div className="w-16 h-5 rounded-full bg-muted animate-pulse hidden sm:block" />
        </div>
        <div className="flex items-center gap-3">
          <div className="w-36 h-7 rounded-lg bg-muted animate-pulse hidden md:block" />
          <div className="w-8 h-8 rounded-lg bg-muted animate-pulse" />
          <div className="w-8 h-8 rounded-lg bg-muted animate-pulse" />
          <div className="w-8 h-8 rounded-full bg-muted animate-pulse" />
        </div>
      </header>

      {/* Main content skeleton */}
      <main className="w-full max-w-7xl px-4 sm:px-6 py-8 flex flex-col gap-6 flex-1">
        {/* Hero Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="w-48 h-7 rounded-lg bg-muted animate-pulse" />
            <div className="w-80 h-3.5 rounded bg-muted animate-pulse" />
          </div>
          <div className="w-36 h-9 rounded-lg bg-muted animate-pulse" />
        </div>

        {/* Two-Column Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (65% / 8 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            {/* Filter Bar Skeleton */}
            <div className="p-3 rounded-xl border border-border bg-card flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="w-48 h-8 rounded-lg bg-muted animate-pulse" />
              <div className="w-48 h-8 rounded-lg bg-muted animate-pulse" />
            </div>

            {/* 2x2 Grid Skeleton */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between min-h-[172px]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-muted animate-pulse shrink-0" />
                      <div className="flex flex-col gap-2">
                        <div className="w-28 h-4 rounded bg-muted animate-pulse" />
                        <div className="w-20 h-3 rounded bg-muted animate-pulse" />
                      </div>
                    </div>
                    <div className="w-12 h-4 rounded bg-muted animate-pulse" />
                  </div>
                  <div>
                    <div className="border-t border-border my-3.5" />
                    <div className="flex items-center justify-between">
                      <div className="w-28 h-3 rounded bg-muted animate-pulse" />
                      <div className="w-12 h-3 rounded bg-muted animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Shortcuts HUD Skeleton - directly under workspaces */}
            <div className="p-3 rounded-xl border border-border bg-card shadow-2xs flex items-center justify-between">
              <div className="w-32 h-3 rounded bg-muted animate-pulse" />
              <div className="w-48 h-3 rounded bg-muted animate-pulse hidden sm:block" />
            </div>
          </div>

          {/* Right Column (35% / 4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* Portfolio Matrix Skeleton with Profile Row below */}
            <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="w-28 h-3.5 rounded bg-muted animate-pulse" />
                <div className="w-10 h-4 rounded bg-muted animate-pulse" />
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="p-2.5 rounded-lg border border-border/70 bg-muted/30 flex flex-col gap-1.5">
                    <div className="w-14 h-2.5 rounded bg-muted animate-pulse" />
                    <div className="w-10 h-5 rounded bg-muted animate-pulse" />
                    <div className="w-16 h-2 rounded bg-muted animate-pulse" />
                  </div>
                ))}
              </div>
              {/* Profile row skeleton */}
              <div className="border-t border-border pt-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-muted animate-pulse shrink-0" />
                  <div className="flex flex-col gap-1.5">
                    <div className="w-24 h-3.5 rounded bg-muted animate-pulse" />
                    <div className="w-36 h-3 rounded bg-muted animate-pulse" />
                  </div>
                </div>
                <div className="w-12 h-7 rounded-lg bg-muted animate-pulse shrink-0" />
              </div>
            </div>

            {/* Pending Invitations Skeleton */}
            <div className="p-3.5 rounded-xl border border-border bg-card shadow-xs flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-muted animate-pulse shrink-0" />
                <div className="flex flex-col gap-1.5">
                  <div className="w-28 h-3.5 rounded bg-muted animate-pulse" />
                  <div className="w-36 h-2.5 rounded bg-muted animate-pulse" />
                </div>
              </div>
              <div className="w-14 h-3 rounded bg-muted animate-pulse" />
            </div>

            {/* Recent Activity Skeleton */}
            <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="w-28 h-3.5 rounded bg-muted animate-pulse" />
                <div className="w-10 h-3 rounded bg-muted animate-pulse" />
              </div>
              <div className="flex flex-col gap-2">
                <div className="w-full h-12 rounded-lg bg-muted/30 animate-pulse" />
                <div className="w-full h-12 rounded-lg bg-muted/30 animate-pulse" />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
