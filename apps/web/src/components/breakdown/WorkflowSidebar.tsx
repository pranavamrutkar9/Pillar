"use client";

import { Check, Lightbulb } from "lucide-react";

interface WorkflowSidebarProps {
  currentStep: 1 | 2 | 3;
  onStepClick?: (step: 1 | 2 | 3) => void;
}

export function WorkflowSidebar({ currentStep, onStepClick }: WorkflowSidebarProps) {
  const steps = [
    {
      num: 1 as const,
      title: "Input PRD",
      desc: "Provide your requirements",
    },
    {
      num: 2 as const,
      title: "Clarifications",
      desc: "Answer a few questions",
    },
    {
      num: 3 as const,
      title: "Breakdown Studio",
      desc: "Review the generated plan",
    },
  ];

  return (
    <aside className="w-full lg:w-72 shrink-0 flex flex-col gap-5">
      {/* 1. Workflow Stepper Card */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-col">
          {steps.map((st, idx) => {
            const isActive = currentStep === st.num;
            const isCompleted = currentStep > st.num;
            const isClickable = isCompleted && onStepClick;

            return (
              <div key={st.num} className="flex flex-col">
                <div
                  onClick={() => {
                    if (isClickable) onStepClick(st.num);
                  }}
                  className={`flex items-start gap-3 p-3 rounded-xl transition-all select-none ${
                    isActive
                      ? "bg-primary/10 border border-primary/25 text-foreground shadow-2xs"
                      : isClickable
                      ? "hover:bg-muted/40 cursor-pointer text-muted-foreground hover:text-foreground"
                      : "text-muted-foreground opacity-70"
                  }`}
                >
                  {/* Step Circle Indicator */}
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-mono font-bold shrink-0 transition-colors ${
                      isActive
                        ? "bg-primary text-primary-foreground shadow-xs ring-2 ring-primary/20"
                        : isCompleted
                        ? "bg-primary/20 text-primary border border-primary/30"
                        : "border border-border bg-muted/30 text-muted-foreground"
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : st.num}
                  </div>

                  {/* Step Texts */}
                  <div className="flex flex-col min-w-0 pt-0.5">
                    <span
                      className={`text-xs font-semibold leading-tight ${
                        isActive ? "text-foreground font-bold" : "text-foreground/90"
                      }`}
                    >
                      {st.title}
                    </span>
                    <span className="text-[11px] text-muted-foreground mt-0.5 leading-normal">
                      {st.desc}
                    </span>
                  </div>
                </div>

                {/* Vertical Connecting Line between steps */}
                {idx < steps.length - 1 && (
                  <div className="ml-6 my-1 w-px h-5 bg-border/80" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Contextual Guidance Section */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-xs flex flex-col gap-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            {currentStep === 1
              ? "Writing tips"
              : currentStep === 2
              ? "Decision tips"
              : "Review tips"}
          </span>
        </div>

        {currentStep === 1 && (
          <ul className="text-xs text-muted-foreground space-y-2 pl-5 list-disc leading-relaxed">
            <li>Describe the problem and goals</li>
            <li>Include key features and user stories</li>
            <li>Mention any technical constraints</li>
            <li>Add relevant context (e.g. existing systems)</li>
          </ul>
        )}

        {currentStep === 2 && (
          <ul className="text-xs text-muted-foreground space-y-2 pl-5 list-disc leading-relaxed">
            <li>Confirm recommended architectural choices</li>
            <li>Specify framework or database trade-offs</li>
            <li>Enter custom details for tailored issues</li>
            <li>Proceed with defaults for standard patterns</li>
          </ul>
        )}

        {currentStep === 3 && (
          <ul className="text-xs text-muted-foreground space-y-2 pl-5 list-disc leading-relaxed">
            <li>Review auto-partitioned modules</li>
            <li>Adjust story points for accurate velocity</li>
            <li>Check blocker relationships and dependencies</li>
            <li>Toggle Hackathon mode for crunch sprints</li>
          </ul>
        )}
      </div>
    </aside>
  );
}
