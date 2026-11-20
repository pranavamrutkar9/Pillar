"use client";

import { useState, useEffect } from "react";
import { HelpCircle, ArrowRight, ArrowLeft, FastForward, Loader2, CheckCircle2 } from "lucide-react";

interface Question {
  id: string;
  question: string;
  context: string;
  options: string[];
  recommendedOption?: string;
}

interface ClarificationCardsProps {
  projectTitle: string;
  summary: string;
  questions: Question[];
  onGenerate: (answers: Record<string, string>) => void;
  onBack: () => void;
  isLoading: boolean;
}

export default function ClarificationCards({
  projectTitle,
  summary,
  questions,
  onGenerate,
  onBack,
  isLoading,
}: ClarificationCardsProps) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const q of questions) {
      if (q.recommendedOption) {
        initial[q.id] = q.recommendedOption;
      } else if (q.options?.length > 0) {
        initial[q.id] = q.options[0];
      }
    }
    return initial;
  });

  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    const initial: Record<string, string> = {};
    for (const q of questions) {
      if (q.recommendedOption) {
        initial[q.id] = q.recommendedOption;
      } else if (q.options?.length > 0) {
        initial[q.id] = q.options[0];
      }
    }
    setAnswers(initial);
    setCustomAnswers({});
  }, [questions]);

  const handleSelectOption = (questionId: string, option: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: option }));
    setCustomAnswers((prev) => ({ ...prev, [questionId]: "" }));
  };

  const handleCustomChange = (questionId: string, text: string) => {
    setCustomAnswers((prev) => ({ ...prev, [questionId]: text }));
    setAnswers((prev) => ({ ...prev, [questionId]: text }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGenerate(answers);
  };

  const handleProceedWithDefaults = () => {
    const defaultAnswers: Record<string, string> = {};
    for (const q of questions) {
      defaultAnswers[q.id] = q.recommendedOption || q.options[0] || "Standard best practice";
    }
    onGenerate(defaultAnswers);
  };

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Title & Context Banner */}
      <div className="p-5 sm:p-6 rounded-xl border border-border bg-card space-y-2 shadow-xs">
        <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-primary">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>STAGE 02 · ARCHITECTURAL CLARIFICATIONS</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
          {projectTitle}
        </h2>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {summary} Confirm these technical decisions to produce well-scoped issues.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {questions.map((q, idx) => (
          <div
            key={q.id}
            className="p-5 rounded-xl border border-border bg-card shadow-xs space-y-3"
          >
            <div>
              <span className="text-[10px] font-mono uppercase text-muted-foreground font-semibold">
                Question {idx + 1} of {questions.length}
              </span>
              <h3 className="text-sm font-semibold text-foreground mt-0.5">
                {q.question}
              </h3>
            </div>

            <p className="text-xs text-muted-foreground">
              {q.context}
            </p>

            {/* Options List */}
            <div className="space-y-2 pt-1">
              {q.options.map((option) => {
                const isSelected = answers[q.id] === option;
                const isRecommended = q.recommendedOption === option;

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => handleSelectOption(q.id, option)}
                    className={`w-full text-left p-3 rounded-lg border text-xs flex items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? "border-primary bg-primary/10 text-foreground font-medium ring-1 ring-primary/20"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? "border-primary bg-primary"
                            : "border-border bg-muted/20"
                        }`}
                      >
                        {isSelected && <div className="w-1 h-1 bg-primary-foreground rounded-full" />}
                      </div>
                      <span>{option}</span>
                    </div>
                    {isRecommended && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center gap-1 font-semibold">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Recommended
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Custom Write-in */}
              <div className="pt-1">
                <input
                  type="text"
                  placeholder="Or provide a custom technical choice..."
                  value={customAnswers[q.id] || ""}
                  onChange={(e) => handleCustomChange(q.id, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-input/40 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary transition-colors"
                />
              </div>
            </div>
          </div>
        ))}

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={onBack}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card/60 hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-all cursor-pointer shadow-2xs self-start sm:self-auto"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to PRD</span>
          </button>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleProceedWithDefaults}
              disabled={isLoading}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors shadow-2xs cursor-pointer"
            >
              <FastForward className="w-3 h-3 text-muted-foreground" />
              <span>Use Recommendations</span>
            </button>

            <button
              type="submit"
              disabled={isLoading}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] disabled:opacity-50 text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating Breakdown...</span>
                </>
              ) : (
                <>
                  <span>Generate Breakdown</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
