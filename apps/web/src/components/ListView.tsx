"use client";

import React from 'react';
import { useProjectStore } from './ProjectStore';
import Link from 'next/link';
import { CheckCircle2, ChevronDown } from 'lucide-react';
import { getStatusDotColor, PriorityIndicator } from './BoardView';

export default function ListView({ issues, hideModuleColumn = false }: { issues: any[], hideModuleColumn?: boolean }) {
  const { project, updateIssueStatusAndPosition, isViewer } = useProjectStore();
  const statuses = project.issueStatuses || [];

  return (
    <div className="w-full h-full flex-1 min-h-0 overflow-y-auto overflow-x-auto border border-border rounded-xl bg-card shadow-2xs custom-scrollbar">
      <table className="w-full text-left text-xs text-muted-foreground border-collapse">
        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[11px] font-medium border-b border-border text-muted-foreground z-10">
          <tr>
            <th className="px-4 py-2.5 font-normal text-xs w-28">Key</th>
            <th className="px-4 py-2.5 font-normal text-xs">Title</th>
            <th className="px-4 py-2.5 font-normal text-xs w-36">Status</th>
            <th className="px-4 py-2.5 font-normal text-xs w-28">Priority</th>
            {!hideModuleColumn && <th className="px-4 py-2.5 font-normal text-xs w-40">Module</th>}
            <th className="px-4 py-2.5 font-normal text-xs w-24">Estimate</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {issues.length === 0 ? (
            <tr>
              <td colSpan={hideModuleColumn ? 5 : 6} className="px-4 py-14 text-center text-muted-foreground">
                <p className="text-xs">No issues match your current filters.</p>
              </td>
            </tr>
          ) : (
            issues.map(issue => {
              const currentStatus = statuses.find((s: any) => s.id === issue.statusId);
              const dotColor = getStatusDotColor(currentStatus?.name || '', currentStatus?.color);
              const isDone = !!(currentStatus?.isDone || (currentStatus?.name && /done|complete|shipped/i.test(currentStatus.name)));

              return (
                <tr 
                  key={issue.id} 
                  className="hover:bg-muted/30 transition-colors group"
                >
                  {/* Key */}
                  <td className="px-4 py-2.5 font-mono text-xs">
                    <div className="flex items-center gap-1.5">
                      {isDone && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      )}
                      <Link 
                        href={`/projects/${project.id}/issues/${issue.sequenceId}`} 
                        className="font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {project.slug}-{issue.sequenceId}
                      </Link>
                    </div>
                  </td>

                  {/* Title */}
                  <td className="px-4 py-2.5">
                    <Link 
                      href={`/projects/${project.id}/issues/${issue.sequenceId}`} 
                      className="font-medium text-xs text-foreground hover:underline hover:text-primary transition-colors block truncate max-w-md lg:max-w-xl"
                    >
                      {issue.title}
                    </Link>
                  </td>

                  {/* Status Dropdown */}
                  <td className="px-4 py-2.5">
                    <div className="relative inline-flex items-center">
                      <span 
                        className="w-1.5 h-1.5 rounded-full shrink-0 absolute left-2.5 pointer-events-none" 
                        style={{ backgroundColor: dotColor }} 
                      />
                      <select 
                        value={issue.statusId}
                        disabled={isViewer}
                        onChange={(e) => updateIssueStatusAndPosition(issue.id, e.target.value, issue.position || 0)}
                        className={`pl-5 pr-6 py-1 text-xs font-medium rounded-md bg-muted/70 border border-border text-foreground hover:border-primary/40 appearance-none focus:outline-none focus:ring-1 focus:ring-ring transition-colors ${isViewer ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
                      >
                        {statuses.map((s: any) => (
                          <option key={s.id} value={s.id} className="bg-popover text-popover-foreground">
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3 h-3 text-muted-foreground absolute right-1.5 pointer-events-none" />
                    </div>
                  </td>

                  {/* Priority */}
                  <td className="px-4 py-2.5">
                    <PriorityIndicator priority={issue.priority} />
                  </td>

                  {/* Module */}
                  {!hideModuleColumn && (
                    <td className="px-4 py-2.5">
                      {issue.module ? (
                        <span 
                          className="text-[11px] font-medium text-foreground/90 bg-muted/70 border border-border px-2 py-0.5 rounded-md truncate max-w-[130px] inline-block" 
                          title={issue.module.name}
                        >
                          {issue.module.name}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-xs">-</span>
                      )}
                    </td>
                  )}

                  {/* Estimate */}
                  <td className="px-4 py-2.5">
                    {issue.estimate !== null && issue.estimate !== undefined ? (
                      <span className="font-mono text-[11px] text-muted-foreground bg-muted/70 px-1.5 py-0.5 rounded border border-border">
                        {issue.estimate}p
                      </span>
                    ) : (
                      <span className="text-muted-foreground text-xs">-</span>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
