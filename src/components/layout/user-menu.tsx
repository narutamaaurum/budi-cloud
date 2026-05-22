"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clsx } from "clsx";
import { ChevronUp, LogOut, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { signOut } from "@/app/actions/auth";

export const noopSubscribe = () => () => {};
export const clientSnapshot = () => true;
export const serverSnapshot = () => false;

export function UserMenu({
  displayName,
  email,
}: {
  displayName: string | null;
  email: string | null;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const name = resolveDisplayName(displayName);
  const initials = getInitials(name);

  return (
    <div ref={rootRef} className="relative mt-auto border-t border-border pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={clsx(
          "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          open
            ? "bg-overlay-hover text-heading"
            : "text-label hover:bg-overlay hover:text-heading"
        )}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
          {initials}
        </span>
        <span className="truncate">{name}</span>
        <ChevronUp
          className={clsx(
            "ml-auto h-3.5 w-3.5 shrink-0 text-muted transition-transform",
            open && "rotate-180"
          )}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account menu"
          className="absolute bottom-full left-0 z-20 mb-1 w-full rounded-lg border border-border bg-background p-1.5 shadow-xl"
        >
          {email && (
            <p className="px-2.5 py-1.5 text-xs text-muted truncate">{email}</p>
          )}
          <ThemeToggleRow />
          <form action={signOut}>
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-label transition-colors hover:bg-overlay hover:text-heading"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function resolveDisplayName(raw: string | null): string {
  if (!raw || !raw.trim()) return "User";
  return raw.trim();
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function ThemeToggleRow() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    noopSubscribe,
    clientSnapshot,
    serverSnapshot
  );

  if (!mounted) return null;

  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-label transition-colors hover:bg-overlay hover:text-heading"
    >
      {isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      {isDark ? "Dark theme" : "Light theme"}
    </button>
  );
}
