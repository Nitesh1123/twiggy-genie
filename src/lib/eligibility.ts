import {
  allergenOptions,
  canonical,
  diets,
  paise,
  rupees,
  type Preferences,
} from "./preferences";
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
