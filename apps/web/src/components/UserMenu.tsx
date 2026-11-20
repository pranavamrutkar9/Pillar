"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { signOut } from "next-auth/react";
import { User, LogOut, Sun, Moon } from "lucide-react";
import { useTheme } from "./ThemeProvider";

interface UserMenuProps {
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
}

export function UserMenu({ user }: UserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { toggleTheme, isDark } = useTheme();

  const displayName = user?.name || user?.email?.split("@")[0] || "User";
  const userInitial = (displayName || "U")[0].toUpperCase();

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-center w-8 h-8 rounded-full border border-border bg-card text-foreground hover:bg-muted transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring"
        aria-label="User account menu"
        aria-expanded={isOpen}
      >
        {user?.image ? (
          <Image
            src={user.image}
            alt={displayName}
            width={32}
            height={32}
            unoptimized
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <span className="font-mono text-xs font-semibold">{userInitial}</span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-56 rounded-xl border border-border bg-card p-1.5 shadow-lg z-50 animate-in fade-in zoom-in-95 duration-100">
          <div className="px-2.5 py-2">
            <p className="text-xs font-medium text-foreground truncate">
              {displayName}
            </p>
            {user?.email && (
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                {user.email}
              </p>
            )}
          </div>

          <div className="h-px bg-border my-1" />

          {/* Theme Switcher Row */}
          <button
            type="button"
            onClick={() => toggleTheme()}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-primary" />
              )}
              <span>Theme</span>
            </div>
            <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border border-border bg-muted text-foreground">
              {isDark ? "Dark" : "Light"}
            </span>
          </button>

          <Link
            href="/settings/profile"
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-foreground hover:bg-muted transition-colors"
          >
            <User className="w-3.5 h-3.5 text-muted-foreground" />
            <span>Profile settings</span>
          </Link>

          <div className="h-px bg-border my-1" />

          <button
            onClick={() => signOut({ callbackUrl: "/auth" })}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-destructive" />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
}
