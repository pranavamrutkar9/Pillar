"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Layers, Pencil, Trash2, UserCheck } from "lucide-react";
import { useProjectStore } from "./ProjectStore";
import ClientIssuesPage from "./ClientIssuesPage";
import ModuleFormDialog, { ModuleRecord } from "./ModuleFormDialog";
import DeleteModuleDialog from "./DeleteModuleDialog";
import { assignModuleOwner } from "../actions/profileActions";

interface StatusLike {
  id: string;
  name?: string;
  isDone?: boolean;
}

interface CycleSummary {
  id: string;
  name: string;
}

interface MemberOption {
  userId: string;
  user?: {
    id?: string;
    name?: string | null;
    username?: string | null;
    email?: string | null;
  } | null;
}

interface ClientModuleDetailPageProps {
  initialModule: ModuleRecord;
  cycles: CycleSummary[];
  modules: ModuleRecord[];
  canManage: boolean;
  isProjectAdmin?: boolean;
  viewerToken?: string;
}

export default function ClientModuleDetailPage({
  initialModule,
  cycles,
  modules,
  canManage,
  isProjectAdmin = false,
  viewerToken,
}: ClientModuleDetailPageProps) {
  const router = useRouter();
  const { project, issues } = useProjectStore();
  const [mod, setMod] = useState<ModuleRecord>(initialModule);
  const [prevInitialModule, setPrevInitialModule] = useState<ModuleRecord>(initialModule);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isSavingOwner, setIsSavingOwner] = useState(false);
  const [ownerFeedback, setOwnerFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  if (initialModule !== prevInitialModule) {
    setPrevInitialModule(initialModule);
    setMod(initialModule);
  }

  const viewerSuffix = viewerToken ? `?viewerToken=${encodeURIComponent(viewerToken)}` : "";
  const modulesDirectoryHref = `/projects/${project.id}/modules${viewerSuffix}`;

  const rawStatuses = project?.issueStatuses as StatusLike[] | undefined;
  const resolvedStatuses = useMemo<StatusLike[]>(
    () => rawStatuses || [],
    [rawStatuses]
  );
  const resolvedMembers = project?.workspace?.members || project?.members || [];
  const resolvedLabels = project?.issueLabels || [];

  const stats = useMemo(() => {
    const total = issues.length;
    let done = 0;
    let inProgress = 0;
    let todo = 0;

    for (const issue of issues) {
      const status =
        resolvedStatuses.find((s) => s.id === issue.statusId) ||
        (issue.status as StatusLike | undefined);
      if (
        status?.isDone ||
        (status?.name && /done|complete|shipped/i.test(status.name))
      ) {
        done += 1;
      } else if (
        status?.name &&
        /progress|doing|active|review|testing/i.test(status.name)
      ) {
        inProgress += 1;
      } else {
        todo += 1;
      }
    }

    const percentage = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, inProgress, todo, percentage };
  }, [issues, resolvedStatuses]);

  const projectMembers: MemberOption[] = useMemo(
    () => (Array.isArray(project?.members) ? (project.members as MemberOption[]) : []),
    [project?.members]
  );

  const currentOwnerName = useMemo(() => {
    if (!mod.ownerId) return "Unassigned";
    const match =
      projectMembers.find(
        (m) => m.userId === mod.ownerId || m.user?.id === mod.ownerId
      ) ||
      (Array.isArray(resolvedMembers)
        ? (resolvedMembers as MemberOption[]).find(
            (m) => m.userId === mod.ownerId || m.user?.id === mod.ownerId
          )
        : undefined);

    return (
      mod.owner?.name ??
      mod.owner?.username ??
      match?.user?.name ??
      match?.user?.username ??
      match?.user?.email ??
      "Assigned"
    );
  }, [mod.ownerId, mod.owner, projectMembers, resolvedMembers]);

  const handleOwnerChange = async (nextOwnerId: string) => {
    if (!isProjectAdmin || isSavingOwner) return;
    const normalizedOwnerId = nextOwnerId ? nextOwnerId : null;
    setIsSavingOwner(true);
    setOwnerFeedback(null);
    try {
      const res = await assignModuleOwner(project.id, mod.id, normalizedOwnerId);
      if (!res.success) {
        setOwnerFeedback({ type: "error", message: res.error });
        return;
      }
      setMod((prev) => ({
        ...prev,
        ownerId: res.data.ownerId ?? normalizedOwnerId,
        owner: null,
      }));
      setOwnerFeedback({
        type: "success",
        message: normalizedOwnerId ? "Updated module owner." : "Module unassigned.",
      });
      router.refresh();
    } catch (err: unknown) {
      setOwnerFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to update module owner.",
      });
    } finally {
      setIsSavingOwner(false);
    }
  };

  const handleModuleUpdated = (updated: ModuleRecord) => {
    setMod((prev) => ({ ...prev, ...updated }));
    router.refresh();
  };

  const handleModuleDeleted = () => {
    router.push(modulesDirectoryHref);
    router.refresh();
  };

  return (
    <div className="w-full flex-1 min-h-0 flex flex-col gap-2.5 lg:h-full lg:overflow-hidden">
      {/* Compact Top Navigation + Module Overview Card */}
      <div className="bg-card text-card-foreground border border-border rounded-xl px-4 py-2.5 shadow-2xs shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <Link
              href={modulesDirectoryHref}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-all group shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
              <span>Modules</span>
            </Link>

            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground leading-tight truncate">
                {mod.name}
              </h1>
              {mod.description ? (
                <p
                  className="text-xs text-muted-foreground truncate max-w-2xl mt-0.5"
                  title={mod.description}
                >
                  {mod.description}
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground/70 italic mt-0.5">
                  No description provided.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
            {isProjectAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="module-owner-select"
                  className="text-xs font-medium text-muted-foreground flex items-center gap-1"
                >
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Owner</span>
                </label>
                <select
                  id="module-owner-select"
                  value={mod.ownerId ?? ""}
                  disabled={isSavingOwner}
                  onChange={(e) => handleOwnerChange(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                >
                  <option value="">Unassigned</option>
                  {projectMembers.map((member) => {
                    const memberId = member.user?.id || member.userId;
                    const label =
                      member.user?.name ??
                      member.user?.username ??
                      member.user?.email ??
                      memberId;
                    return (
                      <option key={memberId} value={memberId}>
                        {label}
                      </option>
                    );
                  })}
                </select>
                {ownerFeedback && (
                  <span
                    role="status"
                    className={`text-xs font-medium ${
                      ownerFeedback.type === "success"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-500 dark:text-red-400"
                    }`}
                  >
                    {ownerFeedback.message}
                  </span>
                )}
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-muted/40 text-xs text-muted-foreground">
                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Owner:</span>
                <span className="font-medium text-foreground">{currentOwnerName}</span>
              </div>
            )}

            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted/40 hover:bg-muted text-foreground transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-destructive/30 bg-destructive/10 hover:bg-destructive/20 text-destructive transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Compact Live Issue Statistics & Progress */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 shrink-0">
        <div className="bg-card border border-border rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground font-medium">Total Issues</span>
          <span className="text-base font-bold font-mono text-foreground">{stats.total}</span>
        </div>

        <div className="bg-card border border-border rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground shrink-0" />
            Todo
          </span>
          <span className="text-base font-bold font-mono text-foreground">{stats.todo}</span>
        </div>

        <div className="bg-card border border-border rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
            In Progress
          </span>
          <span className="text-base font-bold font-mono text-foreground">{stats.inProgress}</span>
        </div>

        <div className="bg-card border border-border rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            Done
          </span>
          <span className="text-base font-bold font-mono text-foreground">{stats.done}</span>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-card border border-border rounded-xl px-3 py-2 shadow-2xs flex flex-col justify-center gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground font-medium">Progress</span>
            <span className="font-mono font-bold text-primary">{stats.percentage}%</span>
          </div>
          <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-primary h-1.5 rounded-full transition-all duration-300"
              style={{ width: `${stats.percentage}%` }}
            />
          </div>
        </div>
      </div>

      {/* Issues Board / List (Only independently scrollable region on desktop) */}
      <div className="flex-1 min-h-[420px] lg:min-h-0 flex flex-col overflow-hidden">
        <ClientIssuesPage
          cycles={cycles}
          modules={modules.some((m) => m.id === mod.id) ? modules : [mod, ...modules]}
          statuses={resolvedStatuses}
          members={resolvedMembers}
          labels={resolvedLabels}
          isViewer={!canManage}
          compact
          hideModuleFilter
          hideCycleFilter
          hideInlineCounts
          minimalCards
          emptyStateMode="module"
          defaultModuleId={mod.id}
        />
      </div>

      {/* Edit Module Dialog */}
      <ModuleFormDialog
        isOpen={isEditOpen}
        mode="edit"
        projectId={project.id}
        initialModule={mod}
        onClose={() => setIsEditOpen(false)}
        onSuccess={handleModuleUpdated}
      />

      {/* Delete Module Confirmation Dialog */}
      <DeleteModuleDialog
        isOpen={isDeleteOpen}
        projectId={project.id}
        module={mod}
        onClose={() => setIsDeleteOpen(false)}
        onDeleted={handleModuleDeleted}
      />
    </div>
  );
}
