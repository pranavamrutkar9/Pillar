"use client";

import React, { useState, useMemo } from "react";
import { TrendingDown } from "lucide-react";

export interface BurndownDataPoint {
  day: string | number;
  ideal: number;
  remaining: number;
  completed?: number; // Optional completed points/tasks
}

interface BurndownChartProps {
  data: BurndownDataPoint[];
  width?: number;
  height?: number;
  className?: string;
  title?: string;
  fitContainer?: boolean;
}

export default function BurndownChart({
  data,
  width = 800,
  height = 300,
  className = "",
  title = "Burndown Chart",
  fitContainer = false,
}: BurndownChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);

  const handleMouseMove = (e: React.MouseEvent<SVGGElement>, index: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    // we want position relative to the nearest positioned ancestor (the div wrapping the SVG)
    // we can get the bounding box of the parent div
    const parentRect = e.currentTarget.ownerSVGElement?.parentElement?.getBoundingClientRect();
    if (parentRect) {
      setTooltipPos({
        x: e.clientX - parentRect.left,
        y: e.clientY - parentRect.top
      });
    }
    setHoveredIndex(index);
  };
  if (!data || data.length === 0) return null;

  // Chart layout configuration
  const padding = fitContainer
    ? { top: 14, right: 16, bottom: 24, left: 34 }
    : { top: 20, right: 20, bottom: 30, left: 40 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const maxLabels = width < 550 ? 6 : 10;
  const xLabelStep = data.length > maxLabels ? Math.ceil(data.length / maxLabels) : 1;

  // Calculate scales
  const maxPoints = Math.max(...data.map((d) => Math.max(d.remaining, d.ideal)), 10);
  
  const scaleX = (index: number) => 
    padding.left + (index / (data.length - 1 || 1)) * chartWidth;
    
  const scaleY = (val: number) => 
    padding.top + chartHeight - (val / maxPoints) * chartHeight;

  // Generate paths
  const idealPath = data.map((d, i) => `${i === 0 ? "M" : "L"} ${scaleX(i)} ${scaleY(d.ideal)}`).join(" ");
  const remainingPath = data.map((d, i) => `${i === 0 ? "M" : "L"} ${scaleX(i)} ${scaleY(d.remaining)}`).join(" ");
  
  // Area under the remaining path
  const areaPath = `${remainingPath} L ${scaleX(data.length - 1)} ${scaleY(0)} L ${scaleX(0)} ${scaleY(0)} Z`;

  // Generate Y-axis grid lines (4 intervals)
  const yAxisTicks = Array.from({ length: 5 }).map((_, i) => maxPoints * (i / 4));

  return (
    <div className={`flex flex-col bg-card border border-border rounded-xl overflow-hidden shadow-2xs ${fitContainer ? "h-full min-h-0" : ""} ${className}`}>
      {/* Header */}
      {title && (
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/30 shrink-0">
          <h3 className="font-semibold text-foreground flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-primary" />
            {title}
          </h3>
          <div className="flex items-center gap-4 text-xs font-medium">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
              Remaining
            </span>
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="w-2.5 h-2.5 rounded-full bg-muted border border-border"></span>
              Ideal
            </span>
          </div>
        </div>
      )}

      {/* Chart Area */}
      <div className={`relative w-full group ${fitContainer ? "flex-1 min-h-0 p-2 flex items-center justify-center overflow-hidden" : "overflow-x-auto p-4"}`}>
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className={`${fitContainer ? "w-full h-full max-h-full" : "w-full h-auto min-w-[600px]"} transition-opacity duration-300`}
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.25" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.0" />
            </linearGradient>
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Grid lines & Y-axis labels */}
          {yAxisTicks.map((val, i) => {
            const y = scaleY(val);
            return (
              <g key={i}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                  stroke="currentColor"
                  className="text-border"
                  strokeDasharray="4 4"
                />
                <text
                  x={padding.left - 10}
                  y={y + 4}
                  fontSize="11"
                  fontWeight="500"
                  textAnchor="end"
                  className="fill-muted-foreground"
                >
                  {Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* X-axis labels */}
          {data.map((d, i) => {
            if (xLabelStep > 1 && i !== 0 && i !== data.length - 1 && i % xLabelStep !== 0) {
              return null;
            }
            return (
              <text
                key={i}
                x={scaleX(i)}
                y={height - 6}
                fontSize={fitContainer ? "10" : "11"}
                fontWeight="500"
                textAnchor="middle"
                className="fill-muted-foreground"
              >
                Day {d.day}
              </text>
            );
          })}

          {/* Area fill for remaining path */}
          <path d={areaPath} fill="url(#areaGradient)" className="transition-all duration-500" />

          {/* Ideal Path */}
          <path
            d={idealPath}
            fill="none"
            stroke="currentColor"
            className="text-muted-foreground/50"
            strokeWidth="2"
            strokeDasharray="6 6"
          />

          {/* Remaining Path */}
          <path
            d={remainingPath}
            fill="none"
            stroke="currentColor"
            className="text-primary"
            strokeWidth="3"
            filter="url(#glow)"
            style={{ strokeLinecap: "round", strokeLinejoin: "round" }}
          />

          {/* Interactive Layer & Points */}
          {data.map((d, i) => {
            const x = scaleX(i);
            const yRemaining = scaleY(d.remaining);
            const yIdeal = scaleY(d.ideal);
            const isHovered = hoveredIndex === i;

            return (
              <g
                key={i}
                onMouseMove={(e) => handleMouseMove(e, i)}
                onMouseLeave={() => {
                  setHoveredIndex(null);
                  setTooltipPos(null);
                }}
                className="cursor-crosshair outline-none"
              >
                {/* Hover Guide Line */}
                <line
                  x1={x}
                  y1={padding.top}
                  x2={x}
                  y2={height - padding.bottom}
                  stroke="currentColor"
                  className={`text-border transition-opacity duration-200 ${
                    isHovered ? "opacity-100" : "opacity-0"
                  }`}
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />

                {/* Invisible wider area for easier hovering */}
                <rect
                  x={x - (chartWidth / data.length) / 2}
                  y={padding.top}
                  width={chartWidth / data.length}
                  height={chartHeight}
                  fill="transparent"
                />

                {/* Ideal Point */}
                <circle
                  cx={x}
                  cy={yIdeal}
                  r="4"
                  className="fill-card stroke-muted-foreground transition-all duration-200"
                  strokeWidth="2"
                />

                {/* Remaining Point */}
                <circle
                  cx={x}
                  cy={yRemaining}
                  r={isHovered ? "6" : "4.5"}
                  className="fill-card stroke-primary transition-all duration-200"
                  strokeWidth={isHovered ? "3" : "2"}
                  filter={isHovered ? "url(#glow)" : ""}
                />
              </g>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {hoveredIndex !== null && tooltipPos && (
          <div
            className="absolute z-10 pointer-events-none transition-all duration-75 ease-out flex flex-col bg-popover/95 backdrop-blur-md text-popover-foreground px-3 py-2 rounded-lg shadow-xl text-xs border border-border"
            style={{
              left: `${tooltipPos.x}px`,
              top: `${tooltipPos.y}px`,
              transform: `translate(-50%, calc(-100% - 16px))`,
            }}
          >
            <div className="font-semibold mb-1 text-foreground border-b border-border pb-1">
              Day {data[hoveredIndex].day}
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Remaining:</span>
              <span className="font-bold font-mono text-primary">{data[hoveredIndex].remaining} pts</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Ideal:</span>
              <span className="font-bold font-mono text-foreground">{Math.round(data[hoveredIndex].ideal)} pts</span>
            </div>
            {/* Tooltip caret */}
            <div className="absolute left-1/2 -bottom-1 -translate-x-1/2 w-2 h-2 rotate-45 bg-popover/95 border-r border-b border-border"></div>
          </div>
        )}
      </div>
    </div>
  );
}
