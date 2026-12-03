"use client";

import React, { useState } from "react";
import { format } from "date-fns";
import { Check, Copy, Lock, Plus, RefreshCw, Share2, ShieldAlert, Trash2 } from "lucide-react";
import {
  createProjectShareAction,
  getProjectSharesAction,
  revokeProjectShareAction,
} from "../../actions/shareActions";
import { SettingsShareRecord } from "./SettingsShared";

interface PublicSharingTabProps {
  workspaceId: string;
  projectId: string;
  shares: SettingsShareRecord[];
  canManageShares: boolean;
  onSharesChange: (next: SettingsShareRecord[]) => void;
  onNotify: (feedback: { type: "error" | "success"; message: string } | null) => void;
}

export default function PublicSharingTab({
  workspaceId,
  projectId,
  shares,
  canManageShares,
  onSharesChange,
  onNotify,
}: PublicSharingTabProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [renderedAt, setRenderedAt] = useState<number>(() => Date.now());

  const getErrorMessage = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  const handleCreateShare = async () => {
    if (!canManageShares || isCreating) return;
    setIsCreating(true);
    onNotify(null);
    try {
      const created = (await createProjectShareAction(
        workspaceId,
        projectId
      )) as SettingsShareRecord;
      onSharesChange([created, ...shares]);
      setRenderedAt(Date.now());
      onNotify({ type: "success", message: "Generated new read-only viewer link." });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to create share link") });
    } finally {
      setIsCreating(false);
    }
  };

  const handleRefresh = async () => {
    if (!canManageShares || isRefreshing) return;
    setIsRefreshing(true);
    onNotify(null);
    try {
      const fresh = (await getProjectSharesAction(workspaceId, projectId)) as SettingsShareRecord[];
      onSharesChange(Array.isArray(fresh) ? fresh : []);
      setRenderedAt(Date.now());
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to refresh share links") });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCopy = async (token: string) => {
    const relativePath = `/projects/${projectId}/issues?viewerToken=${token}`;
    const fullUrl =
      typeof window !== "undefined" ? `${window.location.origin}${relativePath}` : relativePath;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken((curr) => (curr === token ? null : curr)), 2000);
    } catch {
      onNotify({ type: "error", message: "Clipboard access was blocked by the browser." });
    }
  };

  const handleRevoke = async (share: SettingsShareRecord) => {
    setRevokingId(share.id);
    onNotify(null);
    try {
      await revokeProjectShareAction(workspaceId, projectId, share.id);
      onSharesChange(shares.filter((s) => s.id !== share.id));
      setConfirmRevokeId(null);
      onNotify({ type: "success", message: "Revoked public share link." });
    } catch (err) {
      onNotify({ type: "error", message: getErrorMessage(err, "Failed to revoke share link") });
      setConfirmRevokeId(null);
    } finally {
      setRevokingId(null);
    }
  };

  const formatDate = (value?: string | null) => {
    if (!value) return "Never expires";
    try {
      return format(new Date(value), "MMM d, yyyy");
    } catch {
      return "—";
    }
  };

  if (!canManageShares) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-muted-foreground shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">Workspace Admin Required</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Managing public read-only viewer tokens requires Workspace Admin permissions. Contact a
              workspace administrator to view, generate, or revoke external share links.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Create */}
      <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Share2 className="w-4 h-4 text-primary" />
            <span>Public Read-Only Links</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Anyone with an active viewer token can inspect issues, cycles, and docs in read-only mode.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing || isCreating}
            title="Refresh share links"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleCreateShare}
            disabled={isCreating}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isCreating ? "Generating..." : "New Share Link"}</span>
          </button>
        </div>
      </div>

      {/* Share Links Table/List */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {shares.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-xs font-medium text-foreground">No active share links</p>
            <p className="text-xs text-muted-foreground">
              Generate a read-only viewer link when you want external stakeholders to follow progress.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {shares.map((share) => {
              const isConfirming = confirmRevokeId === share.id;
              const isRevoking = revokingId === share.id;
              const isExpired =
                Boolean(share.expiresAt) &&
                new Date(share.expiresAt as string).getTime() < renderedAt;
              const relativeUrl = `/projects/${projectId}/issues?viewerToken=${share.token}`;

              return (
                <div
                  key={share.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/25 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                          isExpired
                            ? "bg-muted text-muted-foreground border-border"
                            : "bg-primary/10 text-primary border-primary/25"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isExpired ? "bg-muted-foreground" : "bg-primary"
                          }`}
                        />
                        {isExpired ? "Expired" : "Active"}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Created {formatDate(share.createdAt)}
                      </span>
                      <span className="text-[11px] text-muted-foreground">•</span>
                      <span className="text-[11px] text-muted-foreground">
                        {share.expiresAt ? `Expires ${formatDate(share.expiresAt)}` : "No expiration"}
                      </span>
                    </div>

                    <p className="text-xs font-mono text-foreground/90 truncate">{relativeUrl}</p>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(share.token)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground transition-colors"
                    >
                      {copiedToken === share.token ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-primary" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>

                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRevoke(share)}
                          disabled={isRevoking}
                          className="px-2.5 py-1.5 rounded-lg bg-destructive text-destructive-foreground text-xs font-medium hover:opacity-90 disabled:opacity-50"
                        >
                          {isRevoking ? "Revoking..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(null)}
                          disabled={isRevoking}
                          className="px-2 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeId(share.id)}
                        disabled={isRevoking}
                        aria-label="Revoke share link"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-start gap-2 px-1 text-[11px] text-muted-foreground">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <span>
          Revoking a token immediately invalidates read-only access for anyone using that URL.
        </span>
      </div>
    </div>
  );
}
