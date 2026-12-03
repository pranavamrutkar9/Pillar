"use client";

import { format } from "date-fns";
import { History, ArrowRight } from "lucide-react";

export default function ActivityLog({ activities, statuses }: { activities: any[], statuses: any[] }) {
  if (!activities || activities.length === 0) {
    return (
      <div className="bg-card text-card-foreground border border-border rounded-2xl p-5 shadow-xs space-y-4">
        <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          Activity
        </h3>
        <div className="text-muted-foreground text-xs py-6 text-center border border-dashed border-border rounded-xl">
          No activity recorded yet.
        </div>
      </div>
    );
  }

  const renderChanges = (action: string, oldVal: any, newVal: any) => {
    if (action === "created") {
      return <span className="text-muted-foreground">created this issue</span>;
    }
    if (action === "updated") {
      const keys = Object.keys(newVal || {});
      return (
        <span className="space-y-1.5 block mt-0.5">
          <span className="text-muted-foreground">
            updated <span className="font-medium text-foreground">{keys.join(", ")}</span>
          </span>
          {keys.map(k => {
            if (k === 'statusId') {
              const oldS = statuses.find(s => s.id === oldVal[k])?.name || 'Unknown';
              const newS = statuses.find(s => s.id === newVal[k])?.name || 'Unknown';
              return (
                <div key={k} className="inline-flex items-center gap-1.5 text-xs bg-muted border border-border px-2 py-0.5 rounded text-muted-foreground">
                  <span>Status:</span>
                  <span className="font-medium">{oldS}</span>
                  <ArrowRight className="w-3 h-3 text-muted-foreground" />
                  <span className="font-medium text-foreground">{newS}</span>
                </div>
              );
            }
            if (k === 'priority') {
              return (
                <div key={k} className="inline-flex items-center gap-1.5 text-xs bg-muted border border-border px-2 py-0.5 rounded text-muted-foreground">
                  <span>Priority:</span>
                  <span className="font-medium">{oldVal[k]}</span>
                  <ArrowRight className="w-3 h-3 text-muted-foreground" />
                  <span className="font-medium text-foreground">{newVal[k]}</span>
                </div>
              );
            }
            if (k === 'title') {
              return <div key={k} className="text-xs text-muted-foreground">Title updated</div>;
            }
            if (k === 'description') {
              return <div key={k} className="text-xs text-muted-foreground">Description updated</div>;
            }
            return null;
          })}
        </span>
      );
    }
    return <span className="text-muted-foreground">{action}</span>;
  };

  return (
    <div className="bg-card text-card-foreground border border-border rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          Activity Log
        </h3>
      </div>

      <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-[1px] before:bg-border">
        {activities.map((activity: any) => (
          <div key={activity.id} className="relative flex items-start gap-3 text-xs">
            {/* Timeline dot */}
            <div className="absolute -left-6 mt-1 w-2 h-2 rounded-full bg-primary ring-4 ring-card" />
            
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-foreground">
                  {activity.actor?.username || 'Unknown User'}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {format(new Date(activity.createdAt), 'MMM d, h:mm a')}
                </span>
              </div>
              <div className="mt-0.5">
                {renderChanges(activity.action, activity.oldValue, activity.newValue)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
