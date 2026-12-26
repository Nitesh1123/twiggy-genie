"use client";

import Link from "next/link";
import { CircleHelp, LogOut, UserRound } from "lucide-react";
import { TwiggyWordmark } from "@/components/brand/twiggy-brand";

export interface AppHeaderNavItem {
  label: string;
  href: string;
  active?: boolean;
  badge?: string | number;
}

export interface AppHeaderProps {
  account?: boolean;
  onOpenHelp?: () => void;
  signOutAction?: () => void | Promise<void>;
  navItems?: AppHeaderNavItem[];
  statusLabel?: string;
  rightSlot?: React.ReactNode;
}

export function AppHeader({
  account = false,
  onOpenHelp,
  signOutAction,
  navItems,
  statusLabel,
  rightSlot,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--ma-border)] bg-[#FFFDF9]/95 backdrop-blur-sm">
      <div className="wrap flex min-h-[64px] items-center justify-between gap-2 py-2 sm:min-h-[76px] sm:gap-3">
        <div
          className={`flex min-w-0 items-center gap-3 sm:gap-4 ${rightSlot ? "max-sm:[&_a>span>span]:sr-only" : ""}`}
        >
          <TwiggyWordmark href="/" size="md" />
          {statusLabel && (
            <span className="hidden items-center gap-1.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3 py-1 text-xs font-medium text-[var(--ma-muted)] lg:inline-flex">
              <span
                className="h-1.5 w-1.5 rounded-full bg-[var(--ma-cardamom)]"
                aria-hidden="true"
              />
              {statusLabel}
            </span>
          )}
        </div>

        {navItems && navItems.length > 0 && (
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] p-1 lg:flex"
          >
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors ${
                  item.active
                    ? "bg-[var(--ma-surface)] text-[var(--ma-ink)] shadow-xs"
                    : "text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                }`}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="ma-nums rounded-full bg-[var(--ma-tint)] px-2 py-0.5 text-xs font-bold text-[var(--ma-primary)]">
                    {item.badge}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        )}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {rightSlot}
          {onOpenHelp && (
            <button
              type="button"
              aria-label="How it works"
              onClick={onOpenHelp}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-transparent px-2 text-sm font-medium text-[var(--ma-muted)] transition-colors hover:border-[var(--ma-border)] hover:bg-[var(--ma-paper)] hover:text-[var(--ma-ink)] sm:px-3.5"
            >
              <CircleHelp size={18} aria-hidden="true" />
              <span className="hidden sm:inline">How it works</span>
            </button>
          )}
          {account && signOutAction ? (
            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-[var(--ma-ink)] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#3A3531] sm:px-5 sm:text-sm"
              >
                <LogOut
                  size={15}
                  aria-hidden="true"
                  className={rightSlot ? "" : "hidden sm:inline"}
                />
                <span className={rightSlot ? "max-sm:sr-only" : undefined}>
                  Sign out
                </span>
              </button>
            </form>
          ) : !account ? (
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[var(--ma-ink)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#3A3531] sm:px-5 sm:text-sm"
            >
              <UserRound
                size={16}
                aria-hidden="true"
                className="hidden sm:inline"
              />
              <span>Sign in</span>
            </Link>
          ) : null}
        </div>
      </div>

      {navItems && navItems.length > 0 && (
        <nav
          aria-label="Mobile section navigation"
          className="wrap flex items-center gap-1.5 border-t border-[#F0EAE0] py-1.5 lg:hidden"
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                item.active
                  ? "bg-[var(--ma-tint)] text-[var(--ma-primary-hover)]"
                  : "text-[var(--ma-muted)] hover:bg-[var(--ma-paper)] hover:text-[var(--ma-ink)]"
              }`}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="ma-nums rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[var(--ma-primary)]">
                  {item.badge}
                </span>
              )}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
