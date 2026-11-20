"use client";

import { useState, useRef } from "react";
import {
  Sparkles,
  FileText,
  ArrowRight,
  Loader2,
  Link2,
  List,
  ListOrdered,
  Quote,
  ChevronDown,
} from "lucide-react";

interface PrdInputHeroProps {
  onAnalyze: (payload: { prdText: string }) => void;
  isLoading: boolean;
  initialText?: string;
}

export default function PrdInputHero({
  onAnalyze,
  isLoading,
  initialText = "",
}: PrdInputHeroProps) {
  const [prdText, setPrdText] = useState(initialText);
  const [inputError, setInputError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prdText.trim()) {
      setInputError("Please provide your product requirements or specification.");
      return;
    }
    if (prdText.trim().length < 40) {
      setInputError("Please enter a slightly more detailed specification (at least 40 characters).");
      return;
    }
    setInputError(null);
    onAnalyze({ prdText });
  };

  // Functional Markdown toolbar formatter
  const handleFormat = (
    type: "h1" | "h2" | "h3" | "bold" | "italic" | "link" | "bullet" | "number" | "quote"
  ) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const selectedText = text.substring(start, end);

    let replacement = "";
    let newCursorPos = start;

    switch (type) {
      case "h1":
        replacement = `# ${selectedText || "Heading 1"}`;
        newCursorPos = start + 2;
        break;
      case "h2":
        replacement = `## ${selectedText || "Heading 2"}`;
        newCursorPos = start + 3;
        break;
      case "h3":
        replacement = `### ${selectedText || "Heading 3"}`;
        newCursorPos = start + 4;
        break;
      case "bold":
        replacement = `**${selectedText || "bold text"}**`;
        newCursorPos = selectedText ? end + 4 : start + 2;
        break;
      case "italic":
        replacement = `*${selectedText || "italic text"}*`;
        newCursorPos = selectedText ? end + 2 : start + 1;
        break;
      case "link":
        replacement = `[${selectedText || "link text"}](https://example.com)`;
        newCursorPos = selectedText ? start + selectedText.length + 3 : start + 1;
        break;
      case "bullet":
        replacement = selectedText
          ? selectedText
              .split("\n")
              .map((l) => `- ${l}`)
              .join("\n")
          : "- List item";
        newCursorPos = start + replacement.length;
        break;
      case "number":
        replacement = selectedText
          ? selectedText
              .split("\n")
              .map((l, i) => `${i + 1}. ${l}`)
              .join("\n")
          : "1. List item";
        newCursorPos = start + replacement.length;
        break;
      case "quote":
        replacement = `> ${selectedText || "Blockquote"}`;
        newCursorPos = start + 2;
        break;
    }

    const newText = text.substring(0, start) + replacement + text.substring(end);
    setPrdText(newText);
    if (inputError) setInputError(null);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    }, 0);
  };

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* 1. Header Section */}
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          PRD to Project Breakdown
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
          Turn your product requirements into a structured implementation plan with modules,
          issues, and dependencies.
        </p>
      </div>

      {/* 2. Document Editor Card */}
      <form
        onSubmit={handleSubmit}
        className="bg-card rounded-xl border border-border shadow-xs overflow-hidden flex flex-col"
      >
        {/* Editor Top Bar: Title & Character Count */}
        <div className="flex items-center justify-between border-b border-border bg-muted/20 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <FileText className="w-3.5 h-3.5 text-muted-foreground" />
            <span>PRD / Markdown Specification</span>
          </div>
          <span className="text-[11px] text-muted-foreground font-mono">
            {prdText.length} characters
          </span>
        </div>

        {/* Functional Markdown Toolbar */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-border/70 bg-card text-xs">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => handleFormat("h1")}
              className="px-2 py-1 rounded text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Heading 1"
            >
              H1
            </button>
            <button
              type="button"
              onClick={() => handleFormat("h2")}
              className="px-2 py-1 rounded text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Heading 2"
            >
              H2
            </button>
            <button
              type="button"
              onClick={() => handleFormat("h3")}
              className="px-2 py-1 rounded text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Heading 3"
            >
              H3
            </button>

            <span className="w-px h-4 bg-border mx-1 select-none" />

            <button
              type="button"
              onClick={() => handleFormat("bold")}
              className="px-2 py-1 rounded text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Bold"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => handleFormat("italic")}
              className="px-2 py-1 rounded text-xs italic text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Italic"
            >
              I
            </button>

            <span className="w-px h-4 bg-border mx-1 select-none" />

            <button
              type="button"
              onClick={() => handleFormat("link")}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Insert Link"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat("bullet")}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Bullet List"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat("number")}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Numbered List"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat("quote")}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Blockquote"
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1 text-[11px] text-muted-foreground font-mono select-none px-1">
            <span>Markdown</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </div>
        </div>

        {/* Textarea Surface */}
        <div className="p-4 flex flex-col flex-1">
          <textarea
            ref={textareaRef}
            id="prdText"
            rows={16}
            value={prdText}
            onChange={(e) => {
              setPrdText(e.target.value);
              if (inputError) setInputError(null);
            }}
            placeholder="Write or paste your PRD here..."
            className={`w-full min-h-[360px] p-3 rounded-lg border-0 bg-transparent text-foreground placeholder:text-muted-foreground/60 focus:outline-none text-xs font-mono leading-relaxed resize-y ${
              inputError ? "text-rose-500" : ""
            }`}
          />
          {inputError && (
            <p className="text-xs text-rose-500 font-medium mt-1 px-3">{inputError}</p>
          )}
        </div>

        {/* Editor Footer */}
        <div className="flex items-center justify-between border-t border-border bg-card/60 px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
            <span className="px-1.5 py-0.5 rounded border border-border bg-muted/40 text-[10px] font-semibold">
              M↓
            </span>
            <span>Markdown supported</span>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] disabled:opacity-50 text-xs font-semibold shadow-xs transition-all cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing PRD...</span>
              </>
            ) : (
              <>
                <span>Analyze PRD</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
