"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import PillarLogo from "../PillarLogo";
import NotificationCenter from "../NotificationCenter";
import { UserMenu } from "../UserMenu";
import { ThemeToggle } from "../ThemeToggle";
import GlobalSearch from "../Search/GlobalSearch";
import { CreateProjectModal } from "./CreateProjectModal";
import { InviteMemberModal } from "./InviteMemberModal";
import {
  Plus,
  Sparkles,
  Clock,
  Layers,
  Disc,
  Play,
  Check,
  Package,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  Users,
  Calendar,
  Activity,
  CheckSquare,
  ListFilter,
  ExternalLink,
  Shield,
  Search,
  Filter,
  BarChart3,
} from "lucide-react";

interface WorkspaceDashboardViewProps {
  initialTab?: string;
  workspace: {
    id: string;
    name: string;
    slug: string;
    ownerId?: string;
    createdAt?: string;
    projects?: Array<{
      id: string;
      name: string;
      slug: string;
      description?: string | null;
      isHackathonMode?: boolean;
    }>;
    members?: Array<{
      id: string;
      role: string;
      user: {
        id: string;
        username?: string | null;
        email: string;
        avatarUrl?: string | null;
      };
    }>;
  };
  dashboard: {
    projectHealth?: Array<{
      projectId: string;
      name: string;
      isHackathonMode?: boolean;
      totalIssues: number;
      doneIssues: number;
      inProgressIssues: number;
      overdue?: boolean;
    }>;
    myTasks?: Array<{
      id: string;
      title: string;
      sequenceId: number;
      project?: {
        name: string;
        slug: string;
      };
      status?: {
        name: string;
        color?: string;
      };
    }>;
    recentActivity?: Array<{
      id: string;
      eventType: string;
      createdAt: string;
      actor?: {
        username?: string | null;
        email?: string | null;
        avatarUrl?: string | null;
      };
      project?: {
        name?: string | null;
      };
    }>;
    upcomingDeadlines?: Array<{
      id: string;
      title: string;
      deadline: string;
      type: "PROJECT" | "ISSUE";
      isHackathonMode?: boolean;
      projectSlug?: string;
      sequenceId?: number;
    }>;
  };
  sessionUser?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  sessionToken?: string;
}

function MiniSparkline({ color }: { color: "purple" | "orange" | "green" }) {
  const bars = [
    { height: "45%" },
    { height: "70%" },
    { height: "35%" },
    { height: "90%" },
    { height: "60%" },
    { height: "100%" },
  ];

  const colorMap = {
    purple: "bg-primary/70",
    orange: "bg-amber-500/70",
    green: "bg-emerald-500/70",
  };

  return (
    <div className="flex items-end gap-1 h-6 w-10 px-1 shrink-0 opacity-70">
      {bars.map((bar, i) => (
        <span
          key={i}
          className={`w-1 rounded-full ${colorMap[color]}`}
          style={{ height: bar.height }}
        />
      ))}
    </div>
  );
}

function getMonogram(name: string): string {
  if (!name) return "W";
  return name.trim().charAt(0).toUpperCase();
}

function formatEventTitle(eventType: string): string {
  if (!eventType) return "Activity recorded";
  return eventType
    .replace(/[._]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatActivityDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "Recently";
  }
}

type TabType = "overview" | "projects" | "activity" | "members";

