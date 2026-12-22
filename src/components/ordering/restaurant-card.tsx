"use client";

import { ArrowRight, Store } from "lucide-react";
import { FoodArtwork } from "./food-artwork";
import { EtaDisplay, PriceBandIndicator, RatingBadge } from "./indicators";
import type { RestaurantSummary } from "./types";

export interface RestaurantSummaryCardProps {
  restaurant: RestaurantSummary;
  onSelect?: (restaurantId: string) => void;
  disabled?: boolean;
}

/**
 * Compact contextual restaurant summary bound to Codex's Search output.
 * Intentionally omits raw restaurant descriptions (inert/untrusted data).
 */
export function RestaurantSummaryCard({
  restaurant,
  onSelect,
  disabled = false,
}: RestaurantSummaryCardProps) {
  return (
    <article
      className={`ma-enter flex min-w-0 flex-col justify-between rounded-2xl border bg-[var(--ma-surface)] p-4 transition-colors ${
        restaurant.open
          ? "border-[var(--ma-border)] hover:border-[#D9C7B4]"
          : "border-[#EAE3DA] bg-[#FCFBF9] opacity-90"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className={`shrink-0 ${restaurant.open ? "" : "opacity-65 saturate-50"}`}
        >
          <FoodArtwork
            dishName=""
            cuisine={restaurant.cuisine}
            className="h-13 w-13"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="line-clamp-2 break-words text-[15px] font-bold leading-snug tracking-[-0.02em] text-[var(--ma-ink)] sm:text-base">
              {restaurant.name}
            </h3>
            {!restaurant.open && (
              <span className="rounded-full bg-[var(--ma-error-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-error)]">
                Closed
              </span>
            )}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ma-muted)]">
            <span className="inline-flex min-w-0 items-center gap-1">
              <Store size={13} aria-hidden="true" className="shrink-0" />
              <span className="truncate">{restaurant.cuisine}</span>
            </span>
            {restaurant.priceBand && (
              <>
                <span aria-hidden="true">·</span>
                <PriceBandIndicator band={restaurant.priceBand} />
              </>
            )}
          </p>
        </div>

        <RatingBadge rating={restaurant.rating} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2ECE3] pt-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <EtaDisplay
            etaMinutes={restaurant.etaMinutes}
            prepMinutes={restaurant.prepMinutes}
            travelMinutes={restaurant.travelMinutes}
            distanceKm={restaurant.distanceKm}
            estimatedDistance={restaurant.estimatedDistance}
            compact
          />
          <span className="ma-nums rounded-full bg-[var(--ma-cardamom-tint)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ma-cardamom)]">
            {restaurant.eligibleCount} matching{" "}
            {restaurant.eligibleCount === 1 ? "dish" : "dishes"}
          </span>
        </div>

        {onSelect && (
          <button
            type="button"
            disabled={disabled || !restaurant.open}
            onClick={() => onSelect(restaurant.restaurantId)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 text-xs font-semibold text-[var(--ma-ink)] transition-colors hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
          >
            <span>{restaurant.open ? "View menu" : "Unavailable"}</span>
            {restaurant.open && <ArrowRight size={13} aria-hidden="true" />}
          </button>
        )}
      </div>
    </article>
  );
}
