import type { MealPeriod } from "@/components/ordering/types";
export const mealTerms: Record<MealPeriod, RegExp> = {
  breakfast:
    /\b(idli|dosa|upma|poha|paratha|uttapam|omelette|chai|coffee|puri|pancake|toast)\b/i,
  lunch: /\b(thali|rice|biryani|dal|rajma|khichdi|meal|bowl|curry)\b/i,
  evening_snacks:
    /\b(chaat|samosa|pakora|roll|momo|momos|vada|sandwich|tikki|fries|chai|kebab)\b/i,
  dinner:
    /\b(biryani|roti|naan|curry|paneer|dal|thali|noodles|pizza|masala)\b/i,
  late_night: /\b(roll|wrap|dosa|sandwich|noodles|khichdi|soup|burger)\b/i,
};

export function mealFor(t: string): MealPeriod | undefined {
  if (/\b(breakfast|nashta|naashta|nasta)\b/.test(t)) return "breakfast";
  if (/\b(lunch|dopahar|dopehar)\b/.test(t)) return "lunch";
  if (/\bsnacks?\b/.test(t)) return "evening_snacks";
  if (/\b(supper|dinner)\b/.test(t)) return "dinner";
}
// Remove only a spice modifier. An independent negation still blocks edits.
export function mildRequest(t: string) {
  if (/\b(add|put|remove|replace|update|set|change|order|checkout)\b/.test(t))
    return t;
  return t.replace(
    /\b(?:zyada|jyada|bahut) (?:mirch|mirchi|teekha|tikha|spicy) (?:mat (?:rakhna|karna|daalna|daalo)|nahi)\b/g,
    "mild",
  );
}
export function location(t: string) {
  return t.match(
    /\bin ([a-z]+)(?= *(?:$|,|under\b|below\b|within\b|without\b|please\b|for (?:lunch|dinner|breakfast)\b))/,
  )?.[1];
}
export function topic(t: string) {
  const city = location(t);
  return (city ? t.replace("in " + city, " ") : t)
    .replace(/\bonly (?=breakfast\b|snacks?\b|lunch\b|dinner\b|nashta\b)/g, "")
    .replace(/\b(breakfast|snacks?|lunch|dinner|nashta) only\b/g, "$1")
    .replace(
      /\bbina (?:tree nuts?|[a-z]+)(?: (?:aur|and|or) (?:tree nuts?|[a-z]+))*(?: wal[aie]\b)?/g,
      " ",
    )
    .replace(
      /\b(?:under|within|below|up to|budget|in)\s*(?:₹|rs\.?|inr)?\s*\d+(?:\.\d+)?(?:\s*(?:minutes?|mins?|rupees|each|per (?:dish|item)))?\b/g,
      " ",
    )
    .replace(/\b\d+(?:\.\d+)?\s*(?:tak|ke andar|rupees)\b/g, " ")
    .replace(/\b(?:subah|shaam|dopahar|dopehar) (?:ki|ka|ke)\b/g, " ")
    .replace(
      /\b(?:bhookh? lagi hai|aane wal[aie]|mil(?:ega|egi|enge) kya|dikhao do|dikhana)\b/g,
      " ",
    )
    .replace(
      /\b(?:lunch|supper|breakfast|snacks?|nashta|naashta|nasta|meals?|sirf|subah|shaam|dopahar|dopehar|acchi|achhi|si|sasti|saste|wala|wali|wale)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}
