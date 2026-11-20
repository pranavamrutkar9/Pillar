"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import PillarLogo from "./PillarLogo";
import NotificationCenter from "./NotificationCenter";
import { UserMenu } from "./UserMenu";
import { ThemeToggle } from "./ThemeToggle";
import { CreateWorkspaceModal } from "./CreateWorkspaceModal";
import { PendingInviteRow } from "./PendingInviteRow";
import { 
  Plus, 
  ArrowUpRight, 
  Building2, 
  AlertCircle, 
  RefreshCw, 
  Search, 
  FolderKanban, 
  Mail, 
  Star, 
  LayoutGrid, 
  List, 
  Copy, 
  Check, 
  ExternalLink, 
  FileText, 
  Activity, 
  Users, 
  Layers,
  Shield,
  Clock,
  Sparkles,
  Bell,
  ArrowRight,
  CheckCircle2
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface WorkspaceItem {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  plan?: string;
  timezone?: string;
  createdAt: string;
  owner?: {
    username?: string | null;
    email?: string;
  };
  members?: Array<{
    role: string;
  }>;
  _count?: {
    projects: number;
    members: number;
  };
}

interface PendingInviteItem {
  id: string;
  workspaceId: string;
  token: string;
  role: string;
  expiresAt?: string | null;
  workspace?: {
    name: string;
  } | null;
  sender?: {
    username?: string | null;
    email?: string | null;
  } | null;
}

interface WorkspacesDirectoryProps {
  workspaces: WorkspaceItem[];
  pendingInvites: PendingInviteItem[];
  sessionUser?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  sessionToken?: string;
  error?: string | null;
}

function getWorkspaceInitials(name: string): string {
  if (!name) return "W";
  const parts = name.trim().split(/[\s-_]+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, Math.min(2, name.length)).toUpperCase();
}

function formatCreationDate(dateStr?: string): string {
  if (!dateStr) return "Recently";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  } catch {
    return "Recently";
  }
}

