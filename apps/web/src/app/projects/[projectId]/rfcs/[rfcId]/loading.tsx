export default function RfcDetailLoading() {
  return (
    <div className="w-full max-w-6xl mx-auto space-y-5 pb-12">
      <div className="h-6 w-32 bg-muted rounded animate-pulse" />

      {/* Header Skeleton */}
      <div className="space-y-2 pb-5 border-b border-border/60">
        <div className="h-4 w-20 bg-muted rounded animate-pulse" />
        <div className="h-7 w-2/3 bg-muted rounded animate-pulse" />
        <div className="h-4 w-1/2 bg-muted/60 rounded animate-pulse" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] gap-8">
        <div className="space-y-6">
          {[1, 2, 3].map((sec) => (
            <div key={sec} className="space-y-2">
              <div className="h-5 w-40 bg-muted rounded animate-pulse" />
              <div className="h-20 w-full bg-muted/50 rounded animate-pulse" />
            </div>
          ))}
        </div>
        <div className="space-y-5 lg:border-l lg:border-border/60 lg:pl-6">
          <div className="h-36 bg-card border border-border rounded-xl animate-pulse" />
          <div className="h-28 bg-card border border-border rounded-xl animate-pulse" />
        </div>
      </div>
    </div>
  );
}
