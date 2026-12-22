"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Blocks,
  CheckCircle2,
  ClipboardCheck,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { AppHeader } from "@/components/shell/app-header";
import { TwiggyWordmark } from "@/components/brand/twiggy-brand";
import { FoodArtwork } from "@/components/ordering/food-artwork";
import {
  DietaryMark,
  SpiceLevelIndicator,
} from "@/components/ordering/indicators";

export interface PublicLandingProps {
  /** Destination for the primary "Start ordering" CTA (default: "/login"). */
  startHref?: string;
  /** Optional route for guest preference preview if hosted separately. */
  preferencesHref?: string;
  /** Optional slot if the host route embeds the guest preference preview below. */
  preferencesSlot?: ReactNode;
}

const PILLARS = [
  {
    icon: MessageSquareText,
    title: "Natural conversation",
    body: "Ask in English or Hinglish, change quantities, swap dishes, or clarify between close matches in one thread.",
  },
  {
    icon: ShieldCheck,
    title: "Dietary & budget controls",
    body: "Vegetarian, Jain, Eggetarian, Non-veg, allergen exclusions, and integer-paise budget limits are enforced server-side on every change.",
  },
  {
    icon: ClipboardCheck,
    title: "Explicit order approval",
    body: "Nothing is placed without your confirmed order summary within five minutes, plus a separate second approval above ₹2,000.",
  },
  {
    icon: Blocks,
    title: "MCP compatible",
    body: "Connect Streamable HTTP MCP clients to /mcp with per-user bearer auth across all eight typed commerce tools.",
  },
] as const;

