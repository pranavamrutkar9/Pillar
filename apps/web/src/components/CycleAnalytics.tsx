"use client";

import React from "react";
import { Activity, AlertCircle, PlusCircle, MinusCircle } from "lucide-react";
import BurndownChart from "./BurndownChart";

interface CycleAnalyticsProps {
  summary: any;
  burndown: any[];
  layout?: "horizontal" | "vertical";
}

export default function CycleAnalytics({
  summary,
  burndown,
  layout = "vertical",
}: CycleAnalyticsProps) {
  if (!summary || !burndown || burndown.length === 0) return null;

  const isVertical = layout === "vertical";

  return (
    <div className="bg-card text-card-foreground border border-border rounded-xl overflow-hidden shadow-xs h-full min-h-0 flex flex-col">
      <div className="border-b border-border bg-muted/30 px-4 py-2 flex items-center justify-between shrink-0">
        <h3 className="font-semibold text-xs text-foreground flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-primary" />
          Cycle Analytics
        </h3>
        <div className="flex items-center gap-3 text-[11px] font-medium">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-2 h-2 rounded-full bg-primary" />
            Remaining
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-3 border-t-2 border-dashed border-muted-foreground/70" />
            Ideal
          </span>
        </div>
      </div>

      <div
        className={
          isVertical
            ? "flex-1 min-h-0 p-3 flex flex-col gap-2.5 overflow-y-auto custom-scrollbar"
            : "flex-1 min-h-0 p-2.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch"
        }
      >
        {/* Summary Metrics & Scope Breakdown */}
        <div
          className={
            isVertical
              ? "flex flex-col gap-2.5 shrink-0"
              : "lg:col-span-4 flex flex-col justify-between gap-2 min-h-0"
          }
        >
          <div className="grid grid-cols-2 gap-2 shrink-0">
            <div className="bg-muted/40 px-3 py-2 rounded-lg border border-border flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-mono text-muted-foreground font-medium uppercase">
                Velocity
              </span>
              <span className="text-base font-bold font-mono text-primary">
                {summary.velocity} pts
              </span>
            </div>
            <div className="bg-muted/40 px-3 py-2 rounded-lg border border-border flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-mono text-muted-foreground font-medium uppercase">
                Done
              </span>
              <span className="text-base font-bold font-mono text-foreground">
                {summary.completionRate}%
              </span>
            </div>
          </div>

          <div className="bg-muted/40 rounded-lg px-3 py-2.5 border border-border flex flex-col justify-center">
            <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground mb-2">
              Scope Breakdown
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="flex items-center text-muted-foreground">
                  <AlertCircle className="w-3 h-3 mr-1.5 shrink-0" /> Initial
                </span>
                <span className="font-medium font-mono text-foreground">
                  {summary.initialScopePoints}p
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="flex items-center text-destructive">
                  <PlusCircle className="w-3 h-3 mr-1.5 shrink-0" /> Added
                </span>
                <span className="font-medium font-mono text-destructive">
                  +{summary.addedScopePoints}p
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="flex items-center text-emerald-500">
                  <MinusCircle className="w-3 h-3 mr-1.5 shrink-0" /> Removed
                </span>
                <span className="font-medium font-mono text-emerald-500">
                  -{summary.removedScopePoints}p
                </span>
              </div>

              <div className="flex justify-between items-center font-semibold">
                <span className="text-foreground">Final</span>
                <span className="font-mono text-foreground">
                  {summary.finalScopePoints}p
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Burndown Chart */}
        <div
          className={
            isVertical
              ? "flex-1 min-h-[190px] flex flex-col"
              : "lg:col-span-8 min-h-[150px] lg:min-h-0 h-full flex flex-col"
          }
        >
          <BurndownChart
            data={burndown}
            width={isVertical ? 460 : 760}
            height={isVertical ? 260 : 175}
            title=""
            fitContainer
          />
        </div>
      </div>
    </div>
  );
}
