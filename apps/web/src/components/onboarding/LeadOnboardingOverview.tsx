"use client";

import React from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import type { OnboardingTeamRowDto } from "../../actions/onboardingActions";

interface LeadOnboardingOverviewProps {
  projectId: string;
  members: OnboardingTeamRowDto[];
}

function formatActivityLevel(level: string | null): string {
  switch (level) {
    case "ACTIVE_CONTRIBUTOR":
      return "Active Contributor";
    case "GROWING_ACTIVITY":
      return "Growing Activity";
    case "EARLY_ACTIVITY":
      return "Early Activity";
    case "INSUFFICIENT_EVIDENCE":
      return "Insufficient Evidence";
    default:
      return "Pending";
  }
}

export default function LeadOnboardingOverview({
  projectId,
  members,
}: LeadOnboardingOverviewProps) {
  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 pb-10 min-w-0">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground pb-3 border-b border-border">
        <Users className="w-4 h-4 text-primary shrink-0" />
        <span>Onboarding Team</span>
      </div>

      {members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          No onboarding members assigned right now.
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
          <table className="w-full text-left text-xs min-w-[540px]">
            <thead className="border-b border-border bg-muted/40 text-[10px] font-mono uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Member</th>
                <th className="px-4 py-2.5">Day</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Activity</th>
                <th className="px-4 py-2.5">Coverage</th>
                <th className="px-4 py-2.5 text-right">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {members.map((m) => (
                <tr key={m.userId} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-medium text-foreground">
                    <div>{m.displayName}</div>
                    {m.username && (
                      <div className="text-[11px] font-mono text-muted-foreground">
                        @{m.username}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-muted-foreground">
                    Day {m.dayNumber} of 7
                  </td>
                  <td className="px-4 py-3 font-mono text-muted-foreground">
                    {m.status}
                  </td>
                  <td className="px-4 py-3 text-foreground/90">
                    {formatActivityLevel(m.activityLevel)}
                  </td>
                  <td className="px-4 py-3 font-mono text-muted-foreground">
                    {m.coverageScore === null ? "—" : `${m.coverageScore}%`}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/projects/${encodeURIComponent(projectId)}/onboarding?tab=readiness&userId=${encodeURIComponent(m.userId)}`}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
