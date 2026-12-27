"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, BookOpen } from "lucide-react";

export default function AdrNotFound() {
  const params = useParams<{ projectId?: string }>();
  const backHref = params?.projectId
    ? `/projects/${params.projectId}/adrs`
    : "/workspaces";

  return (
    <div className="w-full max-w-xl mx-auto my-auto py-12">
      <div className="bg-card text-card-foreground border border-border rounded-2xl p-8 text-center shadow-2xs space-y-4">
        <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 text-primary mx-auto flex items-center justify-center">
          <BookOpen className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-base font-semibold text-foreground">
            Architecture Decision Record Not Found
          </h1>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-md mx-auto">
            This ADR does not exist or does not belong to the current project.
          </p>
        </div>
        <div className="pt-2">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-medium text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to ADRs</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
