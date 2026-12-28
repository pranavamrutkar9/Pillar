"use client";

import React, { useMemo, useState } from "react";
import { Loader2, Plus, Trash2, Users, Info } from "lucide-react";
import {
  addProjectMemberAction,
  ProjectMemberListItem,
  ProjectMemberRole,
  removeProjectMemberAction,
  updateProjectMemberAction,
} from "../../actions/projectMemberActions";
import type { SettingsMemberRecord, SettingsModuleRecord } from "./SettingsShared";

interface ProjectMembersTabProps {
  projectId: string;
  initialMembers: ProjectMemberListItem[];
  workspaceMembers: SettingsMemberRecord[];
  modules: SettingsModuleRecord[];
  canManage: boolean;
  onMembersChange: (members: ProjectMemberListItem[]) => void;
  onNotify: (feedback: { type: "error" | "success"; message: string } | null) => void;
}

function formatDisplayName(user?: {
  name?: string | null;
  username?: string | null;
  email?: string | null;
} | null): string {
  if (!user) return "Unknown user";
  return user.name || user.username || user.email || "Unknown user";
}

function getLeadCandidates(
  members: ProjectMemberListItem[],
  workspaceMembers: SettingsMemberRecord[],
  excludeUserId: string
): Array<{ id: string; label: string }> {
  const map = new Map<string, string>();

  for (const m of members) {
    if (m.userId === excludeUserId) continue;
    map.set(m.userId, formatDisplayName(m.user));
  }

  for (const wm of workspaceMembers) {
    if (wm.role !== "ADMIN" || wm.userId === excludeUserId) continue;
    if (!map.has(wm.userId)) {
      map.set(wm.userId, `${formatDisplayName(wm.user)} (Workspace Admin)`);
    }
  }

  return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
}

