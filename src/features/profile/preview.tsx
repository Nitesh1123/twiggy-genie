import { useState } from "react";
import { Info, Sparkles } from "lucide-react";
import { eligibility } from "@/lib/eligibility";
import { paise, rupees, type Profile } from "@/lib/preferences";
import { samples } from "@/features/catalog/samples";
import {
  DietaryMark,
  EligibilityBadges,
  JainBadge,
  PriceDisplay,
} from "@/components/ordering/indicators";

export function Preview({
  profile,
  enabled,
}: {
  profile: Profile;
  enabled: boolean;
}) {
  const [included, setIncluded] = useState(true);
  const results = enabled
    ? samples.map((dish, index) => ({
        dish,
        index,
        ...eligibility(dish, profile),
      }))
    : [];
  const count = results.filter((r) => r.eligible).length;
  const budgetPaise =
    Number.isFinite(profile.budget) && profile.budget > 0
      ? paise(profile.budget)
      : null;

  return (
    <section
      tabIndex={-1}
      id="preview"
      aria-labelledby="preview-title"
      className="min-w-0 scroll-mt-24 rounded-[22px] border border-[#F0DAC7] bg-[var(--ma-tint)] p-4 sm:p-7"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/90 text-[var(--ma-primary)] shadow-2xs">
          <Sparkles size={19} aria-hidden="true" />
        </span>
        <div>
          <h2
            id="preview-title"
            className="ma-display text-xl font-semibold tracking-[-0.02em] text-[var(--ma-ink)]"
          >
            What fits your preferences?
          </h2>
          <p className="text-xs text-[var(--ma-muted)]">
            {enabled
              ? "Live rule check across 6 labeled sample dishes"
              : "Your saved rules apply live on every search in Order"}
          </p>
        </div>
      </div>

      {enabled ? (
        <>
          <div className="mt-5 mb-4 flex items-center gap-5 border-b border-[#EAD2BE]">
            {[true, false].map((show) => {
              const active = included === show;
              const tabCount = show ? count : results.length - count;
              return (
                <button
                  key={String(show)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setIncluded(show)}
                  className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-1 pb-2 text-sm font-semibold transition-colors ${
                    active
                      ? "border-[var(--ma-primary)] text-[var(--ma-primary-hover)]"
                      : "border-transparent text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                  }`}
                >
                  <span>{show ? "Matches" : "Excluded"}</span>
                  <span
                    className={`ma-nums rounded-full px-2 py-0.5 text-xs font-bold ${
                      active
                        ? "bg-[#FAD9C3] text-[var(--ma-primary-hover)]"
                        : "bg-[#EAE0D5] text-[var(--ma-muted)]"
                    }`}
                  >
                    {tabCount}
                  </span>
                </button>
              );
            })}
            <span className="sr-only" role="status">
              {count} of {results.length} sample dishes match
            </span>
          </div>

          <ul className="grid gap-3">
            {results
              .filter((r) => r.eligible === included)
              .map(({ dish, index, matches, exclusions }) => {
                const remainingPaise =
                  included && budgetPaise !== null
                    ? budgetPaise - dish.pricePaise
                    : null;
                return (
                  <li
                    key={dish.name}
                    className="flex min-w-0 items-start gap-3 rounded-2xl border border-[#F2E6DA] bg-[var(--ma-surface)] p-3 shadow-2xs sm:items-center sm:gap-4 sm:p-3.5"
                  >
                    <div
                      aria-hidden="true"
                      className="ma-sample-photo h-16 w-16 shrink-0 rounded-xl sm:h-24 sm:w-24"
                      style={{
                        backgroundPosition: `${(index % 3) * 50}% ${index < 3 ? 0 : 100}%`,
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="flex min-w-0 items-center gap-2 text-[15px] font-bold tracking-[-0.02em] text-[var(--ma-ink)] sm:text-base">
                          <DietaryMark kind={dish.kind} />
                          <span className="truncate">{dish.name}</span>
                          <JainBadge jain={dish.jain} compact />
                        </h3>
                        <PriceDisplay
                          paise={dish.pricePaise}
                          size="md"
                          className="shrink-0"
                        />
                      </div>

                      {remainingPaise !== null && remainingPaise >= 0 && (
                        <p className="ma-nums mt-0.5 text-[11px] font-medium text-[var(--ma-muted)]">
                          {remainingPaise === 0
                            ? "Exact budget match"
                            : `${rupees(remainingPaise)} remaining in budget`}
                        </p>
                      )}

                      <EligibilityBadges
                        eligible={included}
                        matches={matches}
                        exclusions={exclusions}
                        layout="pills"
                      />
                    </div>
                  </li>
                );
              })}

            {!(included ? count : results.length - count) && (
              <li className="rounded-2xl border border-dashed border-[#E4CCB7] bg-white/80 px-5 py-7 text-center text-sm text-[var(--ma-muted)]">
                {included
                  ? "No matches. Try a different budget or check the excluded dishes."
                  : "All sample dishes match your choices."}
              </li>
            )}
          </ul>

          <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-[var(--ma-muted)]">
            <Info
              aria-hidden="true"
              size={15}
              className="mt-0.5 shrink-0 text-[var(--ma-primary)]"
            />
            <span>
              <strong className="font-semibold text-[var(--ma-ink)]">
                Sample menu
              </strong>{" "}
              · Check allergens with the restaurant. Ingredient lists cannot
              guarantee medical safety.
            </span>
          </p>
        </>
      ) : (
        <p className="mt-4 rounded-2xl border border-dashed border-[#E4CCB7] bg-white/75 p-5 text-sm leading-relaxed text-[var(--ma-muted)]">
          Sample preview is hidden in production. Open{" "}
          <strong className="font-semibold text-[var(--ma-ink)]">Order</strong>{" "}
          to browse live restaurant menus filtered by your saved diet, allergen,
          and budget rules.
        </p>
      )}
    </section>
  );
}
