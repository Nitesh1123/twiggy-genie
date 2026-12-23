"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  EyeOff,
  History,
  Info,
  Moon,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Store,
  Sun,
  Sunset,
} from "lucide-react";
import { rupees } from "@/lib/preferences";
import { DishRecommendationCard } from "./dish-card";
import { FoodArtwork } from "./food-artwork";
import {
  DietaryMark,
  EtaDisplay,
  formatAllergenLabel,
  JainBadge,
  PriceDisplay,
  SpiceLevelIndicator,
} from "./indicators";
import {
  buildFindSimilarPrompt,
  buildReviewReorderPrompt,
  canDisplayPersonalHistory,
  formatPriceDeltaLabel,
  formatReorderBlockingReason,
  hasPersonalHistory,
  MEAL_PERIOD_META,
} from "./memory";
import type {
  ActivePreferenceSummary,
  FrequentDishMemory,
  FrequentRestaurantMemory,
  MealPeriod,
  PersonalizationContext,
  PreviousOrderSummary,
  ReorderEligibilityStatus,
  TimeOfDaySuggestions,
} from "./types";

function PeriodIcon({ period }: { period: MealPeriod }) {
  if (period === "breakfast" || period === "lunch") {
    return (
      <Sun
        size={15}
        aria-hidden="true"
        className="shrink-0 text-[var(--ma-primary)]"
      />
    );
  }
  if (period === "evening_snacks") {
    return (
      <Sunset
        size={15}
        aria-hidden="true"
        className="shrink-0 text-[var(--ma-turmeric)]"
      />
    );
  }
  return (
    <Moon
      size={15}
      aria-hidden="true"
      className="shrink-0 text-[var(--ma-primary)]"
    />
  );
}

const reorderStatusBadge: Record<
  ReorderEligibilityStatus,
  { label: string; cls: string }
> = {
  eligible: {
    label: "Ready to review",
    cls: "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]",
  },
  eligible_price_changed: {
    label: "Price updated",
    cls: "bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]",
  },
  partially_eligible: {
    label: "Partially eligible",
    cls: "bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]",
  },
  unavailable: {
    label: "Cannot reorder as-is",
    cls: "bg-[var(--ma-error-tint)] text-[var(--ma-error)]",
  },
};

export interface PreviousOrderCardProps {
  order: PreviousOrderSummary;
  onReviewReorder?: (order: PreviousOrderSummary) => void;
  onFindSimilar?: (prompt: string) => void;
  busy?: boolean;
}

/**
 * Reusable previous completed-order card with authoritative revalidated
 * pricing, current availability, and explicit safety/preference explanations.
 * Never immediately places an order.
 */
