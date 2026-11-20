"use client";

import { useTheme } from "./ThemeProvider";
import { Sun, Moon } from "lucide-react";
import { useEffect, useState } from "react";

interface ThemeToggleProps {
  className?: string;
  variant?: "icon" | "pill";
}

export function ThemeToggle({ className = "", variant = "icon" }: ThemeToggleProps) {
  const { toggleTheme, isDark } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div
        className={`w-8 h-8 rounded-lg border border-border bg-card/60 ${className}`}
        aria-hidden="true"
      />
    );
  }

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-card/80 hover:bg-muted text-xs font-medium text-foreground transition-all cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring ${className}`}
        aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      >
        {isDark ? (
          <>
            <Moon className="w-3.5 h-3.5 text-primary" />
            <span className="text-[11px] font-mono">Dark</span>
          </>
        ) : (
          <>
            <Sun className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-[11px] font-mono">Light</span>
          </>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`relative flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-card/80 text-foreground hover:bg-muted/80 hover:text-foreground transition-all cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring shadow-2xs group ${className}`}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400 group-hover:rotate-45 group-hover:scale-110 transition-transform duration-200" />
      ) : (
        <Moon className="w-4 h-4 text-primary group-hover:-rotate-12 group-hover:scale-110 transition-transform duration-200" />
      )}
    </button>
  );
}
