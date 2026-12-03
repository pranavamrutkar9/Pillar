"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowRight,
  FolderKanban,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import ModuleFormDialog, { ModuleRecord } from "./ModuleFormDialog";
import DeleteModuleDialog from "./DeleteModuleDialog";

type SortOption = "created-asc" | "created-desc" | "name-asc" | "updated-desc";

interface ClientModulesPageProps {
  project: { id: string; name?: string; slug?: string };
  initialModules: ModuleRecord[];
  canManage: boolean;
  viewerToken?: string;
}

export default function ClientModulesPage({
  project,
  initialModules,
  canManage,
  viewerToken,
}: ClientModulesPageProps) {
  const router = useRouter();
  const [modules, setModules] = useState<ModuleRecord[]>(initialModules);
  const [prevInitialModules, setPrevInitialModules] = useState<ModuleRecord[]>(initialModules);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("created-asc");

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingModule, setEditingModule] = useState<ModuleRecord | null>(null);
  const [deletingModule, setDeletingModule] = useState<ModuleRecord | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  if (initialModules !== prevInitialModules) {
    setPrevInitialModules(initialModules);
    setModules(initialModules);
  }

  useEffect(() => {
    if (!openMenuId) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId]);

  const viewerSuffix = viewerToken ? `?viewerToken=${encodeURIComponent(viewerToken)}` : "";

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? modules.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.description && m.description.toLowerCase().includes(q))
        )
      : [...modules];

    filtered.sort((a, b) => {
      if (sortBy === "name-asc") {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === "created-desc") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === "updated-desc") {
        return (
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
        );
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    return filtered;
  }, [modules, searchQuery, sortBy]);

  const handleModuleCreated = (newModule: ModuleRecord) => {
    setModules((prev) => [...prev, newModule]);
    router.refresh();
  };

  const handleModuleUpdated = (updatedModule: ModuleRecord) => {
    setModules((prev) =>
      prev.map((m) => (m.id === updatedModule.id ? updatedModule : m))
    );
    router.refresh();
  };

  const handleModuleDeleted = (deletedModuleId: string) => {
    setModules((prev) => prev.filter((m) => m.id !== deletedModuleId));
    router.refresh();
  };

  const formatDate = (value: string | Date | undefined) => {
    if (!value) return null;
    try {
      return format(new Date(value), "MMM d, yyyy");
    } catch {
      return null;
    }
  };

  return (
    <div className="w-full h-full flex flex-col flex-1 min-h-0 gap-3 lg:overflow-hidden">
      {/* Page Heading & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shadow-2xs shrink-0">
            <Layers className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-foreground leading-tight">
              Modules
            </h1>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate sm:whitespace-normal">
              Organize issues by feature or architectural area to keep work focused and easy to navigate.
            </p>
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            <span>New Module</span>
          </button>
        )}
      </div>

      {/* Directory Controls (Search + Sort) */}
      {modules.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2 bg-card border border-border rounded-xl shadow-2xs shrink-0">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search modules by name or description..."
              aria-label="Search modules"
              className="w-full text-xs pl-8 pr-7 py-1.5 rounded-lg border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5">
            <span className="text-[11px] font-mono text-muted-foreground">
              {searchQuery.trim()
                ? `${filteredModules.length} of ${modules.length} modules`
                : `${modules.length} ${modules.length === 1 ? "module" : "modules"}`}
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort modules"
              className="text-xs px-2.5 py-1.5 rounded-lg border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors cursor-pointer"
            >
              <option value="created-asc" className="bg-popover text-popover-foreground">
                Created (Oldest)
              </option>
              <option value="created-desc" className="bg-popover text-popover-foreground">
                Created (Newest)
              </option>
              <option value="name-asc" className="bg-popover text-popover-foreground">
                Name (A–Z)
              </option>
              <option value="updated-desc" className="bg-popover text-popover-foreground">
                Recently Updated
              </option>
            </select>
          </div>
        </div>
      )}

      {/* Scrollable Directory Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-0.5">
        {modules.length === 0 ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center p-8 text-center border border-border rounded-2xl bg-card shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mb-3">
              <FolderKanban className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-semibold text-foreground">No modules created yet</h2>
            <p className="text-xs text-muted-foreground mt-1 max-w-md leading-relaxed">
              Modules group related issues into cohesive architectural areas and feature domains so your team can execute with clear boundaries.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span>Create your first module</span>
              </button>
            )}
          </div>
        ) : filteredModules.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center p-8 text-center border border-border rounded-2xl bg-card shadow-2xs">
            <Search className="w-6 h-6 text-muted-foreground/50 mb-2" />
            <p className="text-sm font-medium text-foreground">No modules match &ldquo;{searchQuery}&rdquo;</p>
            <p className="text-xs text-muted-foreground mt-1">
              Try a different keyword or clear your search filter.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="mt-3 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground transition-colors cursor-pointer"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pb-1">
            {filteredModules.map((mod) => {
              const detailHref = `/projects/${project.id}/modules/${mod.id}${viewerSuffix}`;
              const createdLabel = formatDate(mod.createdAt);
              const updatedLabel = formatDate(mod.updatedAt);
              const isMenuOpen = openMenuId === mod.id;

              return (
                <div
                  key={mod.id}
                  className="bg-card text-card-foreground border border-border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-primary/40 transition-all shadow-2xs group relative"
                >
                  {/* Top Content */}
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <Link
                        href={detailHref}
                        className="flex items-center gap-2 min-w-0 flex-1 group/title"
                      >
                        <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                          <Layers className="w-3.5 h-3.5" />
                        </div>
                        <h2 className="text-sm sm:text-[15px] font-semibold text-foreground group-hover/title:text-primary transition-colors tracking-tight truncate">
                          {mod.name}
                        </h2>
                      </Link>

                      {canManage && (
                        <div
                          className="relative shrink-0"
                          ref={isMenuOpen ? menuContainerRef : undefined}
                        >
                          <button
                            type="button"
                            aria-label={`Actions for ${mod.name}`}
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setOpenMenuId(isMenuOpen ? null : mod.id);
                            }}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              className="absolute right-0 mt-1 w-40 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg py-1 z-20"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(null);
                                  setEditingModule(mod);
                                }}
                                className="w-full px-3 py-1.5 text-left text-xs flex items-center gap-2 hover:bg-muted transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                                <span>Edit module</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(null);
                                  setDeletingModule(mod);
                                }}
                                className="w-full px-3 py-1.5 text-left text-xs text-destructive flex items-center gap-2 hover:bg-destructive/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete module</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <Link href={detailHref} className="block pl-9">
                      {mod.description ? (
                        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {mod.description}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground/70 italic">
                          No description provided.
                        </p>
                      )}
                    </Link>
                  </div>

                  {/* Footer */}
                  <div className="pt-2.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 text-muted-foreground font-mono">
                      {createdLabel && <span>Created {createdLabel}</span>}
                      {updatedLabel && updatedLabel !== createdLabel && (
                        <>
                          <span className="text-border">·</span>
                          <span>Updated {updatedLabel}</span>
                        </>
                      )}
                    </div>

                    <Link
                      href={detailHref}
                      className="inline-flex items-center gap-1 font-medium text-muted-foreground group-hover:text-primary transition-colors ml-auto"
                    >
                      <span>View Issues</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Module Dialog */}
      <ModuleFormDialog
        isOpen={isCreateOpen}
        mode="create"
        projectId={project.id}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={handleModuleCreated}
      />

      {/* Edit Module Dialog */}
      <ModuleFormDialog
        isOpen={Boolean(editingModule)}
        mode="edit"
        projectId={project.id}
        initialModule={editingModule}
        onClose={() => setEditingModule(null)}
        onSuccess={handleModuleUpdated}
      />

      {/* Delete Module Confirmation Dialog */}
      <DeleteModuleDialog
        isOpen={Boolean(deletingModule)}
        projectId={project.id}
        module={deletingModule}
        onClose={() => setDeletingModule(null)}
        onDeleted={handleModuleDeleted}
      />
    </div>
  );
}
