"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Compass, X } from "lucide-react";
import { dismissBrief } from "../../actions/onboardingActions";

interface Day0BriefBannerProps {
  projectId: string;
}

export default function Day0BriefBanner({ projectId }: Day0BriefBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  if (dismissed) return null;

  const handleDismiss = async () => {
    if (busy) return;
    setBusy(true);
    const res = await dismissBrief(projectId);
    setBusy(false);
    if (res.success) {
      setDismissed(true);
    }
  };

  return (
    <div className="mb-3 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <Compass className="w-4 h-4 text-primary shrink-0" />
        <span className="text-xs font-medium text-foreground truncate">
          Your Day 0 Brief is ready
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/onboarding`}
          className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-medium hover:opacity-90 transition-opacity"
        >
          View Brief
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          disabled={busy}
          aria-label="Dismiss Day 0 Brief banner"
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 disabled:opacity-50 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
