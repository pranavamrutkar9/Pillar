"use client";

import React from "react";
import Link from "next/link";
import { CalendarClock, Compass, Users } from "lucide-react";

export type OnboardingTabId = "brief" | "readiness" | "team";

interface OnboardingTabsShellProps {
  projectId: string;
  activeTab: OnboardingTabId;
  targetUserId?: string;
  showTeamTab: boolean;
  children: React.ReactNode;
}

export default function OnboardingTabsShell({
  projectId,
  activeTab,
  targetUserId,
  showTeamTab,
  children,
}: OnboardingTabsShellProps) {
  const buildTabHref = (tab: OnboardingTabId) => {
    const params = new URLSearchParams();
    params.set("tab", tab);
    if (targetUserId && tab !== "team") params.set("userId", targetUserId);
    return `/projects/${encodeURIComponent(projectId)}/onboarding?${params.toString()}`;
  };

  const tabs: Array<{
    id: OnboardingTabId;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "brief", label: "Day 0 Brief", Icon: Compass },
    { id: "readiness", label: "Day 7 Summary", Icon: CalendarClock },
    ...(showTeamTab ? [{ id: "team" as const, label: "Team", Icon: Users }] : []),
  ];

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 min-w-0">
      <nav
        aria-label="Onboarding sections"
        className="flex items-center gap-1 border-b border-border overflow-x-auto no-scrollbar"
      >
        {tabs.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <Link
              key={id}
              href={buildTabHref(id)}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 -mb-px transition-colors ${
                isActive
                  ? "border-primary text-foreground bg-muted/30 font-semibold"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/20"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? "text-primary" : "text-muted-foreground"}`} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