export function WorkspaceDashboardView({
  workspace,
  dashboard,
  sessionUser,
  sessionToken,
  initialTab,
}: WorkspaceDashboardViewProps) {
  const validTabs: TabType[] = ["overview", "projects", "activity", "members"];
  const defaultTab: TabType =
    initialTab && validTabs.includes(initialTab as TabType)
      ? (initialTab as TabType)
      : "overview";

  const [activeTab, setActiveTab] = useState<TabType>(defaultTab);
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [projectsFilter, setProjectsFilter] = useState("");

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (tab === "overview") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", tab);
      }
      window.history.replaceState({}, "", url.toString());
    }
  };

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab && validTabs.includes(tab as TabType)) {
        setActiveTab(tab as TabType);
      } else {
        setActiveTab("overview");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const projectHealth = dashboard?.projectHealth || [];
  const myTasks = dashboard?.myTasks || [];
  const recentActivity = dashboard?.recentActivity || [];
  const upcomingDeadlines = dashboard?.upcomingDeadlines || [];
  const members = workspace.members || [];

  const projectDescMap = useMemo(() => {
    const map: Record<string, string | null | undefined> = {};
    if (workspace.projects) {
      for (const p of workspace.projects) {
        map[p.id] = p.description;
      }
    }
    return map;
  }, [workspace.projects]);

  // Metrics computation from real projectHealth
  const totalProjects = projectHealth.length;
  const totalIssues = useMemo(() => {
    return projectHealth.reduce((acc, p) => acc + (p.totalIssues || 0), 0);
  }, [projectHealth]);

  const activeIssues = useMemo(() => {
    return projectHealth.reduce((acc, p) => acc + (p.inProgressIssues || 0), 0);
  }, [projectHealth]);

  const doneIssues = useMemo(() => {
    return projectHealth.reduce((acc, p) => acc + (p.doneIssues || 0), 0);
  }, [projectHealth]);

  const filteredProjects = useMemo(() => {
    if (!projectsFilter.trim()) return projectHealth;
    const q = projectsFilter.toLowerCase().trim();
    return projectHealth.filter((p) => p.name.toLowerCase().includes(q));
  }, [projectHealth, projectsFilter]);

  return (
    <div className="flex flex-col flex-1 items-center bg-background text-foreground min-h-screen transition-colors">
      {/* 1. Standard Application Header */}
      <header className="h-14 w-full border-b border-border px-4 sm:px-6 flex items-center justify-between bg-card/80 backdrop-blur-md sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <PillarLogo
            href="/workspaces"
            size={22}
            textClassName="text-base font-bold tracking-tight text-foreground"
          />
          <span className="text-border select-none">/</span>
          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/workspaces"
              className="text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Workspaces
            </Link>
            <span className="text-border select-none">/</span>
            <span className="font-medium text-foreground">
              {workspace.slug || workspace.name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <GlobalSearch workspaceId={workspace.id} sessionToken={sessionToken} />
          <ThemeToggle />
          <NotificationCenter sessionToken={sessionToken} />
          <UserMenu user={sessionUser} />
        </div>
      </header>

      {/* Main Container */}
      <main className="w-full max-w-7xl px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6 flex-1">
        {/* Back to Workspaces Action */}
        <div>
          <Link
            href="/workspaces"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card/60 hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-all group shadow-2xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
            <span>Back to Workspaces</span>
          </Link>
        </div>

        {/* 2. Workspace Identity Section */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {/* Monogram */}
            <div className="w-11 h-11 rounded-xl bg-primary/15 border border-primary/25 text-primary text-xl font-bold flex items-center justify-center font-sans shadow-xs shrink-0 select-none">
              {getMonogram(workspace.name)}
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground leading-tight">
                {workspace.name}
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Workspace overview and activity
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <Link
              href={`/workspaces/${workspace.id}/prd`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors shadow-2xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
              <span>PRD Studio</span>
            </Link>
            <Link
              href={`/workspaces/${workspace.id}/standups`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors shadow-2xs"
            >
              <Clock className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Standups</span>
            </Link>
            <button
              onClick={() => setIsCreateProjectOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] text-xs font-semibold transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
              <span>Create Project</span>
            </button>
          </div>
        </div>

        {/* 3. Workspace Navigation Tabs */}
        <div className="flex items-center gap-6 border-b border-border text-xs">
          <button
            onClick={() => handleTabChange("overview")}
            className={`pb-2.5 transition-all cursor-pointer select-none ${
              activeTab === "overview"
                ? "border-b-2 border-primary text-foreground font-semibold -mb-px"
                : "text-muted-foreground hover:text-foreground font-medium"
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => handleTabChange("projects")}
            className={`pb-2.5 transition-all cursor-pointer select-none ${
              activeTab === "projects"
                ? "border-b-2 border-primary text-foreground font-semibold -mb-px"
                : "text-muted-foreground hover:text-foreground font-medium"
            }`}
          >
            Projects
          </button>
          <button
            onClick={() => handleTabChange("activity")}
            className={`pb-2.5 transition-all cursor-pointer select-none ${
              activeTab === "activity"
                ? "border-b-2 border-primary text-foreground font-semibold -mb-px"
                : "text-muted-foreground hover:text-foreground font-medium"
            }`}
          >
            Activity
          </button>
          <button
            onClick={() => handleTabChange("members")}
            className={`pb-2.5 transition-all cursor-pointer select-none ${
              activeTab === "members"
                ? "border-b-2 border-primary text-foreground font-semibold -mb-px"
                : "text-muted-foreground hover:text-foreground font-medium"
            }`}
          >
            Members
          </button>
        </div>

        {/* 4. Tab Views */}
        {activeTab === "overview" && (
          <div className="flex flex-col gap-6">
            {/* Main 2-Column Dashboard Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT COLUMN: Projects & Assigned + Members (8 cols / 65%) */}
              <div className="lg:col-span-8 flex flex-col gap-6">
                {/* Projects Section */}
                <section className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-foreground">
                        Projects
                      </h2>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-full font-semibold border border-border bg-muted text-foreground">
                        {projectHealth.length}
                      </span>
                    </div>
                    {projectHealth.length > 0 && (
                      <button
                        onClick={() => setIsCreateProjectOpen(true)}
                        className="text-xs text-muted-foreground hover:text-foreground font-medium flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add project</span>
                      </button>
                    )}
                  </div>

                  {projectHealth.length === 0 ? (
                    <div className="py-12 text-center flex flex-col items-center justify-center border border-dashed border-border rounded-lg bg-muted/20">
                      <Layers className="w-8 h-8 text-muted-foreground/60 mb-2" />
                      <p className="text-sm font-medium text-foreground">
                        No projects yet
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 max-w-xs mb-4">
                        Initialize a tracking repository to start breaking down features into issues.
                      </p>
                      <button
                        onClick={() => setIsCreateProjectOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                        <span>Create your first project</span>
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-clip w-full">
                      <table className="w-full table-fixed text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-muted-foreground text-[11px] uppercase tracking-wider">
                            <th className="w-[45%] py-2.5 pr-3 font-medium">Project</th>
                            <th className="w-[12%] py-2.5 px-2 font-medium text-center">Issues</th>
                            <th className="w-[12%] py-2.5 px-2 font-medium text-center">Active</th>
                            <th className="w-[12%] py-2.5 px-2 font-medium text-center">Done</th>
                            <th className="w-[14%] py-2.5 px-2 font-medium text-center">Status</th>
                            <th className="w-[5%] py-2.5 pr-2 text-right"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {projectHealth.map((ph) => (
                            <tr
                              key={ph.projectId}
                              className="group hover:bg-muted/40 transition-colors cursor-pointer"
                              onClick={() => {
                                window.location.href = `/projects/${ph.projectId}/issues`;
                              }}
                            >
                              <td className="py-3 pr-3 overflow-hidden">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-6 h-6 rounded-md border border-border bg-muted/40 flex items-center justify-center text-muted-foreground group-hover:text-primary group-hover:border-primary/40 transition-colors shrink-0">
                                    <Package className="w-3.5 h-3.5" />
                                  </div>
                                  <div className="flex items-center gap-2 min-w-0 truncate">
                                    <span className="font-medium text-foreground group-hover:text-primary transition-colors truncate">
                                      {ph.name}
                                    </span>
                                    {ph.isHackathonMode && (
                                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400 shrink-0">
                                        Crunch
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-2 font-mono text-center text-foreground">
                                {ph.totalIssues}
                              </td>
                              <td className="py-3 px-2 font-mono text-center text-foreground">
                                {ph.inProgressIssues}
                              </td>
                              <td className="py-3 px-2 font-mono text-center text-foreground">
                                {ph.doneIssues}
                              </td>
                              <td className="py-3 px-2 text-center">
                                {ph.overdue ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-medium border border-rose-500/30 bg-rose-500/10 text-rose-400">
                                    Overdue
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-medium border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                                    On Schedule
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-2 text-right">
                                <span className="inline-flex text-muted-foreground group-hover:text-foreground transition-colors">
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Bottom Row: Assigned to Me + Workspace Members */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Assigned to Me */}
                  <section className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <CheckSquare className="w-4 h-4 text-muted-foreground" />
                          <h2 className="text-sm font-semibold text-foreground">
                            Assigned to Me
                          </h2>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full font-semibold border border-border bg-muted text-foreground">
                            {myTasks.length}
                          </span>
                        </div>
                      </div>

                      {myTasks.length === 0 ? (
                        <div className="py-8 text-center text-xs text-muted-foreground">
                          No active tasks assigned to you right now.
                        </div>
                      ) : (
                        <ul className="divide-y divide-border/60 -mx-1">
                          {myTasks.slice(0, 5).map((task) => (
                            <li
                              key={task.id}
                              className="py-2.5 px-1.5 flex items-center justify-between hover:bg-muted/40 rounded-lg transition-colors group cursor-pointer"
                              onClick={() => {
                                const targetUrl = task.project?.slug
                                  ? `/projects/${task.project.slug}/issues`
                                  : `/projects`;
                                window.location.href = targetUrl;
                              }}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      task.status?.color || "#a855f7",
                                  }}
                                  title={task.status?.name || "Active"}
                                />
                                <div className="flex flex-col min-w-0">
                                  <span className="text-xs font-medium text-foreground truncate group-hover:text-primary transition-colors">
                                    {task.title}
                                  </span>
                                  <span className="text-[11px] font-mono text-muted-foreground truncate">
                                    {task.project?.slug}-{task.sequenceId} · {task.project?.name}
                                  </span>
                                </div>
                              </div>
                              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground shrink-0 group-hover:translate-x-0.5 transition-all" />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </section>

                  {/* Workspace Members */}
                  <section className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <Users className="w-4 h-4 text-muted-foreground" />
                          <h2 className="text-sm font-semibold text-foreground">
                            Workspace Members
                          </h2>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full font-semibold border border-border bg-muted text-foreground">
                            {members.length}
                          </span>
                        </div>
                      </div>

                      {members.length === 0 ? (
                        <div className="py-8 text-center text-xs text-muted-foreground">
                          No members in this workspace yet.
                        </div>
                      ) : (
                        <ul className="divide-y divide-border/60 -mx-1">
                          {members.slice(0, 4).map((member) => (
                            <li
                              key={member.id}
                              className="py-2.5 px-1.5 flex items-center justify-between"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                {member.user.avatarUrl ? (
                                  <img
                                    src={member.user.avatarUrl}
                                    alt=""
                                    className="w-7 h-7 rounded-full border border-border object-cover shrink-0"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-full bg-muted border border-border flex items-center justify-center text-xs font-mono font-semibold text-foreground shrink-0">
                                    {(member.user.username || member.user.email || "U")[0].toUpperCase()}
                                  </div>
                                )}
                                <div className="flex flex-col min-w-0">
                                  <span className="text-xs font-medium text-foreground truncate">
                                    {member.user.username || member.user.email}
                                  </span>
                                  <span className="text-[11px] text-muted-foreground truncate">
                                    {member.user.email}
                                  </span>
                                </div>
                              </div>
                              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-border bg-muted text-muted-foreground font-semibold shrink-0">
                                {member.role}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Invite Button Row */}
                    <button
                      onClick={() => setIsInviteOpen(true)}
                      className="border-t border-border mt-3 pt-3 flex items-center justify-between text-xs text-muted-foreground hover:text-foreground cursor-pointer transition-colors w-full group"
                    >
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Plus className="w-3.5 h-3.5" />
                        <span>Invite new member</span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </section>
                </div>
              </div>

              {/* RIGHT COLUMN: Metrics, Upcoming Deadlines & Recent Activity (4 cols / 35%) */}
              <div className="lg:col-span-4 flex flex-col gap-6">
                {/* Workspace Metrics Block (Unified Single Card) */}
                <section className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col gap-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-muted-foreground" />
                      <h2 className="text-sm font-semibold text-foreground">
                        Workspace Metrics
                      </h2>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {/* Metric 1: Total Projects */}
                    <div className="p-3 rounded-lg border border-border/60 bg-muted/20 flex items-center justify-between">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md border border-border bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                          <Layers className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-lg font-bold tracking-tight text-foreground font-sans block leading-none">
                            {totalProjects}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-medium mt-1 block truncate">
                            Projects
                          </span>
                        </div>
                      </div>
                      <MiniSparkline color="purple" />
                    </div>

                    {/* Metric 2: Total Issues */}
                    <div className="p-3 rounded-lg border border-border/60 bg-muted/20 flex items-center justify-between">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md border border-border bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                          <Disc className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-lg font-bold tracking-tight text-foreground font-sans block leading-none">
                            {totalIssues}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-medium mt-1 block truncate">
                            Total Issues
                          </span>
                        </div>
                      </div>
                      <MiniSparkline color="purple" />
                    </div>

                    {/* Metric 3: Active Issues */}
                    <div className="p-3 rounded-lg border border-border/60 bg-muted/20 flex items-center justify-between">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md border border-amber-500/20 bg-amber-500/10 flex items-center justify-center text-amber-500 shrink-0">
                          <Play className="w-3 h-3 fill-amber-500/20" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-lg font-bold tracking-tight text-foreground font-sans block leading-none">
                            {activeIssues}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-medium mt-1 block truncate">
                            Active Issues
                          </span>
                        </div>
                      </div>
                      <MiniSparkline color="orange" />
                    </div>

                    {/* Metric 4: Done */}
                    <div className="p-3 rounded-lg border border-border/60 bg-muted/20 flex items-center justify-between">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md border border-emerald-500/20 bg-emerald-500/10 flex items-center justify-center text-emerald-500 shrink-0">
                          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                        </div>
                        <div className="min-w-0">
                          <span className="text-lg font-bold tracking-tight text-foreground font-sans block leading-none">
                            {doneIssues}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-medium mt-1 block truncate">
                            Done
                          </span>
                        </div>
                      </div>
                      <MiniSparkline color="green" />
                    </div>
                  </div>
                </section>

                {/* Upcoming Deadlines */}
                <section className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Upcoming Deadlines
                    </h2>
                  </div>

                  {upcomingDeadlines.length === 0 ? (
                    <div className="py-6 text-xs text-muted-foreground">
                      No upcoming deadlines scheduled.
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-2.5">
                      {upcomingDeadlines.map((item) => {
                        const daysLeft = Math.ceil(
                          (new Date(item.deadline).getTime() - new Date().getTime()) /
                            (1000 * 3600 * 24)
                        );
                        const isUrgent = daysLeft <= 3;
                        return (
                          <li
                            key={item.id}
                            className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col gap-1.5 hover:border-primary/40 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-foreground truncate">
                                {item.title}
                              </span>
                              {item.type === "PROJECT" && item.isHackathonMode && (
                                <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400 shrink-0">
                                  Crunch
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/60">
                              <span className="text-muted-foreground">
                                {new Date(item.deadline).toLocaleDateString()}
                              </span>
                              <span
                                className={`font-mono ${
                                  isUrgent
                                    ? "text-rose-400 font-semibold"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {daysLeft > 0 ? `${daysLeft}d left` : "Today"}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {/* Recent Activity */}
                <section className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Recent Activity
                    </h2>
                  </div>

                  {recentActivity.length === 0 ? (
                    <div className="py-6 text-xs text-muted-foreground">
                      No recent activity recorded.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      <ul className="relative border-l border-border/80 ml-2.5 pl-4 flex flex-col gap-3.5 py-1">
                        {recentActivity.slice(0, 5).map((event) => (
                          <li key={event.id} className="relative">
                            {/* Dot on vertical timeline */}
                            <div className="absolute -left-[21px] top-1.5 w-2 h-2 rounded-full bg-primary/70 ring-4 ring-card" />
                            <div className="flex flex-col">
                              <span className="text-xs font-medium text-foreground leading-tight">
                                {formatEventTitle(event.eventType)}
                              </span>
                              {event.project?.name && (
                                <span className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                  {event.project.name}
                                </span>
                              )}
                              <span className="text-[10px] text-muted-foreground/80 mt-0.5">
                                {formatActivityDate(event.createdAt)} · {event.actor?.username || event.actor?.email || "System"}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>

                      <button
                        onClick={() => handleTabChange("activity")}
                        className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1 self-start cursor-pointer transition-colors"
                      >
                        <span>View all activity</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* 4C. Tab: Projects Dedicated View */}
        {activeTab === "projects" && (
          <div className="rounded-xl border border-border bg-card p-6 shadow-xs flex flex-col gap-6">
            {/* AI PRD Breakdown Feature Banner */}
            <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border border-primary/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-2xs">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI PRD Studio · The 90-Second Demo</span>
                </div>
                <h3 className="text-sm font-semibold text-foreground mt-1">
                  Turn any PRD or Notion Doc into a complete project backlog
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Gemini creates modules, issues, Fibonacci estimates, and dependency graphs in 1 click.
                </p>
              </div>
              <Link
                href={`/workspaces/${workspace.id}/prd`}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
              >
                <span>Launch PRD Breakdown</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-foreground">All Projects</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Manage repositories, backlogs, and engineering cycles for this workspace.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Filter projects..."
                    value={projectsFilter}
                    onChange={(e) => setProjectsFilter(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-input/40 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary w-48 sm:w-60"
                  />
                </div>
                <button
                  onClick={() => setIsCreateProjectOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shadow-xs shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>New Project</span>
                </button>
              </div>
            </div>

            {filteredProjects.length === 0 ? (
              <div className="py-16 text-center border border-dashed border-border rounded-lg bg-muted/20">
                <Layers className="w-8 h-8 text-muted-foreground/60 mx-auto mb-2" />
                <p className="text-sm font-semibold text-foreground">No projects match your filter</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Try clearing your search query or create a new project.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProjects.map((ph) => (
                  <Link
                    key={ph.projectId}
                    href={`/projects/${ph.projectId}/issues`}
                    className="p-4 rounded-xl border border-border bg-card hover:border-primary/50 hover:shadow-xs transition-all flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg border border-border bg-muted/40 flex items-center justify-center text-muted-foreground group-hover:text-primary transition-colors shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                          <h3 className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors truncate">
                            {ph.name}
                          </h3>
                        </div>
                        {ph.isHackathonMode && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400 shrink-0">
                            Crunch
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-muted-foreground line-clamp-2 mb-3">
                        {projectDescMap[ph.projectId] || "No description provided."}
                      </p>

                      <div className="grid grid-cols-3 gap-2 py-3 border-y border-border text-center">
                        <div>
                          <span className="text-base font-bold font-mono text-foreground block">
                            {ph.totalIssues}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground uppercase">
                            Issues
                          </span>
                        </div>
                        <div>
                          <span className="text-base font-bold font-mono text-amber-500 block">
                            {ph.inProgressIssues}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground uppercase">
                            Active
                          </span>
                        </div>
                        <div>
                          <span className="text-base font-bold font-mono text-emerald-500 block">
                            {ph.doneIssues}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground uppercase">
                            Done
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {ph.overdue ? (
                          <span className="text-rose-400 font-medium">Overdue</span>
                        ) : (
                          <span className="text-emerald-400 font-medium">On Schedule</span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 group-hover:text-foreground font-medium transition-colors">
                        <span>Open Board</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4D. Tab: Activity Dedicated View */}
        {activeTab === "activity" && (
          <div className="rounded-xl border border-border bg-card p-6 shadow-xs flex flex-col gap-4">
            <div>
              <h2 className="text-base font-bold text-foreground">Workspace Activity Feed</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Full chronological audit trail of all project events, issue updates, and member actions.
              </p>
            </div>

            {recentActivity.length === 0 ? (
              <div className="py-16 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg">
                No activity recorded yet in this workspace.
              </div>
            ) : (
              <ul className="relative border-l border-border ml-3 pl-5 flex flex-col gap-4 py-2">
                {recentActivity.map((event) => (
                  <li key={event.id} className="relative">
                    <div className="absolute -left-[25px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary ring-4 ring-card" />
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {formatEventTitle(event.eventType)}
                        </span>
                        {event.project?.name && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded border border-border bg-muted text-foreground">
                            {event.project.name}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground mt-0.5">
                        Triggered by{" "}
                        <strong className="text-foreground font-medium">
                          {event.actor?.username || event.actor?.email || "System"}
                        </strong>{" "}
                        on {formatActivityDate(event.createdAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* 4E. Tab: Members Dedicated View */}
        {activeTab === "members" && (
          <div className="rounded-xl border border-border bg-card p-6 shadow-xs flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-foreground">Workspace Members ({members.length})</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Manage team collaboration permissions, admins, and active contributors.
                </p>
              </div>
              <button
                onClick={() => setIsInviteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shadow-xs self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span>Invite New Member</span>
              </button>
            </div>

            <div className="border border-border rounded-xl overflow-hidden bg-card">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-muted-foreground text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4 font-medium">Member</th>
                    <th className="py-3 px-4 font-medium">Email</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {members.map((member) => (
                    <tr key={member.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {member.user.avatarUrl ? (
                            <img
                              src={member.user.avatarUrl}
                              alt=""
                              className="w-7 h-7 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-muted border border-border flex items-center justify-center text-xs font-mono font-semibold text-foreground">
                              {(member.user.username || member.user.email || "U")[0].toUpperCase()}
                            </div>
                          )}
                          <span className="font-semibold text-foreground">
                            {member.user.username || member.user.email}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground font-mono">
                        {member.user.email}
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-border bg-muted text-muted-foreground font-semibold">
                          {member.role}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <CreateProjectModal
        workspaceId={workspace.id}
        isOpen={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
      />

      <InviteMemberModal
        workspaceId={workspace.id}
        isOpen={isInviteOpen}
        onClose={() => setIsInviteOpen(false)}
      />
    </div>
  );
}
