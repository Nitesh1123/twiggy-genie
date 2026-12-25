import Link from "next/link";
import { Compass } from "lucide-react";
import { TwiggyWordmark } from "@/components/brand/twiggy-brand";

export default function NotFound() {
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
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--ma-tint)] text-[var(--ma-primary)]">
              <Compass size={22} aria-hidden="true" />
            </span>
            <div>
              <h1>Page not found</h1>
              <p className="mt-1.5 text-sm text-[var(--ma-muted)]">
                This link doesn’t lead anywhere on Twiggy Genie.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href="/" className="primary">
              Return home
            </Link>
            <Link
              href="/preferences"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-5 text-sm font-semibold text-[var(--ma-ink)] transition-colors hover:bg-[#F3ECE2]"
            >
              Set preferences
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
