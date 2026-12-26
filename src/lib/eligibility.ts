import {
  allergenOptions,
  canonical,
  diets,
  paise,
  rupees,
  type Diet,
  type Preferences,
} from "./preferences";
import type { DishRecommendation } from "@/components/ordering/types";
export type Dish = {
  name: string;
  pricePaise: number;
  kind: "veg" | "egg" | "meat" | null;
  jain: boolean | null;
  allergens: string[] | null;
  description?: string;
};
const compatible: Record<Preferences["diet"], readonly Dish["kind"][]> = {
  veg: ["veg"],
  jain: ["veg"],
  eggetarian: ["veg", "egg"],
  nonveg: ["veg", "egg", "meat"],
};
export function eligibility(
  dish: Dish,
  preferences: Pick<Preferences, "diet" | "budget" | "allergens">,
) {
  const { diet, budget } = preferences;
  const matches: string[] = [],
    exclusions: string[] = [];
  const listed = dish.allergens?.map(canonical);
  const incompatibleEgg =
    listed?.includes("eggs") && (diet === "veg" || diet === "jain");
  const allowed = compatible[diet].includes(dish.kind);
  if (!allowed || incompatibleEgg)
    exclusions.push(
      !dish.kind
        ? "Diet information missing"
        : dish.kind === "meat"
          ? "Contains meat"
          : "Contains egg",
    );
  else if (diet === "jain" && dish.jain !== true)
    exclusions.push("No verified Jain flag");
  else
    matches.push(
      diet === "nonveg" ? "Fits your diet" : diets[diet] + " friendly",
    );
  if (
    !Number.isSafeInteger(dish.pricePaise) ||
    dish.pricePaise < 0 ||
    !Number.isFinite(budget) ||
    budget <= 0
  )
    exclusions.push("Price or budget unavailable");
  else if (dish.pricePaise > paise(budget))
    exclusions.push(rupees(dish.pricePaise - paise(budget)) + " over budget");
  else matches.push("Within " + rupees(paise(budget)) + " budget");
  const avoid = new Set(preferences.allergens.map(canonical));
  if (avoid.size) {
    if (
      !listed ||
      listed.some((a) => !allergenOptions.includes(a)) ||
      [...avoid].some((a) => !allergenOptions.includes(a))
    )
      exclusions.push("Incomplete allergen information");
    else {
      const conflicts = listed.filter((a) => avoid.has(a));
      if (conflicts.length) exclusions.push("Lists " + conflicts.join(", "));
      else matches.push("No selected allergens listed");
    }
  }
  return { eligible: exclusions.length === 0, matches, exclusions };
}

const reasonCopy: Record<string, string> = {
  closed: "Restaurant is currently closed",
  outside_city: "Outside your selected delivery city",
  diet: "Does not match your dietary preference",
  allergen: "Lists an allergen you avoid",
  unknown_safety: "Incomplete allergen or diet information",
  budget: "Exceeds your active budget",
  price_changed: "Dish price changed",
};

export function commerceReasonLabel(code: string) {
  return reasonCopy[code] ?? code.replace(/_/g, " ");
}

/**
 * Re-evaluates a persisted historical recommendation card against current
 * preferences and active budget. Never leaves "Fits" badges or enabled cart
 * state on dishes that conflict with current preferences; fail-closed (never
 * promotes an already-excluded card back to eligible without live catalog check).
 */
export function reevaluateRecommendation(
  dish: DishRecommendation,
  prefs: { diet: Diet; allergens: string[]; budgetPaise: number },
  remainingBudgetPaise?: number,
): DishRecommendation {
  const kind = dish.kind === "nonveg" ? "meat" : dish.kind;
  const check = eligibility(
    {
      name: dish.name,
      pricePaise: dish.pricePaise,
      kind,
      jain: dish.jain ?? null,
      allergens: dish.allergens ?? null,
    },
    {
      diet: prefs.diet,
      allergens: prefs.allergens,
      budget: prefs.budgetPaise / 100,
    },
  );
  const closed = dish.isRestaurantOpen === false;
  const exclusions = [...check.exclusions];
  if (closed && !exclusions.some((e) => /closed/i.test(e)))
    exclusions.push("Restaurant is currently closed");
  if (!check.eligible || closed) {
    return {
      ...dish,
      eligible: false,
      matches: [],
      exclusions,
    };
  }
  if (!dish.eligible) {
    return {
      ...dish,
      matches: [],
    };
  }
  return {
    ...dish,
    matches: dish.matches.filter(
      (label) =>
        !/within.*budget/i.test(label) ||
        dish.pricePaise <= (remainingBudgetPaise ?? Infinity),
    ),
  };
}