export function PublicLanding({
  startHref = "/login",
  preferencesHref,
  preferencesSlot,
}: PublicLandingProps) {
  return (
    <div className="min-h-dvh bg-[var(--ma-paper)] text-[var(--ma-ink)]">
      <AppHeader
        account={false}
        navItems={[
          { label: "How it works", href: "#how-it-works" },
          ...(preferencesHref
            ? [{ label: "Try guardrails", href: preferencesHref }]
            : []),
        ]}
        statusLabel="Web + Remote MCP"
      />

      <main>
        {/* Editorial Hero */}
        <section
          aria-labelledby="landing-hero-title"
          className="wrap pb-12 pt-7 sm:pb-16 sm:pt-11 lg:pb-20 lg:pt-14"
        >
          <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-12">
            {/* Left column: clear purpose & primary action above the fold */}
            <div className="min-w-0">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#EFD6C1] bg-[var(--ma-tint)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ma-primary-hover)]">
                <Sparkles size={13} aria-hidden="true" className="shrink-0" />
                <span>AI Indian food concierge · Web + MCP</span>
              </div>

              <h1
                id="landing-hero-title"
                className="ma-display text-[clamp(2.35rem,5vw,4rem)] font-semibold leading-[1.06] tracking-[-0.035em] text-[var(--ma-ink)]"
              >
                Hungry? Just ask{" "}
                <em className="italic font-medium text-[var(--ma-primary)]">
                  Genie.
                </em>
              </h1>

              <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-[var(--ma-muted)] sm:text-[17px]">
                Tell Genie what you’re craving, your budget and your dietary
                preferences. Discover food, manage your cart and follow your
                order through one conversation.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href={startHref}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--ma-primary)] px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--ma-primary-hover)] sm:text-base"
                >
                  <span>Start ordering</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <Link
                  href="#how-it-works"
                  className="inline-flex min-h-12 items-center justify-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-surface)] px-5 text-sm font-semibold text-[var(--ma-ink)] transition-colors hover:border-[#D3C6B6] hover:bg-[#FBF7F1] sm:text-base"
                >
                  Explore how it works
                </Link>
              </div>

              <dl className="mt-7 grid grid-cols-1 gap-2.5 border-t border-[var(--ma-border)] pt-5 text-xs text-[var(--ma-muted)] sm:grid-cols-3 sm:gap-4">
                <div>
                  <dt className="font-bold text-[var(--ma-ink)]">
                    6 Indian cities
                  </dt>
                  <dd className="mt-0.5">
                    Bengaluru, Mumbai, Delhi, Hyderabad, Chennai &amp; Pune
                  </dd>
                </div>
                <div>
                  <dt className="font-bold text-[var(--ma-ink)]">
                    Server-enforced rules
                  </dt>
                  <dd className="mt-0.5">
                    Diet, allergens &amp; integer-paise budget checks
                  </dd>
                </div>
                <div>
                  <dt className="font-bold text-[var(--ma-ink)]">
                    Two-step high-value gate
                  </dt>
                  <dd className="mt-0.5">
                    Explicit approval before checkout, extra step above ₹2,000
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right column: Clearly labeled illustrative ordering walkthrough + original food artwork */}
            <aside
              aria-label="Illustrative ordering walkthrough example"
              className="min-w-0 rounded-[26px] border border-[#E9DAC8] bg-[var(--ma-surface)] p-4 shadow-[var(--ma-shadow-card)] sm:p-5"
            >
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#F1E8DD] pb-3">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EED9C4] bg-[var(--ma-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ma-primary-hover)]">
                  <span>Example walkthrough · Illustrative only</span>
                </span>
                <div
                  aria-hidden="true"
                  className="hidden items-center gap-1.5 sm:flex"
                >
                  <FoodArtwork
                    category="dosa"
                    decorative
                    className="h-9 w-9 rounded-lg"
                  />
                  <FoodArtwork
                    category="chaat"
                    decorative
                    className="h-9 w-9 rounded-lg"
                  />
                  <FoodArtwork
                    category="paneer"
                    decorative
                    className="h-9 w-9 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-3">
                {/* 1. User request */}
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-[var(--ma-ink)] px-3.5 py-2.5 text-xs font-medium leading-relaxed text-[#FAF7F2] sm:text-[13px]">
                    “Spicy veg under ₹300, no peanuts”
                  </div>
                </div>

                {/* 2. Preference checks / MCP trace */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3 py-2 text-[11px] text-[var(--ma-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ma-ink)]">
                    <Wrench
                      size={12}
                      aria-hidden="true"
                      className="text-[var(--ma-primary)]"
                    />
                    <span>Checked Vegetarian · No Peanuts · ₹300 cap</span>
                  </span>
                  <span className="font-mono text-[10px] text-[var(--ma-muted)]">
                    search_restaurants → get_menu
                  </span>
                </div>

                {/* 3. Food recommendation with original artwork */}
                <div className="flex items-start gap-3 rounded-2xl border border-[#ECE2D5] bg-[#FFFDF9] p-3">
                  <FoodArtwork
                    category="biryani"
                    className="h-16 w-16 shrink-0 sm:h-18 sm:w-18"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex min-w-0 items-start gap-1.5 text-sm font-bold leading-snug text-[var(--ma-ink)]">
                        <span className="mt-0.5 shrink-0">
                          <DietaryMark kind="veg" />
                        </span>
                        <span className="break-words">
                          Veg Dum Biryani (Example)
                        </span>
                      </p>
                      <span className="ma-nums shrink-0 text-sm font-bold text-[var(--ma-ink)]">
                        ₹228
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ma-muted)]">
                      <SpiceLevelIndicator level={4} />
                      <span className="rounded-full bg-[var(--ma-cardamom-tint)] px-2 py-0.5 font-medium text-[var(--ma-cardamom)]">
                        No peanuts listed
                      </span>
                      <span className="ma-nums">₹72 left</span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-[var(--ma-muted)]">
                      Illustrative dish card · Verify allergens with the kitchen
                    </p>
                  </div>
                </div>

                {/* 4 & 5. Cart review + Explicit approval */}
                <div className="rounded-2xl border border-[#E8C8AD] bg-[var(--ma-tint)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold uppercase tracking-[0.05em] text-[var(--ma-primary-hover)]">
                      Cart review &amp; explicit approval
                    </span>
                    <span className="ma-nums font-bold text-[var(--ma-ink)]">
                      1 item · ₹228
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#EED3BC] pt-2 text-[11px] text-[var(--ma-muted)]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ma-ink)]">
                      <CheckCircle2
                        size={13}
                        aria-hidden="true"
                        className="text-[var(--ma-cardamom)]"
                      />
                      <span>
                        Confirmed via preview token · Extra gate above ₹2,000
                      </span>
                    </span>
                    <span className="rounded-full bg-[var(--ma-primary)] px-2.5 py-1 text-[11px] font-semibold text-white">
                      Approve &amp; place
                    </span>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* Compact 4-Pillar How It Works Section */}
        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className="border-t border-[var(--ma-border)] bg-[#FFFDF9] py-12 sm:py-16"
        >
          <div className="wrap">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-[56ch]">
                <p className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--ma-primary)]">
                  How Twiggy Genie works
                </p>
                <h2
                  id="how-it-works-heading"
                  className="ma-display mt-1.5 text-2xl font-semibold tracking-[-0.025em] text-[var(--ma-ink)] sm:text-3xl"
                >
                  Conversational speed, server-enforced guardrails.
                </h2>
              </div>
              <Link
                href={startHref}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E7C6B2] bg-[var(--ma-tint)] px-4 text-xs font-semibold text-[var(--ma-primary-hover)] transition-colors hover:border-[var(--ma-primary)] hover:bg-[#FFE8D8]"
              >
                <span>Sign in to start ordering</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PILLARS.map(({ icon: Icon, title, body }) => (
                <article
                  key={title}
                  className="flex flex-col rounded-2xl border border-[var(--ma-border)] bg-[var(--ma-surface)] p-5 shadow-2xs"
                >
                  <span className="mb-3.5 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ma-tint)] text-[var(--ma-primary)]">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="ma-display text-base font-semibold tracking-[-0.015em] text-[var(--ma-ink)]">
                    {title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ma-muted)] sm:text-[13px]">
                    {body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {preferencesSlot && (
          <section
            aria-label="Guest preference preview"
            className="border-t border-[var(--ma-border)] bg-[var(--ma-paper)]"
          >
            {preferencesSlot}
          </section>
        )}
      </main>

      <footer className="border-t border-[var(--ma-border)] bg-[var(--ma-paper)] py-7">
        <div className="wrap flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ma-muted)]">
          <TwiggyWordmark href={null} size="sm" />
          <p className="max-w-[64ch] leading-relaxed">
            Simulated delivery tracking for evaluation. Dish artwork is
            illustrative—always verify allergens directly with the restaurant.
          </p>
        </div>
      </footer>
    </div>
  );
}
