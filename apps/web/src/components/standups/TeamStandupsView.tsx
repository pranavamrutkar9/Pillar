"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { format, startOfWeek, endOfWeek, subDays, isToday, isYesterday } from "date-fns";
import PillarLogo from "../PillarLogo";
import NotificationCenter from "../NotificationCenter";
import { UserMenu } from "../UserMenu";
import { ThemeToggle } from "../ThemeToggle";
import GlobalSearch from "../Search/GlobalSearch";
import {
  Users,
  Calendar,
  Sparkles,
  Clock,
  Layers,
  ListChecks,
  FileText,
  CheckCircle2,
  Target,
  AlertTriangle,
  Send,
  ArrowRight,
  Plus,
  Trash2,
  Loader2,
  Check,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";

interface StandupRecord {
  id: string;
  workspaceId: string;
  userId: string;
  date: string;
  yesterday: string[];
  today: string[];
  attention: string[];
  status: "DRAFT" | "POSTED";
  generationStatus?: "PENDING" | "GENERATING" | "GENERATED" | "FAILED";
  postedAt?: string;
  user?: {
    id: string;
    username?: string | null;
    email?: string | null;
    avatarUrl?: string | null;
  };
}

interface TeamStandupsViewProps {
  workspace: {
    id: string;
    name: string;
    slug: string;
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
  sessionUser?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  sessionToken: string;
}

export function TeamStandupsView({
  workspace,
  sessionUser,
  sessionToken,
}: TeamStandupsViewProps) {
  const [todayStandups, setTodayStandups] = useState<StandupRecord[]>([]);
  const [weekStandups, setWeekStandups] = useState<StandupRecord[]>([]);
  const [recentStandups, setRecentStandups] = useState<StandupRecord[]>([]);
  const [draft, setDraft] = useState<StandupRecord | null>(null);
  const [myTodayPosted, setMyTodayPosted] = useState<StandupRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isViewAllOpen, setIsViewAllOpen] = useState(false);
  const [expandedUpdates, setExpandedUpdates] = useState<Record<string, boolean>>({});

  const now = useMemo(() => new Date(), []);
  const todayDateStr = useMemo(() => format(now, "yyyy-MM-dd"), [now]);
  const displayDateStr = useMemo(() => format(now, "'Today,' MMM d, yyyy"), [now]);

  // Week boundary strings
  const weekStartStr = useMemo(() => format(startOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd"), [now]);
  const weekEndStr = useMemo(() => format(endOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd"), [now]);
  const pastMonthStr = useMemo(() => format(subDays(now, 30), "yyyy-MM-dd"), [now]);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

  // Data fetching
  const loadAllStandupData = async () => {
    try {
      setError(null);
      const headers = { Authorization: `Bearer ${sessionToken}` };

      const [todayRes, todayUserRes, weekRes, recentRes] = await Promise.all([
        // 1. All posted today
        fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups?date=${todayDateStr}`, { headers }),
        // 2. Current user's today status (draft or posted)
        fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups/today?date=${todayDateStr}`, { headers }),
        // 3. Standups posted this week
        fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups?startDate=${weekStartStr}&endDate=${weekEndStr}`, { headers }),
        // 4. Recent posted standups (past 30 days, limit 15)
        fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups?startDate=${pastMonthStr}&endDate=${todayDateStr}&limit=15`, { headers }),
      ]);

      if (todayRes.ok) {
        const json = await todayRes.json();
        setTodayStandups(json.data || []);
      }

      if (todayUserRes.ok) {
        const json = await todayUserRes.json();
        const userRec = json.data as StandupRecord | null;
        if (userRec) {
          if (userRec.status === "DRAFT") {
            setDraft(userRec);
            setMyTodayPosted(null);
          } else if (userRec.status === "POSTED") {
            setDraft(null);
            setMyTodayPosted(userRec);
          }
        } else {
          setDraft(null);
          setMyTodayPosted(null);
        }
      }

      if (weekRes.ok) {
        const json = await weekRes.json();
        setWeekStandups(json.data || []);
      }

      if (recentRes.ok) {
        const json = await recentRes.json();
        setRecentStandups(json.data || []);
      }
    } catch (err: any) {
      console.error("Failed to load standup data:", err);
      setError("Failed to fetch standup updates. Please check connection.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllStandupData();
  }, [workspace.id, todayDateStr]);

  // Generate Standup Action
  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ date: todayDateStr }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to generate standup.");
      }

      await loadAllStandupData();
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to generate standup draft. Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  // Save Draft Action
  const handleSaveDraft = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups/${draft.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          yesterday: draft.yesterday || [],
          today: draft.today || [],
          attention: draft.attention || [],
        }),
      });

      if (!res.ok) throw new Error("Failed to save draft.");

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err: any) {
      console.error(err);
      setError("Failed to save draft changes.");
    } finally {
      setSaving(false);
    }
  };

  // Publish Standup Action
  const handlePublish = async () => {
    if (!draft) return;
    setPublishing(true);
    setError(null);
    try {
      // First ensure pending edits are saved
      await fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups/${draft.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          yesterday: draft.yesterday || [],
          today: draft.today || [],
          attention: draft.attention || [],
        }),
      });

      const res = await fetch(`${apiUrl}/api/workspaces/${workspace.id}/standups/${draft.id}/post`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      });

      if (!res.ok) throw new Error("Failed to publish standup.");

      await loadAllStandupData();
    } catch (err: any) {
      console.error(err);
      setError("Failed to publish standup. Please try again.");
    } finally {
      setPublishing(false);
    }
  };

  // Draft editing helpers
  const handleItemChange = (
    section: "yesterday" | "today" | "attention",
    index: number,
    val: string
  ) => {
    if (!draft) return;
    const currentList = [...(draft[section] || [])];
    currentList[index] = val;
    setDraft({ ...draft, [section]: currentList });
  };

  const handleAddItem = (section: "yesterday" | "today" | "attention") => {
    if (!draft) return;
    const currentList = [...(draft[section] || [])];
    currentList.push("");
    setDraft({ ...draft, [section]: currentList });
  };

  const handleRemoveItem = (section: "yesterday" | "today" | "attention", index: number) => {
    if (!draft) return;
    const currentList = [...(draft[section] || [])].filter((_, i) => i !== index);
    setDraft({ ...draft, [section]: currentList });
  };

  const toggleExpand = (id: string) => {
    setExpandedUpdates((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // ==========================================
  // METRICS COMPUTATIONS
  // ==========================================
  const members = workspace.members || [];
  const totalMembers = members.length;
  const updatesPostedToday = todayStandups.length;
  const postedPercentage = totalMembers > 0 ? Math.min(100, Math.round((updatesPostedToday / totalMembers) * 100)) : 0;

  // Pending updates calculation
  const postedUserIds = useMemo(() => new Set(todayStandups.map((s) => s.userId)), [todayStandups]);
  const pendingMembers = useMemo(() => {
    return members.filter((m) => !postedUserIds.has(m.user.id));
  }, [members, postedUserIds]);
  const pendingCount = pendingMembers.length;

  // Standups this week & weekly mini sparkline bars
  const weekTotal = weekStandups.length;
  const weekSparklineBars = useMemo(() => {
    // 7 days of the week: Mon through Sun
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const s of weekStandups) {
      try {
        const d = new Date(s.date);
        const dayIdx = (d.getDay() + 6) % 7; // Convert 0(Sun) to 6, 1(Mon) to 0
        counts[dayIdx]++;
      } catch {}
    }
    const max = Math.max(...counts, 1);
    return counts.map((c) => ({
      count: c,
      heightPercent: Math.max(18, Math.round((c / max) * 100)),
    }));
  }, [weekStandups]);

  // Timestamp formatting for timeline updates
  const formatUpdateTime = (dateOrStr?: string) => {
    if (!dateOrStr) return "Today";
    try {
      const d = new Date(dateOrStr);
      if (isToday(d)) {
        return format(d, "hh:mm a");
      }
      if (isYesterday(d)) {
        return "Yesterday";
      }
      return format(d, "MMM d");
    } catch {
      return "Recently";
    }
  };

  const getInitials = (name?: string | null, email?: string | null) => {
    const raw = name || email || "U";
    return raw.trim().charAt(0).toUpperCase();
  };

  return (
    <div className="flex flex-col flex-1 items-center w-full min-h-screen bg-background text-foreground transition-colors">
      {/* 1. Header with Breadcrumbs & Global Tools */}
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
            <Link
              href={`/workspaces/${workspace.id}`}
              className="text-muted-foreground hover:text-foreground font-medium transition-colors truncate max-w-[140px]"
            >
              {workspace.name || workspace.slug}
            </Link>
            <span className="text-border select-none">/</span>
            <span className="font-semibold text-foreground">
              Standups
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <GlobalSearch workspaceId={workspace.id} sessionToken={sessionToken} />
          <ThemeToggle />
          <NotificationCenter sessionToken={sessionToken} />
          <UserMenu user={sessionUser} />
        </div>
      </header>

      {/* Main Container */}
      <main className="w-full max-w-7xl px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6 flex-1">
        {/* Error Alert */}
        {error && (
          <div className="p-3.5 rounded-xl border border-destructive/40 bg-destructive/10 text-foreground text-xs flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-destructive shrink-0" />
              <span>{error}</span>
            </div>
            <button
              onClick={() => setError(null)}
              className="p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 2. Page Introduction Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {/* Square Icon Container */}
            <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0 shadow-2xs">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground leading-tight">
                Team Standups
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                AI-generated daily async updates from your team.
              </p>
            </div>
          </div>

          {/* Right Action Tools: Date Pill & Generate Button */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-medium text-foreground shadow-2xs select-none">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              <span>{displayDateStr}</span>
            </div>

            <button
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] text-xs font-semibold shadow-xs transition-all disabled:opacity-50 cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating Standup...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Standup</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 3. Metrics Row (4 Cards) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Team Members */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-2xl font-bold font-sans tracking-tight text-foreground block leading-none">
                  {totalMembers}
                </span>
                <span className="text-xs text-muted-foreground font-medium mt-1.5 block">
                  Team Members
                </span>
              </div>
              <div className="w-8 h-8 rounded-lg border border-border bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Card 2: Updates Posted */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-2xl font-bold font-sans tracking-tight text-foreground block leading-none">
                  {updatesPostedToday}
                </span>
                <span className="text-xs text-muted-foreground font-medium mt-1.5 block">
                  Updates Posted
                </span>
                <span className="text-[11px] text-muted-foreground/80 mt-0.5 block">
                  of {totalMembers} members
                </span>
              </div>
              <div className="w-8 h-8 rounded-lg border border-border bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                <Layers className="w-4 h-4" />
              </div>
            </div>

            {/* Progress Bar & Percentage */}
            <div className="flex items-center gap-3 pt-1">
              <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{ width: `${postedPercentage}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-muted-foreground shrink-0 font-medium">
                {postedPercentage}%
              </span>
            </div>
          </div>

          {/* Card 3: Pending Updates */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-2xl font-bold font-sans tracking-tight text-foreground block leading-none">
                  {pendingCount}
                </span>
                <span className="text-xs text-muted-foreground font-medium mt-1.5 block">
                  Pending Updates
                </span>
              </div>
              <div className="w-8 h-8 rounded-lg border border-border bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                <Clock className="w-4 h-4" />
              </div>
            </div>

            {/* Avatar Initials Stack */}
            <div className="flex items-center -space-x-1.5 pt-1">
              {pendingMembers.length === 0 ? (
                <span className="text-[11px] text-emerald-500 font-medium">All updates submitted!</span>
              ) : (
                <>
                  {pendingMembers.slice(0, 3).map((m) => (
                    <div
                      key={m.id}
                      className="w-6 h-6 rounded-full border border-card bg-muted text-foreground flex items-center justify-center text-[10px] font-mono font-bold shadow-2xs"
                      title={m.user.username || m.user.email}
                    >
                      {getInitials(m.user.username, m.user.email)}
                    </div>
                  ))}
                  {pendingMembers.length > 3 && (
                    <div className="w-6 h-6 rounded-full border border-card bg-muted/80 text-muted-foreground flex items-center justify-center text-[9px] font-mono font-bold shadow-2xs">
                      +{pendingMembers.length - 3}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Card 4: Standups This Week */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-2xl font-bold font-sans tracking-tight text-foreground block leading-none">
                  {weekTotal}
                </span>
                <span className="text-xs text-muted-foreground font-medium mt-1.5 block">
                  Standups This Week
                </span>
              </div>
              <div className="w-8 h-8 rounded-lg border border-border bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                <ListChecks className="w-4 h-4" />
              </div>
            </div>

            {/* Sparkline: 7 vertical bars (Mon-Sun) */}
            <div className="flex items-end gap-1.5 h-6 justify-end pt-1">
              {weekSparklineBars.map((bar, i) => (
                <div
                  key={i}
                  className="w-1.5 rounded-full bg-primary/70 transition-all"
                  style={{ height: `${bar.heightPercent}%` }}
                  title={`${bar.count} standups`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 4. Main 2-Column Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Today's Standup Draft (7 cols / ~60%) */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-5 min-h-[460px]">
              <div>
                {/* Draft Card Header */}
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-border">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg border border-border bg-muted/40 flex items-center justify-center text-muted-foreground shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">
                        Today&apos;s Standup Draft
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Review and edit the AI-generated summary before sharing with the team.
                      </p>
                    </div>
                  </div>

                  {draft ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold font-mono uppercase px-2 py-0.5 rounded-full border border-primary/30 bg-primary/10 text-primary shrink-0 shadow-2xs">
                      <Sparkles className="w-3 h-3" />
                      <span>AI Draft</span>
                    </span>
                  ) : myTodayPosted ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold font-mono uppercase px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 shrink-0 shadow-2xs">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Published</span>
                    </span>
                  ) : null}
                </div>

                {/* Draft Body Content */}
                <div className="pt-4 flex flex-col gap-5">
                  {generating ? (
                    <div className="py-20 flex flex-col items-center justify-center text-center gap-3 border border-dashed border-border rounded-xl bg-muted/20">
                      <Loader2 className="w-7 h-7 animate-spin text-primary" />
                      <div>
                        <h3 className="text-xs font-semibold text-foreground">
                          Aggregating commits & tickets...
                        </h3>
                        <p className="text-[11px] text-muted-foreground mt-0.5 max-w-xs">
                          Pillar AI is compiling your recent activity into an automated draft.
                        </p>
                      </div>
                    </div>
                  ) : draft ? (
                    <div className="flex flex-col gap-5">
                      {/* Section 1: Accomplished Yesterday */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          <h3 className="text-xs font-semibold text-foreground">
                            Accomplished Yesterday
                          </h3>
                        </div>

                        <div className="pl-6 flex flex-col gap-1.5">
                          {(draft.yesterday || []).map((item, idx) => (
                            <div key={idx} className="flex items-center gap-2 group">
                              <span className="text-muted-foreground text-xs select-none">•</span>
                              <input
                                type="text"
                                value={item}
                                onChange={(e) => handleItemChange("yesterday", idx, e.target.value)}
                                className="flex-1 bg-transparent text-xs text-foreground outline-none border-b border-transparent focus:border-border py-0.5 transition-colors"
                                placeholder="What did you accomplish?"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveItem("yesterday", idx)}
                                className="opacity-0 group-hover:opacity-100 p-0.5 text-muted-foreground hover:text-rose-500 transition-opacity cursor-pointer"
                                title="Remove item"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}

                          <button
                            type="button"
                            onClick={() => handleAddItem("yesterday")}
                            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground mt-1 self-start transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add bullet point</span>
                          </button>
                        </div>
                      </div>

                      <div className="border-t border-border/60" />

                      {/* Section 2: Priorities for Today */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <Target className="w-4 h-4 text-primary shrink-0" />
                          <h3 className="text-xs font-semibold text-foreground">
                            Priorities for Today
                          </h3>
                        </div>

                        <div className="pl-6 flex flex-col gap-1.5">
                          {(draft.today || []).map((item, idx) => (
                            <div key={idx} className="flex items-center gap-2 group">
                              <span className="text-muted-foreground text-xs select-none">•</span>
                              <input
                                type="text"
                                value={item}
                                onChange={(e) => handleItemChange("today", idx, e.target.value)}
                                className="flex-1 bg-transparent text-xs text-foreground outline-none border-b border-transparent focus:border-border py-0.5 transition-colors"
                                placeholder="What are your priorities today?"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveItem("today", idx)}
                                className="opacity-0 group-hover:opacity-100 p-0.5 text-muted-foreground hover:text-rose-500 transition-opacity cursor-pointer"
                                title="Remove item"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}

                          <button
                            type="button"
                            onClick={() => handleAddItem("today")}
                            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground mt-1 self-start transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add bullet point</span>
                          </button>
                        </div>
                      </div>

                      <div className="border-t border-border/60" />

                      {/* Section 3: Blockers */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                          <h3 className="text-xs font-semibold text-foreground">
                            Blockers
                          </h3>
                        </div>

                        <div className="pl-6 flex flex-col gap-1.5">
                          {(draft.attention || []).length === 0 ? (
                            <div className="flex items-center justify-between text-xs text-muted-foreground italic py-1">
                              <span>• None at the moment.</span>
                              <button
                                type="button"
                                onClick={() => handleAddItem("attention")}
                                className="not-italic text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add blocker</span>
                              </button>
                            </div>
                          ) : (
                            <>
                              {draft.attention.map((item, idx) => (
                                <div key={idx} className="flex items-center gap-2 group">
                                  <span className="text-amber-500 text-xs select-none">•</span>
                                  <input
                                    type="text"
                                    value={item}
                                    onChange={(e) => handleItemChange("attention", idx, e.target.value)}
                                    className="flex-1 bg-transparent text-xs text-foreground outline-none border-b border-transparent focus:border-border py-0.5 transition-colors"
                                    placeholder="Describe any blocker..."
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveItem("attention", idx)}
                                    className="opacity-0 group-hover:opacity-100 p-0.5 text-muted-foreground hover:text-rose-500 transition-opacity cursor-pointer"
                                    title="Remove blocker"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}

                              <button
                                type="button"
                                onClick={() => handleAddItem("attention")}
                                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground mt-1 self-start transition-colors cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add blocker</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : myTodayPosted ? (
                    <div className="flex flex-col gap-4 py-3">
                      <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-500 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          <span className="text-xs font-semibold">
                            You have posted your standup for today!
                          </span>
                        </div>
                        <span className="text-[11px] font-mono">
                          {formatUpdateTime(myTodayPosted.postedAt)}
                        </span>
                      </div>

                      <div className="flex flex-col gap-3 text-xs leading-relaxed pl-1 pt-1">
                        {myTodayPosted.yesterday?.length > 0 && (
                          <div>
                            <span className="font-semibold text-muted-foreground text-[11px] uppercase font-mono block mb-1">
                              Accomplished Yesterday:
                            </span>
                            <ul className="list-disc pl-5 space-y-0.5 text-foreground">
                              {myTodayPosted.yesterday.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {myTodayPosted.today?.length > 0 && (
                          <div>
                            <span className="font-semibold text-muted-foreground text-[11px] uppercase font-mono block mb-1">
                              Priorities for Today:
                            </span>
                            <ul className="list-disc pl-5 space-y-0.5 text-foreground">
                              {myTodayPosted.today.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {myTodayPosted.attention?.length > 0 && (
                          <div>
                            <span className="font-semibold text-amber-500 text-[11px] uppercase font-mono block mb-1">
                              Blockers:
                            </span>
                            <ul className="list-disc pl-5 space-y-0.5 text-amber-400">
                              {myTodayPosted.attention.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-16 flex flex-col items-center justify-center text-center gap-3 border border-dashed border-border rounded-xl bg-muted/20">
                      <div className="w-9 h-9 rounded-xl border border-border bg-card flex items-center justify-center text-muted-foreground shadow-2xs">
                        <Sparkles className="w-4 h-4 text-primary" />
                      </div>
                      <div>
                        <h3 className="text-xs font-semibold text-foreground">
                          No standup draft generated yet today
                        </h3>
                        <p className="text-[11px] text-muted-foreground mt-0.5 max-w-sm leading-relaxed">
                          Click &quot;Generate Standup&quot; above to compile your recent ticket updates, PR
                          reviews, and comments into an automated draft.
                        </p>
                      </div>
                      <button
                        onClick={handleGenerate}
                        disabled={generating}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] text-xs font-semibold shadow-xs transition-all cursor-pointer mt-1"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Generate Standup</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Draft Footer Actions */}
              {draft && (
                <div className="flex items-center justify-between pt-4 border-t border-border">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                    <span className="px-1.5 py-0.5 rounded border border-border bg-muted/40 text-[10px] font-semibold">
                      M↓
                    </span>
                    <span>Markdown supported</span>
                    {saveSuccess && (
                      <span className="text-emerald-500 ml-2 font-sans font-medium flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        <span>Saved</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      disabled={saving || publishing}
                      className="px-3.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save Draft"}
                    </button>

                    <button
                      type="button"
                      onClick={handlePublish}
                      disabled={saving || publishing}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                    >
                      {publishing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Publishing...</span>
                        </>
                      ) : (
                        <>
                          <span>Publish Standup</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: Recent Team Updates (5 cols / ~40%) */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-xs flex flex-col gap-4">
              {/* Card Header */}
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <h2 className="text-sm font-semibold text-foreground">
                    Recent Team Updates
                  </h2>
                </div>

                <button
                  onClick={() => setIsViewAllOpen(true)}
                  className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              {/* Timeline Feed */}
              {recentStandups.length === 0 ? (
                <div className="py-14 text-center text-xs text-muted-foreground flex flex-col items-center justify-center border border-dashed border-border rounded-lg bg-muted/20">
                  <Clock className="w-6 h-6 text-muted-foreground/60 mb-1.5" />
                  <p className="font-medium text-foreground">No updates posted yet today.</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 max-w-xs">
                    As team members publish their standups, their daily updates will appear here.
                  </p>
                </div>
              ) : (
                <div className="relative pl-6 flex flex-col gap-5 py-2">
                  {/* Vertical connecting line */}
                  <div className="absolute left-[9px] top-3 bottom-3 w-px bg-border/80" />

                  {recentStandups.slice(0, 5).map((s) => {
                    const isExpanded = !!expandedUpdates[s.id];
                    const firstItem =
                      s.today?.[0] || s.yesterday?.[0] || s.attention?.[0] || "Update posted.";

                    return (
                      <div key={s.id} className="relative flex flex-col gap-2">
                        {/* Dot on timeline */}
                        <div className="absolute -left-[19px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary ring-4 ring-card" />

                        <div className="p-3.5 rounded-xl border border-border/80 bg-muted/20 hover:border-primary/40 transition-colors flex flex-col gap-2.5">
                          {/* Member info & timestamp */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {s.user?.avatarUrl ? (
                                <img
                                  src={s.user.avatarUrl}
                                  alt=""
                                  className="w-7 h-7 rounded-full border border-border object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-primary/20 text-primary border border-primary/30 flex items-center justify-center text-xs font-mono font-bold shrink-0">
                                  {getInitials(s.user?.username, s.user?.email)}
                                </div>
                              )}
                              <span className="text-xs font-semibold text-foreground truncate">
                                {s.user?.username || s.user?.email || "Team Member"}
                              </span>
                            </div>

                            <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                              {formatUpdateTime(s.postedAt || s.date)}
                            </span>
                          </div>

                          {/* Summary text */}
                          <p className="text-xs text-muted-foreground leading-relaxed pl-0.5">
                            {firstItem}
                          </p>

                          {/* Expandable details toggle if multiple items */}
                          {((s.yesterday?.length || 0) + (s.today?.length || 0) + (s.attention?.length || 0) > 1) && (
                            <div>
                              <button
                                type="button"
                                onClick={() => toggleExpand(s.id)}
                                className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer pt-1"
                              >
                                <span>{isExpanded ? "Show less" : "View full standup"}</span>
                                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>

                              {isExpanded && (
                                <div className="mt-2.5 pt-2.5 border-t border-border/60 flex flex-col gap-2 text-xs">
                                  {s.yesterday?.length > 0 && (
                                    <div>
                                      <span className="text-[10px] font-mono uppercase text-muted-foreground block font-semibold mb-0.5">
                                        Yesterday:
                                      </span>
                                      <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                                        {s.yesterday.map((item, i) => (
                                          <li key={i}>{item}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {s.today?.length > 0 && (
                                    <div>
                                      <span className="text-[10px] font-mono uppercase text-muted-foreground block font-semibold mb-0.5">
                                        Today:
                                      </span>
                                      <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                                        {s.today.map((item, i) => (
                                          <li key={i}>{item}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {s.attention?.length > 0 && (
                                    <div>
                                      <span className="text-[10px] font-mono uppercase text-amber-500 block font-semibold mb-0.5">
                                        Blockers:
                                      </span>
                                      <ul className="list-disc pl-4 space-y-0.5 text-amber-400">
                                        {s.attention.map((item, i) => (
                                          <li key={i}>{item}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* 5. View All Team Updates Modal */}
      {isViewAllOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in-0 duration-150">
          <div className="w-full max-w-2xl bg-card border border-border rounded-xl shadow-xl flex flex-col max-h-[85vh] overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 border-b border-border bg-muted/20">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Team Standup Updates History
                </h3>
              </div>
              <button
                onClick={() => setIsViewAllOpen(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto divide-y divide-border/60 flex flex-col gap-4">
              {recentStandups.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  No standup updates recorded yet.
                </div>
              ) : (
                recentStandups.map((s) => (
                  <div key={s.id} className="pt-4 first:pt-0 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        {s.user?.avatarUrl ? (
                          <img
                            src={s.user.avatarUrl}
                            alt=""
                            className="w-7 h-7 rounded-full border border-border object-cover"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-primary/20 text-primary border border-primary/30 flex items-center justify-center text-xs font-mono font-bold">
                            {getInitials(s.user?.username, s.user?.email)}
                          </div>
                        )}
                        <span className="text-xs font-semibold text-foreground">
                          {s.user?.username || s.user?.email || "Team Member"}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground">
                        {formatUpdateTime(s.postedAt || s.date)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-muted/20 p-3 rounded-lg border border-border/60">
                      <div>
                        <span className="text-[10px] font-mono uppercase text-muted-foreground font-semibold block mb-1">
                          Yesterday
                        </span>
                        <ul className="list-disc pl-3.5 space-y-0.5 text-muted-foreground">
                          {s.yesterday?.length > 0 ? (
                            s.yesterday.map((item, i) => <li key={i}>{item}</li>)
                          ) : (
                            <li className="italic text-muted-foreground/60">None</li>
                          )}
                        </ul>
                      </div>

                      <div>
                        <span className="text-[10px] font-mono uppercase text-muted-foreground font-semibold block mb-1">
                          Today
                        </span>
                        <ul className="list-disc pl-3.5 space-y-0.5 text-muted-foreground">
                          {s.today?.length > 0 ? (
                            s.today.map((item, i) => <li key={i}>{item}</li>)
                          ) : (
                            <li className="italic text-muted-foreground/60">None</li>
                          )}
                        </ul>
                      </div>

                      <div>
                        <span className="text-[10px] font-mono uppercase text-amber-500 font-semibold block mb-1">
                          Blockers
                        </span>
                        <ul className="list-disc pl-3.5 space-y-0.5 text-amber-400">
                          {s.attention?.length > 0 ? (
                            s.attention.map((item, i) => <li key={i}>{item}</li>)
                          ) : (
                            <li className="italic text-muted-foreground/60">None</li>
                          )}
                        </ul>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-border bg-card/60 flex justify-end">
              <button
                onClick={() => setIsViewAllOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors cursor-pointer shadow-2xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