export default function ProjectMembersTab({
  projectId,
  initialMembers,
  workspaceMembers,
  modules,
  canManage,
  onMembersChange,
  onNotify,
}: ProjectMembersTabProps) {
  const [newUserId, setNewUserId] = useState("");
  const [newRole, setNewRole] = useState<ProjectMemberRole>("MEMBER");
  const [newModuleId, setNewModuleId] = useState("");
  const [newLeadId, setNewLeadId] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const memberUserIds = useMemo(
    () => new Set(initialMembers.map((m) => m.userId)),
    [initialMembers]
  );

  const availableWorkspaceMembers = useMemo(
    () => workspaceMembers.filter((wm) => !memberUserIds.has(wm.userId)),
    [workspaceMembers, memberUserIds]
  );

  const addLeadCandidates = useMemo(
    () => getLeadCandidates(initialMembers, workspaceMembers, newUserId),
    [initialMembers, workspaceMembers, newUserId]
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !newUserId || isAdding) return;

    setIsAdding(true);
    onNotify(null);
    const result = await addProjectMemberAction(projectId, {
      userId: newUserId,
      role: newRole,
      assignedModuleId: newModuleId || null,
      leadId: newLeadId || null,
    });
    setIsAdding(false);

    if (!result.success) {
      onNotify({ type: "error", message: result.error });
      return;
    }

    onMembersChange([...initialMembers, result.data]);
    setNewUserId("");
    setNewRole("MEMBER");
    setNewModuleId("");
    setNewLeadId("");
    onNotify({
      type: "success",
      message: `${formatDisplayName(result.data.user)} added to the project.`,
    });
  };

  const handleUpdate = async (
    targetUserId: string,
    payload: {
      role?: ProjectMemberRole;
      assignedModuleId?: string | null;
      leadId?: string | null;
    }
  ) => {
    if (!canManage || busyUserId) return;

    setBusyUserId(targetUserId);
    onNotify(null);
    const result = await updateProjectMemberAction(projectId, targetUserId, payload);
    setBusyUserId(null);

    if (!result.success) {
      onNotify({ type: "error", message: result.error });
      return;
    }

    onMembersChange(
      initialMembers.map((m) => (m.userId === targetUserId ? result.data : m))
    );
    onNotify({ type: "success", message: "Member updated." });
  };

  const handleRemove = async (member: ProjectMemberListItem) => {
    if (!canManage || busyUserId) return;

    setBusyUserId(member.userId);
    onNotify(null);
    const result = await removeProjectMemberAction(projectId, member.userId);
    setBusyUserId(null);

    if (!result.success) {
      onNotify({ type: "error", message: result.error });
      return;
    }

    onMembersChange(initialMembers.filter((m) => m.userId !== member.userId));
    onNotify({
      type: "success",
      message: `${formatDisplayName(member.user)} removed from project.`,
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-muted/30 p-3.5 flex items-start gap-2.5 text-xs text-muted-foreground">
        <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <p>Project members can vote on and comment on RFCs and can own modules.</p>
      </div>

      {canManage && (
        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Plus className="w-3.5 h-3.5 text-primary" />
            <span>Add Workspace Member</span>
          </div>

          {availableWorkspaceMembers.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              All workspace members are already listed in this project.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
              <div className="lg:col-span-2">
                <label className="text-[10px] font-mono uppercase text-muted-foreground block mb-1">
                  Member
                </label>
                <select
                  value={newUserId}
                  onChange={(e) => {
                    const nextUserId = e.target.value;
                    setNewUserId(nextUserId);
                    if (newLeadId === nextUserId) setNewLeadId("");
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  disabled={isAdding}
                  required
                >
                  <option value="">Select workspace member...</option>
                  {availableWorkspaceMembers.map((wm) => (
                    <option key={wm.userId} value={wm.userId}>
                      {formatDisplayName(wm.user)}
                      {wm.user?.email ? ` (${wm.user.email})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-muted-foreground block mb-1">
                  Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as ProjectMemberRole)}
                  className="w-full h-9 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  disabled={isAdding}
                >
                  <option value="ADMIN">Admin</option>
                  <option value="MEMBER">Member</option>
                  <option value="VIEWER">Viewer</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-muted-foreground block mb-1">
                  Module
                </label>
                <select
                  value={newModuleId}
                  onChange={(e) => setNewModuleId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  disabled={isAdding}
                >
                  <option value="">Unassigned</option>
                  {modules.map((mod) => (
                    <option key={mod.id} value={mod.id}>
                      {mod.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-muted-foreground block mb-1">
                  Onboarding Lead
                </label>
                <select
                  value={newLeadId}
                  onChange={(e) => setNewLeadId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  disabled={isAdding}
                >
                  <option value="">None</option>
                  {addLeadCandidates.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-5 flex justify-end">
                <button
                  type="submit"
                  disabled={isAdding || !newUserId}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                >
                  {isAdding ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Add Member</span>
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-muted/20">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Users className="w-3.5 h-3.5 text-primary" />
            <span>Project Members ({initialMembers.length})</span>
          </div>
        </div>

        {initialMembers.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No project members found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border text-[10px] font-mono uppercase text-muted-foreground bg-muted/10">
                  <th className="py-2.5 px-4 font-medium">Name</th>
                  <th className="py-2.5 px-3 font-medium">Role</th>
                  <th className="py-2.5 px-3 font-medium">Assigned Module</th>
                  <th className="py-2.5 px-3 font-medium">Lead</th>
                  {canManage && (
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {initialMembers.map((member) => {
                  const isBusy = busyUserId === member.userId;
                  const rowLeadCandidates = getLeadCandidates(
                    initialMembers,
                    workspaceMembers,
                    member.userId
                  );

                  return (
                    <tr key={member.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-foreground">
                          {formatDisplayName(member.user)}
                        </div>
                        {member.user.email && (
                          <div className="text-[11px] text-muted-foreground">
                            {member.user.email}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        {canManage ? (
                          <select
                            aria-label={`Role for ${formatDisplayName(member.user)}`}
                            value={member.role}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleUpdate(member.userId, {
                                role: e.target.value as ProjectMemberRole,
                              })
                            }
                            className="h-8 px-2 rounded-md border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
                          >
                            <option value="ADMIN">Admin</option>
                            <option value="MEMBER">Member</option>
                            <option value="VIEWER">Viewer</option>
                          </select>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded bg-muted border border-border text-[11px] font-mono">
                            {member.role}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        {canManage ? (
                          <select
                            aria-label={`Module for ${formatDisplayName(member.user)}`}
                            value={member.assignedModuleId || ""}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleUpdate(member.userId, {
                                assignedModuleId: e.target.value || null,
                              })
                            }
                            className="h-8 px-2 rounded-md border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 min-w-[140px]"
                          >
                            <option value="">Unassigned</option>
                            {modules.map((mod) => (
                              <option key={mod.id} value={mod.id}>
                                {mod.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-muted-foreground">
                            {member.assignedModule?.name || "Unassigned"}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        {canManage ? (
                          <select
                            aria-label={`Lead for ${formatDisplayName(member.user)}`}
                            value={member.leadId || ""}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleUpdate(member.userId, {
                                leadId: e.target.value || null,
                              })
                            }
                            className="h-8 px-2 rounded-md border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 min-w-[140px]"
                          >
                            <option value="">None</option>
                            {rowLeadCandidates.map((lead) => (
                              <option key={lead.id} value={lead.id}>
                                {lead.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-muted-foreground">
                            {member.lead ? formatDisplayName(member.lead) : "None"}
                          </span>
                        )}
                      </td>

                      {canManage && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemove(member)}
                            aria-label={`Remove ${formatDisplayName(member.user)}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-border text-[11px] font-medium text-red-500 hover:bg-red-500/10 hover:border-red-500/30 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            <span>Remove</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
