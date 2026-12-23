/**
 * Pure presentation & privacy helpers for Prompt 07F (Preference Memory &
 * India Time-of-Day Contextual Ordering).
 *
 * Never fabricates order history, popularity metrics, or weather claims.
 * Strictly enforces guest-mode suppression of personal history and preserves
 * server authority over eligibility and integer-paise pricing.
 */
import { rupees } from "@/lib/preferences";
import type {
  ActivePreferenceSummary,
  MealPeriod,
  PersonalizationContext,
  PreviousOrderSummary,
  ReorderBlockingCode,
} from "./types";

export const MEAL_PERIOD_META: Record<
  MealPeriod,
  {
    label: string;
    heading: string;
    istLabel: string;
    defaultPrompt: string;
  }
> = {
  breakfast: {
    label: "Breakfast",
    heading: "Something for breakfast?",
    istLabel: "Breakfast · IST",
    defaultPrompt: "Show open breakfast options matching my preferences",
  },
  lunch: {
    label: "Lunch",
    heading: "Something for lunch?",
    istLabel: "Lunch · IST",
    defaultPrompt: "Show open lunch dishes matching my preferences",
  },
  evening_snacks: {
    label: "Evening snacks",
    heading: "Craving evening snacks?",
    istLabel: "Evening snacks · IST",
    defaultPrompt: "Show open evening snacks under my budget",
  },
  dinner: {
    label: "Dinner",
    heading: "Something for dinner?",
    istLabel: "Dinner · IST",
    defaultPrompt: "Show open dinner dishes matching my preferences",
  },
  late_night: {
    label: "Late-night",
    heading: "Late-night meal?",
    istLabel: "Late-night · IST",
    defaultPrompt: "Show kitchens currently open for a late-night meal",
  },
};

const REORDER_BLOCKING_LABELS: Record<ReorderBlockingCode, string> = {
  unavailable: "Dish currently unavailable",
  closed: "Restaurant is currently closed",
  outside_city: "Outside your current delivery city",
  diet: "No longer matches your dietary preference",
  allergen: "Lists an allergen in your updated profile",
  unknown_safety: "Missing verified diet or allergen details",
  budget: "Exceeds your current active budget",
};

export function formatReorderBlockingReason(code: ReorderBlockingCode): string {
  return REORDER_BLOCKING_LABELS[code];
}

/**
 * Formats an authoritative integer-paise price delta between a historical order
 * item and its current revalidated catalog price.
 */
export function formatPriceDeltaLabel(
  previousPaise: number,
  currentPaise: number | null,
): string | null {
  if (currentPaise === null || currentPaise === previousPaise) return null;
  const diff = currentPaise - previousPaise;
  if (diff > 0) return `+${rupees(diff)} since last order`;
  return `-${rupees(Math.abs(diff))} since last order`;
}

/**
 * Hard privacy boundary: personal order history is NEVER displayed to guests
 * or when personalization is turned off.
 */
export function canDisplayPersonalHistory(
  accountMode: ActivePreferenceSummary["accountMode"],
  context?: PersonalizationContext | null,
): boolean {
  return accountMode === "account" && Boolean(context?.enabled);
}

/**
 * Returns true only when the authenticated customer has genuine server-backed
 * completed order history (never true for new users).
 */
export function hasPersonalHistory(
  context?: PersonalizationContext | null,
): boolean {
  if (!context || context.completedOrderCount <= 0) return false;
  return (
    context.recentOrders.length > 0 ||
    context.frequentDishes.length > 0 ||
    context.frequentRestaurants.length > 0
  );
}

/**
 * Builds a safe review-only conversational prompt for a prior order. Never
 * instructs the assistant to place or approve checkout directly.
 */
export function buildReviewReorderPrompt(order: PreviousOrderSummary): string {
  const eligibleItems = order.items.filter(
    (item) => item.currentlyAvailable && item.currentlyEligible,
  );
  const summary = eligibleItems
    .map((item) => `${item.previousQuantity} × ${item.dishName}`)
    .join(", ");
  if (!summary) {
    return `Find currently available dishes similar to my past order from ${order.restaurantName}`;
  }
  return `Check current availability, pricing, and my preferences to review ${summary} from ${order.restaurantName} in my cart`;
}

/**
 * Builds a safe discovery prompt when a historical dish or restaurant cannot be
 * reordered under current availability or updated user preferences.
 */
export function buildFindSimilarPrompt(target: {
  dishName?: string;
  restaurantName: string;
  cuisine?: string;
}): string {
  if (target.dishName) {
    return `Find open dishes similar to ${target.dishName} that fit my current diet, allergens, and budget`;
  }
  if (target.cuisine) {
    return `Find open ${target.cuisine} options similar to ${target.restaurantName} matching my current preferences`;
  }
  return `Find open restaurants similar to ${target.restaurantName} matching my current preferences`;
}