export function WorkspacesDirectory({
  workspaces,
  pendingInvites,
  sessionUser,
  sessionToken,
  error,
}: WorkspacesDirectoryProps) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "owned" | "shared" | "starred">("all");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [recentNotifications, setRecentNotifications] = useState<any[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Fetch recent notifications for sidebar live feed
  useEffect(() => {
    if (!sessionToken) return;
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    fetch(`${apiUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    })
      .then((res) => res.json())
      .then((json) => {
        if (json.success && Array.isArray(json.data)) {
          setRecentNotifications(json.data.slice(0, 3));
        }
      })
      .catch(() => {});
  }, [sessionToken]);

  // Load Starred Workspaces from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("pillar_starred_workspaces");
      if (saved) {
        setStarredIds(JSON.parse(saved));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleStar = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setStarredIds((prev) => {
      const next = prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id];
      try {
        localStorage.setItem("pillar_starred_workspaces", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const copySlug = (slug: string, id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(`/${slug}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Keyboard Shortcuts (⌘K / / for search, C for create workspace)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

      if ((e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key === "k")) && !isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.key === "c" || e.key === "C") && !isInput && !isCreateOpen) {
        e.preventDefault();
        setIsCreateOpen(true);
      } else if (e.key === "Escape" && document.activeElement === searchInputRef.current) {
        searchInputRef.current?.blur();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCreateOpen]);

  // Aggregate Metrics
  const totalProjects = useMemo(() => {
    return workspaces.reduce((acc, ws) => acc + (ws._count?.projects ?? 0), 0);
  }, [workspaces]);

  const ownedCount = useMemo(() => {
    return workspaces.filter((ws) => ws.members?.[0]?.role === "ADMIN").length;
  }, [workspaces]);

  const sharedCount = useMemo(() => {
    return workspaces.filter((ws) => ws.members?.[0]?.role !== "ADMIN").length;
  }, [workspaces]);

  const starredCount = useMemo(() => {
    return workspaces.filter((ws) => starredIds.includes(ws.id)).length;
  }, [workspaces, starredIds]);

  const starredWorkspaces = useMemo(() => {
    return workspaces.filter((ws) => starredIds.includes(ws.id));
  }, [workspaces, starredIds]);

  // Filtered Workspaces
  const filteredWorkspaces = useMemo(() => {
    return workspaces.filter((ws) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || ws.name.toLowerCase().includes(q) || ws.slug.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (activeTab === "owned") return ws.members?.[0]?.role === "ADMIN";
      if (activeTab === "shared") return ws.members?.[0]?.role !== "ADMIN";
      if (activeTab === "starred") return starredIds.includes(ws.id);

      return true;
    });
  }, [workspaces, searchQuery, activeTab, starredIds]);

  return (
    <div className="flex flex-col flex-1 items-center bg-background text-foreground min-h-screen transition-colors">
      {/* Top Application Header */}
      <header className="h-14 w-full border-b border-border px-4 sm:px-6 flex items-center justify-between bg-card/80 backdrop-blur-md sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <PillarLogo
            href="/workspaces"
            size={22}
            textClassName="text-base font-bold tracking-tight text-foreground"
          />
          <span className="text-border select-none">/</span>
          <span className="text-xs font-medium text-muted-foreground">
            Workspaces
          </span>
          <span className="hidden sm:inline-flex text-[11px] font-mono px-2 py-0.5 rounded-full font-semibold border border-border bg-muted text-foreground">
            {workspaces.length} active
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Quick Search Shortcut Trigger */}
          <div
            onClick={() => searchInputRef.current?.focus()}
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-input/40 text-xs text-muted-foreground hover:border-primary/50 hover:bg-input transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 opacity-60" />
            <span>Quick search...</span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold border border-border bg-card text-foreground">
              ⌘K
            </kbd>
          </div>

          <ThemeToggle />
          <NotificationCenter sessionToken={sessionToken} />
          <UserMenu user={sessionUser} />
        </div>
      </header>

      {/* Main Container */}
      <main className="w-full max-w-7xl px-4 sm:px-6 py-8 flex flex-col gap-6 flex-1">
        {/* A. Hero & Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Workspaces
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Select an existing engineering workspace or spin up a new team space.
            </p>
          </div>
          <button
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold shadow-xs cursor-pointer bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            <span>New Workspace</span>
            <kbd className="font-mono text-[10px] px-1 py-0.2 rounded bg-black/20 text-inherit">
              C
            </kbd>
          </button>
        </div>

        {/* Error State Banner */}
        {error && (
          <div className="p-4 rounded-xl border border-destructive/50 bg-destructive/10 text-destructive flex items-center justify-between gap-4 shadow-2xs">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Failed to load workspaces</p>
                <p className="text-xs opacity-80 mt-0.5">{error}</p>
              </div>
            </div>
            <button
              onClick={() => window.location.reload()}
              className="px-3 py-1.5 rounded-lg border border-destructive/50 hover:bg-destructive/20 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* B. Two-Column Dashboard (65% Directory + 35% Context Rail) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT MAIN DIRECTORY (65% / 8 cols) */}
          <section className="lg:col-span-8 flex flex-col gap-4">
            {/* Pending Invitations Alert Banner */}
            {pendingInvites.length > 0 && (
              <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Pending Invitations ({pendingInvites.length})
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground">Action required</span>
                </div>
                <div className="flex flex-col gap-2">
                  {pendingInvites.map((invite) => (
                    <PendingInviteRow key={invite.id} invite={invite} />
                  ))}
                </div>
              </div>
            )}

            {/* Search & Filter Toolbar */}
            <div className="p-3 rounded-xl border border-border bg-card shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              {/* Filter Tabs */}
              <div className="flex items-center gap-1 p-0.5 rounded-lg text-xs font-medium bg-muted">
                <button
                  onClick={() => setActiveTab("all")}
                  className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                    activeTab === "all"
                      ? "font-semibold shadow-2xs bg-card text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All ({workspaces.length})
                </button>
                <button
                  onClick={() => setActiveTab("owned")}
                  className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                    activeTab === "owned"
                      ? "font-semibold shadow-2xs bg-card text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Owned ({ownedCount})
                </button>
                <button
                  onClick={() => setActiveTab("shared")}
                  className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                    activeTab === "shared"
                      ? "font-semibold shadow-2xs bg-card text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Shared ({sharedCount})
                </button>
                <button
                  onClick={() => setActiveTab("starred")}
                  className={`px-3 py-1.5 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                    activeTab === "starred"
                      ? "font-semibold shadow-2xs bg-card text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Star className={`w-3 h-3 ${starredCount > 0 ? "text-amber-500 fill-amber-500" : ""}`} />
                  <span>Starred ({starredCount})</span>
                </button>
              </div>

              {/* Search & View Mode Switcher */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 opacity-50 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter workspaces... (/)"
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-input text-foreground focus:outline-none focus:border-primary transition-all placeholder:text-muted-foreground/60"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      ×
                    </button>
                  )}
                </div>

                <div className="flex items-center border border-border rounded-lg p-0.5 bg-input">
                  <button
                    onClick={() => setViewMode("grid")}
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      viewMode === "grid"
                        ? "shadow-2xs bg-card text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title="Grid View"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setViewMode("table")}
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      viewMode === "table"
                        ? "shadow-2xs bg-card text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title="Table View"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Workspaces Rendering */}
            {filteredWorkspaces.length === 0 ? (
              /* Empty Search Results / Empty Workspace State */
              <div className="p-12 border border-border rounded-xl text-center bg-card flex flex-col items-center justify-center shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-muted border border-border flex items-center justify-center text-primary mb-4">
                  <Building2 className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-foreground">
                  {searchQuery ? "No matching workspaces" : "No workspaces yet"}
                </h3>
                <p className="text-xs text-muted-foreground mt-1.5 max-w-sm leading-relaxed">
                  {searchQuery
                    ? `No workspaces found matching "${searchQuery}". Try clearing your search filter.`
                    : "Create your first workspace to start collaborating on projects, tracking issues, and recording system architecture."}
                </p>
                {searchQuery ? (
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setActiveTab("all");
                    }}
                    className="mt-4 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted text-foreground transition-colors cursor-pointer"
                  >
                    Clear search filter
                  </button>
                ) : (
                  <button
                    onClick={() => setIsCreateOpen(true)}
                    className="mt-6 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create workspace</span>
                  </button>
                )}
              </div>
            ) : viewMode === "grid" ? (
              /* Grid View (2-Column Cards) */
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredWorkspaces.map((ws) => {
                  const role = ws.members?.[0]?.role || "MEMBER";
                  const projectCount = ws._count?.projects ?? 0;
                  const memberCount = ws._count?.members ?? 1;
                  const isStarred = starredIds.includes(ws.id);
                  const isCopied = copiedId === ws.id;

                  return (
                    <div
                      key={ws.id}
                      className="group relative rounded-xl border border-border bg-card p-5 shadow-xs hover:border-primary/60 hover:shadow-md transition-all flex flex-col justify-between min-h-[172px] cursor-pointer"
                    >
                      <Link
                        href={`/workspaces/${ws.id}`}
                        className="absolute inset-0 z-10 rounded-xl"
                        aria-label={`Open workspace ${ws.name}`}
                      />

                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-lg font-bold text-sm flex items-center justify-center font-mono shrink-0 shadow-2xs bg-muted text-primary border border-primary/20 group-hover:scale-105 transition-transform">
                              {getWorkspaceInitials(ws.name)}
                            </div>
                            <div className="min-w-0 flex flex-col">
                              <h3 className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors truncate">
                                {ws.name}
                              </h3>
                              <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground mt-0.5">
                                <span className="truncate">/{ws.slug}</span>
                                <button
                                  onClick={(e) => copySlug(ws.slug, ws.id, e)}
                                  className="relative z-20 opacity-0 group-hover:opacity-100 p-0.5 hover:text-foreground transition-opacity"
                                  title="Copy slug link"
                                >
                                  {isCopied ? (
                                    <Check className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 relative z-20">
                            <button
                              onClick={(e) => toggleStar(ws.id, e)}
                              className="p-1 rounded-md text-muted-foreground hover:text-amber-500 transition-colors"
                              title={isStarred ? "Unstar workspace" : "Star workspace"}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isStarred ? "text-amber-500 fill-amber-500" : "opacity-40 hover:opacity-100"
                                }`}
                              />
                            </button>
                            <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded border border-border uppercase bg-muted text-foreground">
                              {role}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="border-t border-border my-3.5" />
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <div className="flex items-center gap-3">
                            <span className="font-medium text-foreground">
                              {projectCount} {projectCount === 1 ? "project" : "projects"}
                            </span>
                            <span>·</span>
                            <span>
                              {memberCount} {memberCount === 1 ? "member" : "members"}
                            </span>
                          </div>
                          <span className="font-semibold flex items-center gap-0.5 text-primary group-hover:translate-x-0.5 transition-transform">
                            Open →
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Table View (Dense Rows) */
              <div className="border border-border rounded-xl bg-card overflow-hidden shadow-xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/60 text-muted-foreground uppercase font-mono text-[11px]">
                      <th className="py-2.5 px-4 font-semibold">Workspace</th>
                      <th className="py-2.5 px-3 font-semibold">Role</th>
                      <th className="py-2.5 px-3 font-semibold">Projects</th>
                      <th className="py-2.5 px-3 font-semibold">Members</th>
                      <th className="py-2.5 px-3 font-semibold">Created</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredWorkspaces.map((ws) => {
                      const role = ws.members?.[0]?.role || "MEMBER";
                      const projectCount = ws._count?.projects ?? 0;
                      const memberCount = ws._count?.members ?? 1;
                      const isStarred = starredIds.includes(ws.id);

                      return (
                        <tr
                          key={ws.id}
                          className="hover:bg-muted/40 transition-colors group cursor-pointer"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <button
                                onClick={(e) => toggleStar(ws.id, e)}
                                className="text-muted-foreground hover:text-amber-500"
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    isStarred ? "text-amber-500 fill-amber-500" : "opacity-30 hover:opacity-100"
                                  }`}
                                />
                              </button>
                              <div className="w-7 h-7 rounded-md font-bold text-xs flex items-center justify-center font-mono bg-muted text-primary border border-primary/20 shrink-0">
                                {getWorkspaceInitials(ws.name)}
                              </div>
                              <div className="min-w-0">
                                <Link
                                  href={`/workspaces/${ws.id}`}
                                  className="font-semibold text-foreground group-hover:text-primary transition-colors block truncate"
                                >
                                  {ws.name}
                                </Link>
                                <span className="font-mono text-[11px] text-muted-foreground block truncate">
                                  /{ws.slug}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border border-border uppercase bg-muted text-foreground">
                              {role}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-medium text-foreground">
                            {projectCount}
                          </td>
                          <td className="py-3 px-3 text-muted-foreground">
                            {memberCount}
                          </td>
                          <td className="py-3 px-3 text-muted-foreground font-mono text-[11px]">
                            {formatCreationDate(ws.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Link
                              href={`/workspaces/${ws.id}`}
                              className="font-semibold text-primary hover:underline inline-flex items-center gap-1"
                            >
                              <span>Open</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Keyboard Shortcuts HUD - Just below the workspaces */}
            <div className="p-3 rounded-xl border border-border/70 bg-card shadow-2xs text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
              <span className="text-[11px] font-medium text-foreground">
                Showing {filteredWorkspaces.length} of {workspaces.length} workspaces
              </span>
              <div className="flex items-center gap-2 font-mono text-[10px]">
                <span className="px-1.5 py-0.5 rounded border border-border bg-muted text-foreground font-semibold">
                  C
                </span>
                <span>New Workspace</span>
                <span className="text-border">·</span>
                <span className="px-1.5 py-0.5 rounded border border-border bg-muted text-foreground font-semibold">
                  /
                </span>
                <span>Search</span>
                <span className="text-border">·</span>
                <span className="px-1.5 py-0.5 rounded border border-border bg-muted text-foreground font-semibold">
                  ⌘K
                </span>
                <span>Command Menu</span>
              </div>
            </div>
          </section>

          {/* RIGHT CONTEXT SIDEBAR RAIL (35% / 4 cols - Options 1, 2, 3 Combined) */}
          <aside className="lg:col-span-4 flex flex-col gap-4">
            {/* 1. PORTFOLIO & WORKSPACE METRICS (Option 1 & 2) */}
            <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-primary" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Portfolio Overview
                  </h4>
                </div>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border border-border bg-muted text-primary">
                  PRO
                </span>
              </div>

              {/* 2x2 Metric Matrix */}
              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                <div className="p-2.5 rounded-lg border border-border/70 bg-muted/30 flex flex-col">
                  <span className="text-[11px] font-medium text-muted-foreground">Workspaces</span>
                  <span className="text-xl font-bold tracking-tight text-foreground mt-0.5">
                    {workspaces.length}
                  </span>
                  <span className="text-[10px] text-muted-foreground/80 mt-0.5">
                    {ownedCount} owned · {sharedCount} shared
                  </span>
                </div>

                <div className="p-2.5 rounded-lg border border-border/70 bg-muted/30 flex flex-col">
                  <span className="text-[11px] font-medium text-muted-foreground">Total Projects</span>
                  <span className="text-xl font-bold tracking-tight text-foreground mt-0.5">
                    {totalProjects}
                  </span>
                  <span className="text-[10px] text-muted-foreground/80 mt-0.5">
                    Across all workspaces
                  </span>
                </div>

                <div className="p-2.5 rounded-lg border border-border/70 bg-muted/30 flex flex-col">
                  <span className="text-[11px] font-medium text-muted-foreground">Invitations</span>
                  <span className="text-xl font-bold tracking-tight text-foreground mt-0.5 flex items-center gap-1.5">
                    {pendingInvites.length}
                    {pendingInvites.length > 0 && (
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    )}
                  </span>
                  <span className="text-[10px] text-muted-foreground/80 mt-0.5">
                    {pendingInvites.length > 0 ? "Action required" : "All accepted"}
                  </span>
                </div>

                <div className="p-2.5 rounded-lg border border-border/70 bg-muted/30 flex flex-col">
                  <span className="text-[11px] font-medium text-muted-foreground">Team Roles</span>
                  <span className="text-xl font-bold tracking-tight text-foreground mt-0.5">
                    {ownedCount} Admin
                  </span>
                  <span className="text-[10px] text-muted-foreground/80 mt-0.5">
                    {sharedCount} as member
                  </span>
                </div>
              </div>

              {/* Profile Card Section Under the KPIs */}
              <div className="border-t border-border pt-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full font-bold text-sm flex items-center justify-center shrink-0 bg-primary text-primary-foreground shadow-xs overflow-hidden">
                    {sessionUser?.image ? (
                      <img
                        src={sessionUser.image}
                        alt={sessionUser.name || "User"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{(sessionUser?.name || sessionUser?.email || "U")[0].toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h5 className="font-semibold text-xs text-foreground truncate">
                      {sessionUser?.name || sessionUser?.email?.split('@')[0] || "User"}
                    </h5>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {sessionUser?.email || "pranav@pillar.io"}
                    </p>
                  </div>
                </div>

                <Link
                  href="/settings/profile"
                  className="px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors shrink-0 shadow-2xs"
                >
                  View
                </Link>
              </div>
            </div>

            {/* 2. PENDING COLLABORATION & INVITATIONS */}
            {pendingInvites.length > 0 ? (
              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 shadow-xs flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-amber-500" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-500">
                      Pending Invitations ({pendingInvites.length})
                    </h4>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                </div>

                <div className="flex flex-col gap-2">
                  {pendingInvites.map((invite) => (
                    <PendingInviteRow key={invite.id} invite={invite} />
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl border border-border bg-card shadow-xs flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-foreground">Collaboration Ready</div>
                    <div className="text-[11px] text-muted-foreground">No pending team invitations</div>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground">0 pending</span>
              </div>
            )}

            {/* 3. RECENT ACTIVITY & NOTIFICATIONS */}
            <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-primary" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Recent Activity
                  </h4>
                </div>
                <span className="flex items-center gap-1.5 text-[10px] font-medium text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                  Live
                </span>
              </div>

              {recentNotifications.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {recentNotifications.map((notif, idx) => (
                    <div
                      key={notif.id || idx}
                      className="p-2.5 rounded-lg bg-muted/20 border border-border/50 text-xs flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground truncate">
                          {notif.title || "Notification"}
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {notif.createdAt
                            ? formatDistanceToNow(new Date(notif.createdAt), { addSuffix: true })
                            : "recently"}
                        </span>
                      </div>
                      {notif.content && (
                        <p className="text-[11px] text-muted-foreground line-clamp-1">
                          {notif.content}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-1 text-xs text-muted-foreground flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary/60" />
                  <span>All systems up to date · No unread alerts</span>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Create Workspace Modal */}
      <CreateWorkspaceModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
      />
    </div>
  );
}
