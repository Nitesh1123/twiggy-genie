import type { ActiveBudgetScope, ActivePreferenceSummary } from "./types";

export interface ResolvedBudgetDisplay {
  savedBudgetPaise: number;
  activeLimitPaise: number;
  hasNarrowerChatLimit: boolean;
  limitLabel: string;
  remainingPaise: number;
  overBudget: boolean;
  pct: number;
}

/**
 * Pure presentation helper distinguishing a saved profile budget from a
 * narrower server-reported conversational spending limit. Uses server-provided
 * remainingAllowancePaise verbatim when supplied (never invents business rules).
 */
export function resolveBudgetDisplay(
  fallbackProfileBudgetPaise: number,
  cartTotalPaise: number,
  scope?: ActiveBudgetScope | null,
): ResolvedBudgetDisplay {
  const savedBudgetPaise =
    scope?.profileBudgetPaise ?? fallbackProfileBudgetPaise;
  const hasNarrowerChatLimit = Boolean(
    scope?.conversationLimitPaise !== null &&
    scope?.conversationLimitPaise !== undefined &&
    scope.conversationLimitPaise > 0 &&
    scope.conversationLimitPaise < savedBudgetPaise,
  );
  const activeLimitPaise = hasNarrowerChatLimit
    ? scope!.conversationLimitPaise!
    : savedBudgetPaise;
  const remainingPaise =
    scope?.remainingAllowancePaise !== null &&
    scope?.remainingAllowancePaise !== undefined
      ? scope.remainingAllowancePaise
      : activeLimitPaise - cartTotalPaise;
  const overBudget = remainingPaise < 0;
  const pct =
    activeLimitPaise > 0
      ? Math.min(100, Math.round((cartTotalPaise / activeLimitPaise) * 100))
      : 0;
  return {
    savedBudgetPaise,
    activeLimitPaise,
    hasNarrowerChatLimit,
    limitLabel: scope?.limitSourceLabel?.trim() || "Chat limit",
    remainingPaise,
    overBudget,
    pct,
  };
}

/**
 * Generates readable, profile-aware starter prompts covering all four diets
 * (veg, jain, eggetarian, nonveg) and any active budget without ever
 * suggesting a rupee amount above the customer's saved budget.
 */
export function buildProfileAwareSuggestions(
  preferences: Pick<ActivePreferenceSummary, "diet" | "budgetRupees">,
): string[] {
  const cap = Math.max(1, Math.round(preferences.budgetRupees));
  const formattedCap = `₹${cap.toLocaleString("en-IN")}`;
  const dietDishPrompt: Record<ActivePreferenceSummary["diet"], string> = {
    veg: `Vegetarian dishes under ${formattedCap}`,
    jain: `Jain-friendly dishes under ${formattedCap}`,
    eggetarian: `Egg or veg dishes under ${formattedCap}`,
    nonveg: `Popular meals under ${formattedCap}`,
  };
  return [
    dietDishPrompt[preferences.diet],
    "What is the cheapest suitable option?",
    `Quickest open option within ${formattedCap}`,
    "Help me choose",
  ];
}
