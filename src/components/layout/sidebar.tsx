"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import type { MouseEventHandler } from "react";
import {
  BarChart3,
  Gauge,
  GitBranch,
  LayoutDashboard,
  Cpu,
  Laptop,
  Menu,
  Settings,
  Tag,
  Timer,
  Users,
  X,
} from "lucide-react";
import { UserMenu } from "./user-menu";

const PRESERVED_PARAMS = ["days", "user", "surface"] as const;

export function buildPreservedSearch(
  read: (key: string) => string | null
): string {
  const params = new URLSearchParams();
  for (const key of PRESERVED_PARAMS) {
    const value = read(key);
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/team", label: "Team", icon: Users, managerOnly: true },
  { href: "/dashboard/devices", label: "Devices", icon: Laptop },
  { href: "/dashboard/models", label: "Models", icon: Cpu },
  { href: "/dashboard/repos", label: "Repos", icon: GitBranch },
  { href: "/dashboard/sessions", label: "Sessions", icon: Timer },
  { href: "/dashboard/tags", label: "Tags", icon: Tag },
  { href: "/dashboard/rate-limits", label: "Rate Limits", icon: Gauge },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

function visibleNavItems(role: string) {
  return NAV_ITEMS.filter(
    (item) => !("managerOnly" in item && item.managerOnly) || role === "manager"
  );
}

interface SidebarProps {
  role: string;
  displayName: string | null;
  email: string | null;
}

export function Sidebar({ role, displayName, email }: SidebarProps) {
  const search = usePreservedSearch();
  return (
    <nav className="hidden w-56 flex-col border-r border-border bg-background px-3 py-4 md:flex">
      <BrandLink search={search} />
      <NavList items={visibleNavItems(role)} search={search} />
      <UserMenu displayName={displayName} email={email} />
    </nav>
  );
}

export function MobileSidebar({ role, displayName, email }: SidebarProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const search = usePreservedSearch();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation"
        aria-expanded={open}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-label transition-colors hover:bg-overlay-hover hover:text-heading md:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <button
            type="button"
            aria-label="Close navigation"
            onClick={close}
            className="absolute inset-0 bg-backdrop"
          />
          <nav className="relative flex h-full w-64 max-w-[80vw] flex-col border-r border-border bg-background px-3 py-4">
            <div className="mb-2 flex items-center justify-between pr-1">
              <BrandLink onNavigate={close} search={search} />
              <button
                type="button"
                onClick={close}
                aria-label="Close navigation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-label transition-colors hover:bg-overlay-hover hover:text-heading"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <NavList
              items={visibleNavItems(role)}
              onNavigate={close}
              search={search}
            />
            <UserMenu displayName={displayName} email={email} />
          </nav>
        </div>
      )}
    </>
  );
}

function BrandLink({
  onNavigate,
  search,
}: {
  onNavigate?: MouseEventHandler;
  search: string;
}) {
  return (
    <Link
      href={`/dashboard${search}`}
      onClick={onNavigate}
      className="mb-6 flex items-center gap-2 px-3 text-lg font-bold text-heading"
    >
      <BarChart3 className="h-5 w-5 text-accent" />
      Budi Cloud
    </Link>
  );
}

function NavList({
  items,
  onNavigate,
  search,
}: {
  items: ReadonlyArray<(typeof NAV_ITEMS)[number]>;
  onNavigate?: MouseEventHandler;
  search: string;
}) {
  const pathname = usePathname();
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const isActive =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={`${item.href}${search}`}
              onClick={onNavigate}
              className={clsx(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-overlay-hover text-heading"
                  : "text-label hover:bg-overlay hover:text-heading"
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function usePreservedSearch(): string {
  const searchParams = useSearchParams();
  return useMemo(
    () => buildPreservedSearch((key) => searchParams.get(key)),
    [searchParams]
  );
}
