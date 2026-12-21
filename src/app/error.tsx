"use client";

import Link from "next/link";
import { AlertCircle, RotateCcw } from "lucide-react";
import { TwiggyWordmark } from "@/components/brand/twiggy-brand";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="min-h-dvh bg-[var(--ma-paper)]">
      <header className="border-b border-[var(--ma-border)] bg-[#FFFDF9]">
        <div className="wrap flex min-h-[72px] items-center">
          <TwiggyWordmark href="/" size="md" />
        </div>
      </header>
      <main className="wrap login">
        <section className="panel grid gap-5">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--ma-error-tint)] text-[var(--ma-error)]">
              <AlertCircle size={22} aria-hidden="true" />
            </span>
            <div>
              <h1>Something went wrong</h1>
              <p className="mt-1.5 text-sm text-[var(--ma-muted)]">
                We couldn’t load this view cleanly. Your saved account
                preferences are safe.
              </p>
            </div>
          </div>
          <p
            role="alert"
            className="rounded-xl border border-[#F5C2BE] bg-[var(--ma-error-tint)] px-4 py-3 text-sm font-medium text-[var(--ma-error)]"
          >
            We couldn’t load this page. Please try again.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" className="primary" onClick={reset}>
              <RotateCcw size={17} aria-hidden="true" />
              Try again
            </button>
            <Link
              href="/"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-5 text-sm font-semibold text-[var(--ma-ink)] transition-colors hover:bg-[#F3ECE2]"
            >
              Return home
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
