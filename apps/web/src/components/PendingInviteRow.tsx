"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { acceptInviteAction } from "@/actions/workspaceActions";
import { Loader2 } from "lucide-react";

interface PendingInviteRowProps {
  invite: {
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
  };
}

function getWorkspaceInitials(name: string): string {
  if (!name) return "W";
  const parts = name.trim().split(/[\s-_]+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, Math.min(2, name.length)).toUpperCase();
}

function getExpiryNotice(expiresAt?: string | null): string {
  if (!expiresAt) return "Active invite";
  try {
    const diff = new Date(expiresAt).getTime() - Date.now();
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    if (days <= 0) return "Expires today";
    if (days === 1) return "Expires in 1 day";
    return `Expires in ${days} days`;
  } catch {
    return "Active invite";
  }
}

export function PendingInviteRow({ invite }: PendingInviteRowProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const handleAccept = async () => {
    setLoading(true);
    setError("");

    try {
      await acceptInviteAction(invite.token);
      router.refresh();
    } catch (err: any) {
      setError(err.message || "Failed to accept invite");
      setLoading(false);
    }
  };

  const wsName = invite.workspace?.name || "Workspace";
  const inviter = invite.sender?.username || invite.sender?.email || "Team member";
  const roleName = invite.role ? invite.role.toLowerCase() : "member";
  const expiryNotice = getExpiryNotice(invite.expiresAt);

  return (
    <div className="p-3 sm:p-3.5 rounded-xl border border-border bg-card hover:bg-muted/40 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg border border-primary/20 bg-muted text-primary flex items-center justify-center font-mono font-bold text-xs shrink-0 shadow-2xs">
          {getWorkspaceInitials(wsName)}
        </div>
        <div className="min-w-0 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-xs">
          <span className="font-semibold text-foreground truncate">
            {wsName}
          </span>
          <span className="hidden sm:inline text-muted-foreground/60">·</span>
          <span className="text-muted-foreground truncate">
            Invited by <strong className="font-semibold text-foreground">{inviter}</strong>
          </span>
          <span className="hidden sm:inline text-muted-foreground/60">·</span>
          <span className="inline-block px-1.5 py-0.2 rounded text-[10px] font-mono uppercase bg-muted text-foreground border border-border">
            {roleName}
          </span>
          {expiryNotice && (
            <>
              <span className="hidden sm:inline text-muted-foreground/60">·</span>
              <span className="text-muted-foreground font-mono text-[11px]">{expiryNotice}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
        {error && <span className="text-destructive text-xs">{error}</span>}
        <button
          onClick={handleAccept}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary hover:opacity-90 text-primary-foreground transition-all shadow-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Joining...</span>
            </>
          ) : (
            <span>Accept invitation</span>
          )}
        </button>
      </div>
    </div>
  );
}
