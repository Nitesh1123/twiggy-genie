import type { MealPeriod } from "@/components/ordering/types";
import { allergenOptions, canonical } from "@/lib/preferences";
// Keep ingredient lists intact but stop before a new clause.
export function exclusionText(t: string) {
  return t.replace(
    /(?:, *| and | or )(?=(?:i|we|my|it|that|which|please)\b)/g,
    " ; ",
  );
}
export function dietaryWords(t: string) {
  return t
    .replace(
      /(^|[\s,.;!?])(?:मांसाहारी|नॉन ?वेज(?:िटेरियन)?|नॉनवेज|मीट|mansahari|maansahari|non ?vegetarian|non ?veg|nonvegetarian)(?=$|[\s,.;!?])/giu,
      "$1nonveg",
    )
    .replace(
      /(^|[\s,.;!?])(?:शाकाहारी|वेजिटेरियन|वेज|shakahari|shaakahari)(?=$|[\s,.;!?])/giu,
      "$1veg",
    )
    .replace(/(^|[\s,.;!?])जैन(?=$|[\s,.;!?])/gu, "$1jain")
    .replace(
      /(^|[\s,.;!?])(?:एगिटेरियन|eggitarian)(?=$|[\s,.;!?])/giu,
      "$1eggetarian",
    )
    .replace(/(^|[\s,.;!?])(?:अंडे|अंडा)(?=$|[\s,.;!?])/gu, "$1egg")
    .replace(/(^|[\s,.;!?])खाना(?=$|[\s,.;!?])/gu, "$1khana")
    .replace(/(^|[\s,.;!?])भोजन(?=$|[\s,.;!?])/gu, "$1food")
    .replace(/(^|[\s,.;!?])व्यंजन(?=$|[\s,.;!?])/gu, "$1dish")
    .replace(/(^|[\s,.;!?])(?:दिखाइए|दिखाओ)(?=$|[\s,.;!?])/gu, "$1dikhao")
    .replace(/(^|[\s,.;!?])ऑर्डर(?=$|[\s,.;!?])/gu, "$1order")
    .replace(/(^|[\s,.;!?])करो(?=$|[\s,.;!?])/gu, "$1karo")
    .replace(/(^|[\s,.;!?])चाहिए(?=$|[\s,.;!?])/gu, "$1chahiye")
    .replace(/(^|[\s,.;!?])मुझे(?=$|[\s,.;!?])/gu, "$1mujhe")
    .replace(/(^|[\s,.;!?])कुछ(?=$|[\s,.;!?])/gu, "$1kuch")
    .replace(/(^|[\s,.;!?])नहीं(?=$|[\s,.;!?])/gu, "$1nahi")
    .replace(/(^|[\s,.;!?])बिना(?=$|[\s,.;!?])/gu, "$1bina");
}
export function searchWords(t: string) {
  return t
    .replace(/[—–;:]/g, " ")
    .replace(/\bhalf (?:an? )?hour\b/g, "30 minutes")
    .replace(
      /\b(?:won['’]t|will not|shouldn['’]t|should not) take (?:more|longer) than (?=\d+\s*min)/g,
      "within ",
    )
    .replace(/\b(?:mildly|lightly) spiced\b/g, "mild")
    .replace(/\s+/g, " ")
    .trim();
}
export function mentionedAllergens(t: string) {
  return (t.match(/\b(?:tree nuts?|ground nuts?|[a-z]+)\b/g) ?? [])
    .map(canonical)
    .filter((a) => allergenOptions.includes(a));
}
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
  if (/\b(?:late night|midnight|after midnight|raat)\b/.test(t))
    return "late_night";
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
function cityPhrase(t: string) {
  return (
    t.match(
      /\b(?:in|delivering to|that deliver to|delivery in) ([a-z]+)(?= *(?:$|,|that\b|with\b|under\b|below\b|within\b|without\b|please\b|for (?:lunch|dinner|breakfast)\b))/,
    ) ?? t.match(/^(?:(?:show|find|suggest|mujhe) )?([a-z]+) mein\b/)
  );
}
export function location(t: string) {
  return cityPhrase(t)?.[1];
}
// A single exclusion span feeds both safety checks and topic extraction.
export function exclusionsInHindi(t: string) {
  return Array.from(
    t.matchAll(
      /\bbina ((?:tree nuts?|[a-z]+)(?: (?:aur|and|or) (?:tree nuts?|[a-z]+))*)(?: ([a-z]+))?/g,
    ),
    (m) => {
      const names = m[1].split(/ (?:aur|and|or) /).map(canonical);
      const adjacent = m[2] && canonical(m[2]);
      if (adjacent && allergenOptions.includes(adjacent)) {
        names.push(adjacent);
        return { names, phrase: m[0] };
      }
      return { names, phrase: "bina " + m[1] };
    },
  );
}
export function topic(t: string) {
  const city = cityPhrase(t);
  if (city) t = t.replace(city[0], " ");
  for (const { phrase } of exclusionsInHindi(t)) t = t.replace(phrase, " ");
  return t
    .replace(
      /\b(?:that |which )?(?:arrives?|delivers?|delivery|delivered|takes?|gets? here|can arrive)(?= (?:within|in|under|below) \d+\s*min)/g,
      " ",
    )
    .replace(/\b(?:that|which) (?:is|are)\b/g, " ")
    .replace(/\b(?:tree nuts?|ground nuts?|\w+) (?:free|allergy)\b/g, " ")
    .replace(
      /\b(?:morning|evening|afternoon) (?=snacks?|breakfast|lunch|dinner)/g,
      " ",
    )
    .replace(/\b(?:highest rated|best rated|hottest|spiciest)\b/g, " ")
    .replace(
      /\b(?:top|highly|highest|best) rated\b|\bthat (?:have|offer|serve)\b|\b(?:raat|aaj|dinner|lunch) ke liye\b/g,
      " ",
    )
    .replace(/\bonly (?=breakfast\b|snacks?\b|lunch\b|dinner\b|nashta\b)/g, "")
    .replace(/\b(breakfast|snacks?|lunch|dinner|nashta) only\b/g, "$1")
    .replace(
      /\b(?:under|within|below|up to|at most|no more than|maximum|budget|in)\s*(?:₹|rs\.?|inr)?\s*\d+(?:\.\d+)?(?:\s*(?:minutes?|mins?|rupees|each|per (?:dish|item)))?(?: total| altogether)?\b/g,
      " ",
    )
    .replace(/\b\d+(?:\.\d+)?\s*(?:tak|ke andar|rupees)\b/g, " ")
    .replace(/\b(?:subah|shaam|dopahar|dopehar) (?:ki|ka|ke)\b/g, " ")
    .replace(
      /\b(?:bhookh? lagi hai|aane wal[aie]|mil(?:ega|egi|enge) kya|dikhao do|dikhana)\b/g,
      " ",
    )
    .replace(
      /\b(?:that |which )?(?:match(?:es|ing)?|fit(?:s|ting)?)\s+(?:my\s+)?(?:saved\s+)?(?:preferences|profile)\b/g,
      " ",
    )
    .replace(/\b(?:open\s+)?kitchens?\s+delivering\b/g, " ")
    .replace(
      /\b(?:what\s+(?:should|can|could)\s+i\s+eat|late\s+night|midnight|after\s+midnight|raat(?:\s+(?:ka|ke|ki))?)\b/g,
      " ",
    )
    .replace(/\b(?:popular|friendly|delivering)\b/g, " ")
    .replace(
      /\b(?:lunch|supper|breakfast|snacks?|nashta|naashta|nasta|meals?|sirf|subah|shaam|dopahar|dopehar|acchi|achhi|si|sasti|saste|wala|wali|wale)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}
