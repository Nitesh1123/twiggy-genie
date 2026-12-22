"use client";

import { Ban, Check, Info, Loader2, Minus, Plus, Store } from "lucide-react";
import { rupees } from "@/lib/preferences";
import { FoodArtwork } from "./food-artwork";
import {
  DietaryMark,
  EligibilityBadges,
  EtaDisplay,
  formatAllergenLabel,
  JainBadge,
  PriceBandIndicator,
  PriceDisplay,
  RatingBadge,
  SpiceLevelIndicator,
} from "./indicators";
import type { DishRecommendation } from "./types";

export interface DishRecommendationCardProps {
  dish: DishRecommendation;
  remainingBudgetPaise?: number;
  onAdd?: (dishId: string) => void;
  onQuantityChange?: (dishId: string, nextQuantity: number) => void;
  busy?: boolean;
  pending?: boolean;
}

export function DishRecommendationCard({
  dish,
  remainingBudgetPaise,
  onAdd,
  onQuantityChange,
  busy = false,
  pending = false,
}: DishRecommendationCardProps) {
  const inCartQty = dish.inCartQuantity ?? 0;
  const closed = dish.isRestaurantOpen === false;
  const rejected = !dish.eligible;
  const actionDisabled = busy || pending || rejected || closed;
  const budgetAfterAdd =
    remainingBudgetPaise !== undefined
      ? remainingBudgetPaise - dish.pricePaise
      : undefined;

  const listedAllergensText =
    dish.allergens === undefined
      ? null
      : dish.allergens === null
        ? "Allergen list unavailable"
        : dish.allergens.length === 0
          ? "No listed allergens"
          : `Lists: ${dish.allergens.map(formatAllergenLabel).join(", ")}`;

  const hasMetaBadges =
    inCartQty > 0 ||
    rejected ||
    closed ||
    dish.jain === true ||
    Boolean(dish.spiceLevel) ||
    (dish.rating !== null &&
      dish.rating !== undefined &&
      Number.isFinite(dish.rating));

  return (
    <article
      aria-label={`${dish.name}${rejected ? " (excluded)" : ""}`}
      className={`ma-enter flex min-w-0 flex-col justify-between rounded-2xl border bg-[var(--ma-surface)] p-4 transition-colors ${
        inCartQty > 0
          ? "border-[var(--ma-cardamom)] shadow-xs"
          : rejected
            ? "border-[#EFC9C5] bg-[#FFFDFC]"
            : "border-[var(--ma-border)] hover:border-[#D9C7B4]"
      }`}
    >
      <div className="min-w-0">
        {/* Top block: original dish illustration + title, restaurant & price */}
        <div className="flex items-start gap-3">
          <div
            className={`shrink-0 transition-opacity ${
              rejected || closed ? "opacity-65 saturate-50" : ""
            }`}
          >
            <FoodArtwork
              dishName={dish.name}
              className="h-[68px] w-[68px] sm:h-[76px] sm:w-[76px]"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="flex min-w-0 flex-1 items-start gap-1.5 text-[15px] font-bold leading-snug tracking-[-0.02em] text-[var(--ma-ink)] sm:text-base">
                <span className="mt-0.5 shrink-0">
                  <DietaryMark kind={dish.kind} />
                </span>
                <span className="line-clamp-2 break-words">{dish.name}</span>
              </h3>

              <div className="shrink-0 text-right">
                <PriceDisplay paise={dish.pricePaise} size="md" />
                {budgetAfterAdd !== undefined &&
                  !rejected &&
                  inCartQty === 0 && (
                    <p
                      className={`ma-nums mt-0.5 text-[11px] font-medium ${
                        budgetAfterAdd < 0
                          ? "text-[var(--ma-error)]"
                          : "text-[var(--ma-muted)]"
                      }`}
                    >
                      {budgetAfterAdd >= 0
                        ? `${rupees(budgetAfterAdd)} left`
                        : `${rupees(Math.abs(budgetAfterAdd))} over`}
                    </p>
                  )}
              </div>
            </div>

            {(dish.restaurantName ||
              dish.etaMinutes !== undefined ||
              dish.priceBand) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ma-muted)]">
                {dish.restaurantName && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <Store size={12} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">{dish.restaurantName}</span>
                  </span>
                )}
                {dish.priceBand && <PriceBandIndicator band={dish.priceBand} />}
                {dish.etaMinutes !== undefined && (
                  <EtaDisplay
                    etaMinutes={dish.etaMinutes}
                    prepMinutes={dish.prepMinutes}
                    travelMinutes={dish.travelMinutes}
                    distanceKm={dish.distanceKm}
                    estimatedDistance={dish.estimatedDistance}
                    compact
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {/* High-signal dish attributes only — no repetitive chrome */}
        {hasMetaBadges && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {inCartQty > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ma-cardamom-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-cardamom)]">
                <Check size={12} aria-hidden="true" />
                <span>In cart ({inCartQty})</span>
              </span>
            )}
            {rejected && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ma-error-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-error)]">
                <Ban size={11} aria-hidden="true" />
                <span>Excluded</span>
              </span>
            )}
            <JainBadge jain={dish.jain} />
            <SpiceLevelIndicator level={dish.spiceLevel} />
            <RatingBadge rating={dish.rating} />
            {closed && (
              <span className="rounded-full bg-[var(--ma-error-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-error)]">
                Restaurant closed
              </span>
            )}
          </div>
        )}

        <EligibilityBadges
          eligible={dish.eligible}
          matches={
            budgetAfterAdd !== undefined &&
            budgetAfterAdd < 0 &&
            inCartQty === 0
              ? dish.matches.filter((m) => !/within.*budget/i.test(m))
              : dish.matches
          }
          exclusions={dish.exclusions}
          layout="pills"
        />

        {listedAllergensText && (
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-[var(--ma-muted)]">
            <Info size={12} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span className="break-words">{listedAllergensText}</span>
          </p>
        )}
      </div>

      {(onAdd || onQuantityChange) && (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2ECE3] pt-3">
          <span className="text-[11px] leading-snug text-[var(--ma-muted)]">
            Illustrative art · Verify allergens with restaurant.
          </span>
          {inCartQty > 0 && onQuantityChange ? (
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--ma-cardamom)] bg-[var(--ma-cardamom-tint)] p-0.5">
              <button
                type="button"
                disabled={busy || pending}
                aria-label={`Decrease quantity of ${dish.name}`}
                onClick={() => onQuantityChange(dish.id, inCartQty - 1)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--ma-cardamom)] transition-colors hover:bg-white/80"
              >
                <Minus size={15} aria-hidden="true" />
              </button>
              <span className="ma-nums min-w-[2ch] text-center text-sm font-bold text-[var(--ma-cardamom)]">
                {pending ? (
                  <Loader2
                    size={14}
                    aria-label="Updating"
                    className="mx-auto animate-spin"
                  />
                ) : (
                  inCartQty
                )}
              </span>
              <button
                type="button"
                disabled={actionDisabled}
                aria-label={`Increase quantity of ${dish.name}`}
                onClick={() => onQuantityChange(dish.id, inCartQty + 1)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--ma-cardamom)] transition-colors hover:bg-white/80"
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={actionDisabled}
              onClick={() => onAdd?.(dish.id)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                rejected || closed
                  ? "border border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)]"
                  : "bg-[var(--ma-primary)] text-white hover:bg-[var(--ma-primary-hover)]"
              }`}
            >
              {pending ? (
                <Loader2
                  size={14}
                  aria-hidden="true"
                  className="animate-spin"
                />
              ) : rejected || closed ? (
                <Ban size={13} aria-hidden="true" />
              ) : (
                <Plus size={14} aria-hidden="true" />
              )}
              <span>
                {pending
                  ? "Adding…"
                  : closed
                    ? "Closed"
                    : rejected
                      ? "Not eligible"
                      : "Add to cart"}
              </span>
            </button>
          )}
        </div>
      )}
    </article>
  );
}
