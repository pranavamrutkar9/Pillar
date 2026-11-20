"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, AlertCircle } from "lucide-react";
import PillarLogo from "../PillarLogo";
import NotificationCenter from "../NotificationCenter";
import { UserMenu } from "../UserMenu";
import { ThemeToggle } from "../ThemeToggle";
import GlobalSearch from "../Search/GlobalSearch";
import { WorkflowSidebar } from "./WorkflowSidebar";
import PrdInputHero from "./PrdInputHero";
import ClarificationCards from "./ClarificationCards";
import BreakdownEditorStudio, { ProjectBreakdownData } from "./BreakdownEditorStudio";
import {
  analyzePrdAction,
  generateBreakdownAction,
  commitBreakdownAction,
} from "../../actions/prdBreakdownActions";

interface ClientBreakdownFlowProps {
  workspaceId: string;
  workspace?: {
    id: string;
    name: string;
    slug: string;
  } | null;
  sessionUser?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  sessionToken?: string;
}

export default function ClientBreakdownFlow({
  workspaceId,
  sessionUser,
  sessionToken,
}: ClientBreakdownFlowProps) {
  const router = useRouter();

  // Step state (1: Input, 2: Clarify, 3: Studio)
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Ingestion data
  const [prdText, setPrdText] = useState("");
  const [normalizedText, setNormalizedText] = useState("");

  // Clarification data
  const [analysis, setAnalysis] = useState<{
    detectedProjectTitle: string;
    summary: string;
    questions: any[];
  } | null>(null);

  // Breakdown preview data
  const [breakdown, setBreakdown] = useState<ProjectBreakdownData | null>(null);

  // Loading & error handling
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Client-side Idempotency Key (persisted across retries)
  const [idempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `idemp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
  );

  // ==========================================
  // HANDLERS
  // ==========================================

  // Step 1 -> Step 2: Analyze requirements
  const handleAnalyze = async (payload: { prdText: string }) => {
    setLoading(true);
    setError(null);
    try {
      setPrdText(payload.prdText);

      const result = await analyzePrdAction(workspaceId, payload);
      setNormalizedText(result.normalizedPrdText || payload.prdText || "");
      setAnalysis({
        detectedProjectTitle: result.detectedProjectTitle,
        summary: result.summary,
        questions: result.questions,
      });
      setStep(2);
    } catch (err: any) {
      console.error("Analysis error:", err);
      setError(err.message || "Failed to analyze requirements. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Step 2 -> Step 3: Generate breakdown JSON
  const handleGenerate = async (answers: Record<string, string>) => {
    setLoading(true);
    setError(null);
    try {
      const result = await generateBreakdownAction(workspaceId, {
        prdText: normalizedText || prdText,
        answers,
      });
      setBreakdown(result);
      setStep(3);
    } catch (err: any) {
      console.error("Generation error:", err);
      setError(err.message || "Failed to generate project breakdown. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Step 3 -> Commit to Database (Single atomic transaction)
  const handleCommit = async (finalData: ProjectBreakdownData) => {
    setCommitting(true);
    setError(null);
    try {
      const result = await commitBreakdownAction(workspaceId, {
        breakdown: finalData,
        idempotencyKey,
      });

      // Instantly navigate directly to the new project's board!
      router.push(`/projects/${result.projectId}/issues`);
    } catch (err: any) {
      console.error("Commit error:", err);
      setError(err.message || "Failed to create project in database. Please review edits and retry.");
      setCommitting(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 items-center w-full min-h-screen">
      {/* 1. Header Matching Approved Direction */}
      <header className="h-14 w-full border-b border-border px-4 sm:px-6 flex items-center justify-between bg-card/80 backdrop-blur-md sticky top-0 z-40">
        {/* Left: Pillar Brand & Back to Projects */}
        <div className="flex items-center gap-4">
          <PillarLogo
            href="/workspaces"
            size={22}
            textClassName="text-base font-bold tracking-tight text-foreground"
          />

          <Link
            href={`/workspaces/${workspaceId}?tab=projects`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors group cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
            <span>Back to Projects</span>
          </Link>
        </div>

        {/* Right: 3-Step Progress Indicators & Global Tools */}
        <div className="flex items-center gap-4">
          {/* 3-Step Progress Indicator */}
          <div className="hidden md:flex items-center gap-2 text-xs select-none">
            {/* Step 1 */}
            <button
              type="button"
              onClick={() => step > 1 && setStep(1)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                step === 1
                  ? "bg-primary text-primary-foreground shadow-xs ring-1 ring-primary/30"
                  : step > 1
                  ? "bg-card border border-border text-muted-foreground hover:text-foreground cursor-pointer"
                  : "bg-card/40 border border-border/50 text-muted-foreground/60 cursor-default"
              }`}
            >
              <span className="font-mono">1</span>
              <span>Input PRD</span>
            </button>

            <span className="text-muted-foreground/50 text-xs font-mono">→</span>

            {/* Step 2 */}
            <button
              type="button"
              onClick={() => step > 2 && setStep(2)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                step === 2
                  ? "bg-primary text-primary-foreground shadow-xs ring-1 ring-primary/30"
                  : step > 2
                  ? "bg-card border border-border text-muted-foreground hover:text-foreground cursor-pointer"
                  : "bg-card/40 border border-border/50 text-muted-foreground/60 cursor-default"
              }`}
            >
              <span className="font-mono">2</span>
              <span>Clarifications</span>
            </button>

            <span className="text-muted-foreground/50 text-xs font-mono">→</span>

            {/* Step 3 */}
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                step === 3
                  ? "bg-primary text-primary-foreground shadow-xs ring-1 ring-primary/30"
                  : "bg-card/40 border border-border/50 text-muted-foreground/60 cursor-default"
              }`}
            >
              <span className="font-mono">3</span>
              <span>Breakdown Studio</span>
            </div>
          </div>

          {/* Global Search, Theme Toggle, Notifications, User Menu */}
          <div className="flex items-center gap-2.5">
            <GlobalSearch workspaceId={workspaceId} sessionToken={sessionToken} />
            <ThemeToggle />
            <NotificationCenter sessionToken={sessionToken} />
            <UserMenu user={sessionUser} />
          </div>
        </div>
      </header>

      {/* 2. Main Studio 2-Column Workspace */}
      <main className="w-full max-w-7xl px-4 sm:px-6 py-6 sm:py-8 flex flex-col lg:flex-row gap-6 flex-1 items-start">
        {/* Left Workflow Sidebar (Steps + Guidance Tips) */}
        <WorkflowSidebar
          currentStep={step}
          onStepClick={(targetStep) => {
            if (targetStep < step) setStep(targetStep);
          }}
        />

        {/* Right Document Workspace */}
        <div className="flex-1 min-w-0 w-full flex flex-col gap-6">
          {/* Global Error Banner */}
          {error && (
            <div className="p-4 rounded-xl border border-destructive/40 bg-destructive/10 text-foreground text-sm flex items-start gap-3 shadow-xs">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-destructive mt-0.5" />
              <div className="flex-1">
                <div className="font-semibold text-xs text-foreground">Something went wrong</div>
                <div className="text-xs text-muted-foreground mt-0.5">{error}</div>
              </div>
            </div>
          )}

          {/* Active Stage View */}
          {step === 1 && (
            <PrdInputHero
              onAnalyze={handleAnalyze}
              isLoading={loading}
              initialText={prdText}
            />
          )}

          {step === 2 && analysis && (
            <ClarificationCards
              key={`${analysis.detectedProjectTitle}-${analysis.questions.length}`}
              projectTitle={analysis.detectedProjectTitle}
              summary={analysis.summary}
              questions={analysis.questions}
              onGenerate={handleGenerate}
              onBack={() => setStep(1)}
              isLoading={loading}
            />
          )}

          {step === 3 && breakdown && (
            <BreakdownEditorStudio
              initialData={breakdown}
              onCommit={handleCommit}
              onBack={() => setStep(2)}
              isCommitting={committing}
            />
          )}
        </div>
      </main>
    </div>
  );
}
