import { z } from "zod";
export const diets = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
} as const;
export const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export type Diet = z.infer<typeof dietSchema>;
const groups = {
  peanuts: [
    "peanut",
    "peanuts",
    "groundnut",
    "groundnuts",
    "ground nut",
    "ground nuts",
    "moongphali",
    "peanut butter",
    "peanut oil",
  ],
  milk: [
    "doodh",
    "dudh",
    "dahi",
    "dairy",
    "milk allergy",
    "dairy allergy",
    "milk",
    "paneer",
    "butter",
    "cheese",
    "ghee",
    "yoghurt",
    "yogurt",
    "curd",
    "cream",
  ],
  eggs: ["egg", "eggs", "egg whites"],
  gluten: ["gluten", "wheat", "barley", "rye", "maida"],
  soy: ["soy", "soya", "soybean", "soybeans", "tofu"],
  "tree nuts": [
    "tree nuts",
    "tree nut",
    "almond",
    "almonds",
    "cashew",
    "cashews",
    "walnut",
    "walnuts",
    "pistachio",
    "pistachios",
    "hazelnuts",
  ],
  sesame: ["sesame", "sesame seeds", "til"],
  fish: ["fish"],
  shellfish: ["shellfish", "shrimp", "prawn", "prawns", "crab"],
};
export const allergenOptions = Object.keys(groups);
export function normalize(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, " ");
}
export function canonical(value: string) {
  const key = normalize(value);
  return (
    Object.entries(groups).find(([, names]) => names.includes(key))?.[0] ?? key
  );
}
export const allergenSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(64)
      .transform(canonical)
      .pipe(z.string().trim().min(1).max(64)),
  )
  .max(32)
  .transform((values) => [...new Set(values)]);
const city = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u);
const prefs = {
  diet: dietSchema,
  allergens: allergenSchema,
  city,
  budget: z.number().positive().max(10_000_000).multipleOf(0.01),
};
export const evalSchema = z.strictObject(prefs);
export const profileSchema = z.strictObject({
  ...prefs,
  address: z
    .string()
    .nullable()
    .transform((value) => (value ?? "").trim())
    .refine(
      (value) =>
        value.length === 0 || (value.length >= 5 && value.length <= 300),
    ),
});
export type Preferences = z.infer<typeof evalSchema>;
export type Profile = z.infer<typeof profileSchema>;
export function paise(rupees: number) {
  return Math.round(rupees * 100);
}
export function rupees(amount: number) {
  return (
    "₹" + (amount / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })
  );
}