export function PreviousOrderCard({
  order,
  onReviewReorder,
  onFindSimilar,
  busy = false,
}: PreviousOrderCardProps) {
  const badge = reorderStatusBadge[order.reorderStatus];
  const eligibleItemCount = order.items.filter(
    (item) => item.currentlyAvailable && item.currentlyEligible,
  ).length;
  const canReview =
    order.restaurantOpen &&
    order.reorderStatus !== "unavailable" &&
    eligibleItemCount > 0;
  const totalDelta =
    order.reorderStatus === "partially_eligible"
      ? null
      : formatPriceDeltaLabel(
          order.previousTotalPaise,
          order.currentTotalPaise,
        );
  const primaryDishName = order.items[0]?.dishName ?? "";

  return (
    <article
      aria-label={`Previous order from ${order.restaurantName}`}
      className={`ma-enter flex min-w-0 flex-col justify-between rounded-2xl border bg-[var(--ma-surface)] p-4 transition-colors ${
        canReview
          ? "border-[var(--ma-border)] hover:border-[#D9C7B4]"
          : "border-[#EED1CC] bg-[#FFFDFC]"
      }`}
    >
      <div className="min-w-0 space-y-3">
        {/* Restaurant & revalidated status header */}
        <div className="flex items-start gap-3">
          <div
            className={`shrink-0 ${canReview ? "" : "opacity-65 saturate-50"}`}
          >
            <FoodArtwork
              dishName={primaryDishName}
              cuisine={order.cuisine}
              className="h-14 w-14"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
              >
                {order.reorderStatus === "eligible" ? (
                  <CheckCircle2 size={11} aria-hidden="true" />
                ) : order.reorderStatus === "unavailable" ? (
                  <Ban size={11} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={11} aria-hidden="true" />
                )}
                <span>{badge.label}</span>
              </span>
              {!order.restaurantOpen && (
                <span className="rounded-full bg-[var(--ma-error-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-error)]">
                  Closed now
                </span>
              )}
              {order.completedLabel && (
                <span className="text-[11px] text-[var(--ma-muted)]">
                  · {order.completedLabel}
                </span>
              )}
            </div>

            <h3 className="mt-1 line-clamp-1 break-words text-[15px] font-bold leading-snug text-[var(--ma-ink)]">
              {order.restaurantName}
            </h3>

            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--ma-muted)]">
              {order.cuisine && (
                <span className="inline-flex items-center gap-1">
                  <Store size={12} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">{order.cuisine}</span>
                </span>
              )}
              {order.restaurantOpen && order.etaMinutes !== undefined && (
                <EtaDisplay etaMinutes={order.etaMinutes} compact />
              )}
            </div>
          </div>
        </div>

        {/* Line-by-line historical items rechecked against current catalog & profile */}
        <ul className="divide-y divide-[#F1EAE0] rounded-xl border border-[#EFE7DC] bg-[var(--ma-paper)] px-3 py-1">
          {order.items.map((item) => {
            const itemBlocked =
              !item.currentlyAvailable || !item.currentlyEligible;
            const deltaLabel = formatPriceDeltaLabel(
              item.previousUnitPaise,
              item.currentUnitPaise,
            );
            const reasons =
              item.eligibilityReasons.length > 0
                ? item.eligibilityReasons
                : item.blockingCodes.map(formatReorderBlockingReason);

            return (
              <li key={item.itemId} className="space-y-1 py-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-1.5">
                    <span className="mt-0.5 shrink-0">
                      <DietaryMark kind={item.kind} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`break-words font-semibold ${
                            itemBlocked
                              ? "text-[var(--ma-muted)] line-through"
                              : "text-[var(--ma-ink)]"
                          }`}
                        >
                          <span className="ma-nums mr-1 font-bold text-[var(--ma-primary-hover)]">
                            {item.previousQuantity}×
                          </span>
                          {item.dishName}
                        </span>
                        <JainBadge jain={item.jain} compact />
                      </div>
                    </div>
                  </div>

                  <div className="ma-nums shrink-0 text-right">
                    {item.currentUnitPaise !== null ? (
                      <div className="flex flex-col items-end">
                        <span className="font-bold text-[var(--ma-ink)]">
                          {rupees(
                            item.currentUnitPaise * item.previousQuantity,
                          )}
                        </span>
                        {item.priceChanged && (
                          <span className="text-[11px] text-[var(--ma-muted)] line-through">
                            {rupees(
                              item.previousUnitPaise * item.previousQuantity,
                            )}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-[var(--ma-error)]">
                        Unavailable
                      </span>
                    )}
                  </div>
                </div>

                {deltaLabel && (
                  <p className="ma-nums pl-5 text-[11px] font-medium text-[var(--ma-turmeric-ink)]">
                    Current price revalidated ({deltaLabel})
                  </p>
                )}

                {reasons.length > 0 && (
                  <ul className="flex flex-wrap gap-1 pl-5">
                    {reasons.map((reason) => (
                      <li
                        key={reason}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          itemBlocked
                            ? "bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
                            : "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
                        }`}
                      >
                        {reason}
                      </li>
                    ))}
                  </ul>
                )}

                {item.allergens && item.allergens.length > 0 && (
                  <p className="pl-5 text-[11px] text-[var(--ma-muted)]">
                    Lists: {item.allergens.map(formatAllergenLabel).join(", ")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        {/* Order-level revalidation notes */}
        {order.statusReasons.length > 0 && (
          <ul className="space-y-1 text-xs">
            {order.statusReasons.map((reason) => (
              <li
                key={reason}
                className={`flex items-start gap-1.5 font-medium ${
                  order.reorderStatus === "unavailable"
                    ? "text-[var(--ma-error)]"
                    : "text-[var(--ma-turmeric-ink)]"
                }`}
              >
                <ShieldAlert
                  size={13}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Current verified total vs previous total */}
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-[#F2ECE3] pt-2.5 text-xs">
          <span className="text-[var(--ma-muted)]">{order.basisLabel}</span>
          <div className="ma-nums text-right">
            {order.currentTotalPaise !== null ? (
              <>
                <span className="text-[11px] text-[var(--ma-muted)]">
                  {order.reorderStatus === "partially_eligible"
                    ? "Current eligible total "
                    : "Current total "}
                </span>
                <PriceDisplay paise={order.currentTotalPaise} size="sm" />
                {totalDelta && (
                  <span className="ml-1.5 text-[11px] font-medium text-[var(--ma-turmeric-ink)]">
                    ({totalDelta})
                  </span>
                )}
              </>
            ) : (
              <span className="text-[11px] text-[var(--ma-muted)]">
                Previously {rupees(order.previousTotalPaise)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Actions: Review again (never instant placement) + Find something similar */}
      <div className="mt-3 space-y-2 border-t border-[#F2ECE3] pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {canReview && onReviewReorder && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onReviewReorder(order)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--ma-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)]"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>
                {order.reorderStatus === "partially_eligible"
                  ? `Review ${eligibleItemCount} eligible`
                  : "Review again"}
              </span>
            </button>
          )}
          {onFindSimilar && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onFindSimilar(
                  buildFindSimilarPrompt({
                    dishName: primaryDishName || undefined,
                    restaurantName: order.restaurantName,
                    cuisine: order.cuisine,
                  }),
                )
              }
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold transition-colors ${
                canReview
                  ? "border border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-ink)] hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
                  : "flex-1 bg-[var(--ma-primary)] text-white hover:bg-[var(--ma-primary-hover)]"
              }`}
            >
              <Search size={13} aria-hidden="true" />
              <span>Find something similar</span>
            </button>
          )}
        </div>
        <p className="text-[11px] leading-snug text-[var(--ma-muted)]">
          Checks current diet, allergens, budget, and prices before checkout —
          never places an order immediately.
        </p>
      </div>
    </article>
  );
}

export function FrequentDishCard({
  dish,
  onReviewDish,
  onFindSimilar,
  busy = false,
}: {
  dish: FrequentDishMemory;
  onReviewDish?: (dish: FrequentDishMemory) => void;
  onFindSimilar?: (prompt: string) => void;
  busy?: boolean;
}) {
  const canReview =
    dish.restaurantOpen && dish.currentlyAvailable && dish.currentlyEligible;
  const deltaLabel = formatPriceDeltaLabel(
    dish.previousUnitPaise,
    dish.currentUnitPaise,
  );
  const reasons =
    dish.eligibilityReasons.length > 0
      ? dish.eligibilityReasons
      : dish.blockingCodes.map(formatReorderBlockingReason);

  return (
    <article
      aria-label={`Previously ordered ${dish.dishName}`}
      className={`ma-enter flex min-w-0 flex-col justify-between rounded-2xl border bg-[var(--ma-surface)] p-3.5 transition-colors ${
        canReview
          ? "border-[var(--ma-border)] hover:border-[#D9C7B4]"
          : "border-[#EED1CC] bg-[#FFFDFC]"
      }`}
    >
      <div className="min-w-0 space-y-2">
        <div className="flex items-start gap-3">
          <div
            className={`shrink-0 ${canReview ? "" : "opacity-65 saturate-50"}`}
          >
            <FoodArtwork
              dishName={dish.dishName}
              cuisine={dish.cuisine}
              className="h-14 w-14"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="flex min-w-0 flex-1 items-start gap-1.5 text-sm font-bold leading-snug text-[var(--ma-ink)]">
                <span className="mt-0.5 shrink-0">
                  <DietaryMark kind={dish.kind} />
                </span>
                <span className="line-clamp-2 break-words">
                  {dish.dishName}
                </span>
              </h3>
              <div className="ma-nums shrink-0 text-right">
                {dish.currentUnitPaise !== null ? (
                  <>
                    <PriceDisplay paise={dish.currentUnitPaise} size="sm" />
                    {dish.priceChanged && (
                      <p className="text-[10px] text-[var(--ma-muted)] line-through">
                        {rupees(dish.previousUnitPaise)}
                      </p>
                    )}
                  </>
                ) : (
                  <span className="text-[11px] font-semibold text-[var(--ma-error)]">
                    Unavailable
                  </span>
                )}
              </div>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ma-muted)]">
              <span className="truncate">{dish.restaurantName}</span>
              <span aria-hidden="true">·</span>
              <span className="ma-nums font-medium text-[var(--ma-ink)]">
                Ordered {dish.orderCount}×
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <JainBadge jain={dish.jain} compact />
          <SpiceLevelIndicator level={dish.spiceLevel} compact />
          {!dish.restaurantOpen && (
            <span className="rounded-full bg-[var(--ma-error-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-error)]">
              Closed now
            </span>
          )}
          {deltaLabel && (
            <span className="ma-nums rounded-full bg-[var(--ma-turmeric-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--ma-turmeric-ink)]">
              {deltaLabel}
            </span>
          )}
        </div>

        {reasons.length > 0 && (
          <ul className="flex flex-wrap gap-1">
            {reasons.map((reason) => (
              <li
                key={reason}
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  canReview
                    ? "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
                    : "bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
                }`}
              >
                {reason}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F2ECE3] pt-2.5">
        {canReview && onReviewDish ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onReviewDish(dish)}
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--ma-primary)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)]"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Review again</span>
          </button>
        ) : (
          onFindSimilar && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onFindSimilar(
                  buildFindSimilarPrompt({
                    dishName: dish.dishName,
                    restaurantName: dish.restaurantName,
                    cuisine: dish.cuisine,
                  }),
                )
              }
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 text-xs font-semibold text-[var(--ma-ink)] transition-colors hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
            >
              <Search size={12} aria-hidden="true" />
              <span>Find something similar</span>
            </button>
          )
        )}
      </div>
    </article>
  );
}

export function TimeOfDaySection({
  suggestions,
  remainingBudgetPaise,
  pendingDishId,
  onAddDish,
  onDishQuantityChange,
  onSelectPrompt,
  onEditPreferences,
  hideHeader = false,
  busy = false,
}: {
  suggestions: TimeOfDaySuggestions;
  remainingBudgetPaise?: number;
  pendingDishId?: string | null;
  onAddDish?: (dishId: string) => void;
  onDishQuantityChange?: (dishId: string, next: number) => void;
  onSelectPrompt?: (prompt: string) => void;
  onEditPreferences?: () => void;
  hideHeader?: boolean;
  busy?: boolean;
}) {
  const meta = MEAL_PERIOD_META[suggestions.period];
  const prompts =
    suggestions.prompts && suggestions.prompts.length > 0
      ? suggestions.prompts
      : [meta.defaultPrompt];

  return (
    <div className="space-y-3">
      {!hideHeader && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ma-primary-hover)]">
              <PeriodIcon period={suggestions.period} />
              <span>{suggestions.periodLabel || meta.istLabel}</span>
            </div>
            <h3 className="ma-display mt-0.5 text-lg font-semibold text-[var(--ma-ink)]">
              {meta.heading}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--ma-muted)]">
              {suggestions.basisLabel}
            </p>
          </div>
        </div>
      )}

      {suggestions.dishes.length > 0 ? (
        <div
          className={`grid grid-cols-1 gap-3 ${
            suggestions.dishes.length > 1 ? "sm:grid-cols-2" : "max-w-xl"
          }`}
        >
          {suggestions.dishes.map((dish) => (
            <DishRecommendationCard
              key={dish.id}
              dish={dish}
              remainingBudgetPaise={remainingBudgetPaise}
              onAdd={onAddDish}
              onQuantityChange={onDishQuantityChange}
              busy={busy}
              pending={pendingDishId === dish.id}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#DFD6C9] bg-[var(--ma-paper)] px-4 py-4 text-xs text-[var(--ma-muted)]">
          <p className="font-semibold text-[var(--ma-ink)]">
            No open {meta.label.toLowerCase()} matches fit your current
            preferences right now.
          </p>
          <p className="mt-1 leading-relaxed">
            Genie only shows currently open kitchens that pass your diet,
            allergen, and budget rules. Try adjusting your preferences or asking
            for another time or budget.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {onEditPreferences && (
              <button
                type="button"
                onClick={onEditPreferences}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-surface)] px-3.5 text-xs font-semibold text-[var(--ma-ink)] hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
              >
                <span>Review preferences</span>
              </button>
            )}
            {onSelectPrompt &&
              prompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectPrompt(prompt)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E7D5C4] bg-[var(--ma-tint)] px-3.5 text-xs font-semibold text-[var(--ma-primary-hover)] hover:border-[var(--ma-primary)]"
                >
                  <Sparkles size={12} aria-hidden="true" />
                  <span>{prompt}</span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

type MemoryTab = "orders" | "frequent" | "time";

export interface PersonalizedOrderingPanelProps {
  preferences: ActivePreferenceSummary;
  personalization?: PersonalizationContext | null;
  hasActiveConversation?: boolean;
  remainingBudgetPaise?: number;
  pendingDishId?: string | null;
  onReviewReorder?: (order: PreviousOrderSummary) => void;
  onReviewFrequentDish?: (dish: FrequentDishMemory) => void;
  onSelectRestaurant?: (restaurantId: string) => void;
  onAddDish?: (dishId: string) => void;
  onDishQuantityChange?: (dishId: string, next: number) => void;
  onFindSimilar?: (prompt: string) => void;
  onEditPreferences?: () => void;
  onTogglePersonalization?: (nextEnabled: boolean) => void;
  busy?: boolean;
}

/**
 * Compact, privacy-first returning-customer & IST time-of-day ordering panel.
 *
 * - Strictly suppresses personal history for guests (accountMode !== "account").
 * - Never fabricates previous orders for new customers (completedOrderCount === 0).
 * - Keeps the main conversation unobstructed by collapsing cleanly once a chat starts.
 */
export function PersonalizedOrderingPanel({
  preferences,
  personalization,
  hasActiveConversation = false,
  remainingBudgetPaise,
  pendingDishId,
  onReviewReorder,
  onReviewFrequentDish,
  onSelectRestaurant,
  onAddDish,
  onDishQuantityChange,
  onFindSimilar,
  onEditPreferences,
  onTogglePersonalization,
  busy = false,
}: PersonalizedOrderingPanelProps) {
  const showPersonalHistory =
    canDisplayPersonalHistory(preferences.accountMode, personalization) &&
    hasPersonalHistory(personalization);

  const hasTimeOfDay = Boolean(personalization?.timeOfDay);
  const showDisabledNotice =
    preferences.accountMode === "account" &&
    Boolean(personalization) &&
    !personalization!.enabled &&
    personalization!.canTogglePersonalization;

  const hasOrders =
    showPersonalHistory && (personalization?.recentOrders.length ?? 0) > 0;
  const hasFrequent =
    showPersonalHistory &&
    ((personalization?.frequentDishes.length ?? 0) > 0 ||
      (personalization?.frequentRestaurants.length ?? 0) > 0);

  const defaultTab: MemoryTab = hasOrders
    ? "orders"
    : hasFrequent
      ? "frequent"
      : "time";

  const [selectedTab, setSelectedTab] = useState<MemoryTab>(defaultTab);
  const [expanded, setExpanded] = useState(!hasActiveConversation);

  if (!showPersonalHistory && !hasTimeOfDay && !showDisabledNotice) {
    return null;
  }

  const activeTab: MemoryTab =
    selectedTab === "orders" && hasOrders
      ? "orders"
      : selectedTab === "frequent" && hasFrequent
        ? "frequent"
        : selectedTab === "time" && hasTimeOfDay
          ? "time"
          : defaultTab;

  const timeMeta = personalization?.timeOfDay
    ? MEAL_PERIOD_META[personalization.timeOfDay.period]
    : null;

  const headingTitle = showPersonalHistory
    ? "Your usual?"
    : timeMeta
      ? timeMeta.heading
      : "Personalization paused";

  const explanationText = showPersonalHistory
    ? personalization!.explanation || "Based on your previous completed orders."
    : personalization?.timeOfDay?.basisLabel ||
      "Order-history personalization is off. You can re-enable it anytime.";

  const handleReviewReorder =
    onReviewReorder ??
    (onFindSimilar
      ? (order: PreviousOrderSummary) =>
          onFindSimilar(buildReviewReorderPrompt(order))
      : undefined);

  const handleReviewFrequentDish =
    onReviewFrequentDish ??
    (onFindSimilar
      ? (dish: FrequentDishMemory) =>
          onFindSimilar(
            `Check current availability, pricing, and my preferences to review 1 × ${dish.dishName} from ${dish.restaurantName} in my cart`,
          )
      : undefined);

  const availableTabs: { id: MemoryTab; label: string }[] = [
    ...(hasOrders ? [{ id: "orders" as const, label: "Order again" }] : []),
    ...(hasFrequent
      ? [{ id: "frequent" as const, label: "Previously enjoyed" }]
      : []),
    ...(hasTimeOfDay && timeMeta
      ? [{ id: "time" as const, label: timeMeta.label }]
      : []),
  ];

  return (
    <section
      aria-label={
        showPersonalHistory
          ? "Personalized reorder and contextual suggestions"
          : "Contextual meal-time suggestions"
      }
      className="ma-enter rounded-[22px] border border-[var(--ma-border)] bg-[var(--ma-surface)] shadow-2xs"
    >
      {/* Compact header bar with transparency explanation & opt-out control */}
      <div className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--ma-tint)] text-[var(--ma-primary)]">
            {showPersonalHistory ? (
              <History size={16} aria-hidden="true" />
            ) : personalization?.timeOfDay ? (
              <PeriodIcon period={personalization.timeOfDay.period} />
            ) : (
              <EyeOff size={16} aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="ma-display text-base font-semibold leading-tight text-[var(--ma-ink)] sm:text-lg">
                {headingTitle}
              </h2>
              {personalization?.timeOfDay && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#EFD6C1] bg-[var(--ma-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-primary-hover)]">
                  <Clock size={11} aria-hidden="true" />
                  <span>{personalization.timeOfDay.periodLabel}</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 flex items-start gap-1 text-xs text-[var(--ma-muted)]">
              <Info size={12} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span className="break-words">{explanationText}</span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {preferences.accountMode === "account" &&
            (showPersonalHistory || showDisabledNotice) &&
            personalization?.canTogglePersonalization &&
            onTogglePersonalization && (
              <button
                type="button"
                disabled={busy}
                aria-pressed={personalization.enabled}
                onClick={() =>
                  onTogglePersonalization(!personalization.enabled)
                }
                className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3 text-xs font-semibold text-[var(--ma-muted)] transition-colors hover:border-[var(--ma-primary)] hover:text-[var(--ma-ink)]"
              >
                <EyeOff size={12} aria-hidden="true" />
                <span>
                  {personalization.enabled ? "Pause memory" : "Turn on memory"}
                </span>
              </button>
            )}

          {(showPersonalHistory || hasTimeOfDay) && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3 text-xs font-semibold text-[var(--ma-ink)] transition-colors hover:border-[var(--ma-primary)]"
            >
              <span>{expanded ? "Hide" : "Show"}</span>
              {expanded ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && (showPersonalHistory || hasTimeOfDay) && (
        <div className="space-y-4 border-t border-[#F2ECE3] px-4 pb-4 pt-3.5 sm:px-5">
          {availableTabs.length > 1 && (
            <div
              role="tablist"
              aria-label="Personalized suggestion views"
              className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] p-1"
            >
              {availableTabs.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setSelectedTab(tab.id)}
                    className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
                      selected
                        ? "bg-[var(--ma-surface)] text-[var(--ma-ink)] shadow-2xs"
                        : "text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Tab 1: Previous completed orders (revalidated) */}
          {activeTab === "orders" && hasOrders && (
            <div
              className={`grid grid-cols-1 gap-3 ${
                personalization!.recentOrders.length > 1 ? "sm:grid-cols-2" : ""
              }`}
            >
              {personalization!.recentOrders.map((order) => (
                <PreviousOrderCard
                  key={order.orderId}
                  order={order}
                  onReviewReorder={handleReviewReorder}
                  onFindSimilar={onFindSimilar}
                  busy={busy}
                />
              ))}
            </div>
          )}

          {/* Tab 2: Frequently ordered dishes & frequently selected restaurants */}
          {activeTab === "frequent" && hasFrequent && (
            <div className="space-y-4">
              {personalization!.frequentDishes.length > 0 && (
                <div
                  className={`grid grid-cols-1 gap-3 ${
                    personalization!.frequentDishes.length > 1
                      ? "sm:grid-cols-2"
                      : ""
                  }`}
                >
                  {personalization!.frequentDishes.map((dish) => (
                    <FrequentDishCard
                      key={`${dish.restaurantId}-${dish.itemId}`}
                      dish={dish}
                      onReviewDish={handleReviewFrequentDish}
                      onFindSimilar={onFindSimilar}
                      busy={busy}
                    />
                  ))}
                </div>
              )}

              {personalization!.frequentRestaurants.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--ma-muted)]">
                    Kitchens you’ve ordered from before
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {personalization!.frequentRestaurants.map(
                      (rest: FrequentRestaurantMemory) => {
                        const canSelect = Boolean(
                          rest.restaurantOpen &&
                          (onSelectRestaurant || onFindSimilar),
                        );
                        return (
                          <button
                            key={rest.restaurantId}
                            type="button"
                            disabled={busy || !canSelect}
                            onClick={() => {
                              if (onSelectRestaurant) {
                                onSelectRestaurant(rest.restaurantId);
                              } else if (onFindSimilar) {
                                onFindSimilar(
                                  `Show open dishes from ${rest.restaurantName} matching my preferences`,
                                );
                              }
                            }}
                            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-xs transition-colors ${
                              rest.restaurantOpen
                                ? "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-ink)] hover:border-[var(--ma-primary)] hover:bg-[var(--ma-tint)]"
                                : "border-[#EAE3DA] bg-[#FAF8F5] text-[var(--ma-muted)]"
                            }`}
                          >
                            <Store
                              size={14}
                              aria-hidden="true"
                              className="shrink-0 text-[var(--ma-primary)]"
                            />
                            <span className="min-w-0">
                              <span className="block font-bold">
                                {rest.restaurantName}
                              </span>
                              <span className="ma-nums block text-[11px] text-[var(--ma-muted)]">
                                Ordered {rest.orderCount}× ·{" "}
                                {rest.restaurantOpen
                                  ? `${rest.eligibleDishCount} matching dishes`
                                  : "Closed now"}
                              </span>
                            </span>
                            {rest.restaurantOpen && (
                              <ArrowRight
                                size={13}
                                aria-hidden="true"
                                className="shrink-0 text-[var(--ma-primary)]"
                              />
                            )}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Contextual India time-of-day suggestions */}
          {activeTab === "time" && personalization?.timeOfDay && (
            <TimeOfDaySection
              suggestions={personalization.timeOfDay}
              remainingBudgetPaise={remainingBudgetPaise}
              pendingDishId={pendingDishId}
              onAddDish={onAddDish}
              onDishQuantityChange={onDishQuantityChange}
              onSelectPrompt={onFindSimilar}
              onEditPreferences={onEditPreferences}
              hideHeader={!showPersonalHistory}
              busy={busy}
            />
          )}
        </div>
      )}
    </section>
  );
}
