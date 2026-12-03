"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";

export default function RfcNotFound() {
  const params = useParams<{ projectId?: string }>();
  const backHref = params?.projectId
    ? `/projects/${params.projectId}/rfcs`
    : "/workspaces";

  return (
    <div className="w-full max-w-xl mx-auto my-auto py-12">
      <div className="bg-card text-card-foreground border border-border rounded-xl p-8 text-center shadow-2xs space-y-4">
        <div className="w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 text-primary mx-auto flex items-center justify-center">
          <FileText className="w-4.5 h-4.5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-base font-semibold text-foreground">
            Request for Comments Not Found
          </h1>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-md mx-auto">
            This RFC does not exist or does not belong to the current project.
          </p>
        </div>
        <div className="pt-2">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-medium text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to RFCs</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
