import { diets, paise, rupees, type Preferences } from "./preferences";

export function starters(
  p: Pick<Preferences, "city" | "diet" | "allergens"> & {
    budgetRupees: number;
  },
  limit: number | undefined,
  returning: boolean,
) {
  const ceiling = Math.min(paise(p.budgetRupees), limit ?? Infinity);
  const avoid = p.allergens.length ? " · avoid " + p.allergens.join(", ") : "";
  return [
    diets[p.diet] + " in " + p.city + " up to " + rupees(ceiling) + avoid,
    "What is the cheapest suitable option?",
    returning ? "What did I order last time?" : "What should I eat right now?",
  ];
}
