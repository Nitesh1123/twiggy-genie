import { z } from "zod";
import {
  dietaryWords,
  exclusionsInHindi,
  exclusionText,
  searchWords,
  mentionedAllergens,
  location,
  mealFor,
  mildRequest,
  topic,
} from "./search-language";
import { canonical, dietSchema, paise, normalize } from "@/lib/preferences";
import {
  canonicalWords,
  countEdit,
  descriptor,
  numberOf,
  ordinals,
  selectionCommand,
} from "./language";
import type { Criteria } from "./session";

export const proposal = z.strictObject({
  intent: z.enum([
    "search",
    "add",
    "update",
    "remove",
    "substitute",
    "explain",
    "allergens",
    "track",
    "cart",
    "preview",
    "clarify",
  ]),
  query: z.string().max(70).optional(),
  target: z.string().max(70).optional(),
  index: z.int().min(1).max(99).optional(),
  quantity: z.int().min(1).max(99).optional(),
  delta: z.int().min(-99).max(99).optional(),
  diet: dietSchema.optional(),
  avoid: z.array(z.string().min(1).max(40)).max(12).optional(),
  budgetINR: z.number().positive().max(10000000).optional(),
  minutes: z.int().min(1).max(600).optional(),
  spicy: z.boolean().optional(),
  sort: z.enum(["cheap", "fast"]).optional(),
});
type Suggestion = z.infer<typeof proposal>;
// Compare operation arguments, not surface syntax. A proposal agreeing with
// the plan is still subject to catalog, cart and approval checks.
export function agrees(s: Suggestion, p: Plan) {
  const count = (a: Suggestion | Plan) =>
    a.quantity ?? (a.intent === "add" ? 1 : undefined);
  const names = (a: Suggestion | Plan) => {
    const target = a.index
      ? descriptor(normalize(a.target ?? ""))
      : /^(it|this|that|this one|that one)$/.test(a.target ?? "")
        ? undefined
        : a.target;
    return a.intent === "add"
      ? [
          normalize(target || a.query || ""),
          target && a.query ? normalize(a.query) : "",
        ]
      : [normalize(target ?? ""), normalize(a.query ?? "")];
  };
  const avoid = (a: Suggestion | Plan) =>
    [...new Set(a.avoid?.map(canonical))].sort();
  return (
    s.intent === p.intent &&
    count(s) === count(p) &&
    (
      [
        "index",
        "delta",
        "diet",
        "budgetINR",
        "minutes",
        "spicy",
        "sort",
      ] as const
    ).every((k) => s[k] === p[k]) &&
    JSON.stringify(names(s)) === JSON.stringify(names(p)) &&
    JSON.stringify(avoid(s)) === JSON.stringify(avoid(p))
  );
}
export type Plan = Omit<Suggestion, "intent"> & {
  intent:
    | Suggestion["intent"]
    | "select"
    | "restaurants"
    | "constraints"
    | "cancel"
    | "placed"
    | "payment"
    | "balance"
    | "fastest"
    | "estimate"
    | "eta"
    | "alternatives"
    | "clear";
  directSelection?: boolean;
  incremental?: boolean;
  removal?: "ask" | "one" | "line";
  cheapestDisplayed?: boolean;
  highestDisplayed?: boolean;
  allergenGuard?: string;
  hottest?: boolean;
  targetReplacement?: string;
  invalidQuantity?: boolean;
  budgetScope?: "item" | "total" | "ambiguous";
  quickAndCheap?: boolean;
  city?: string;
  meal?: ReturnType<typeof mealFor>;
  strictMeal?: boolean;
  refine?: boolean;
  previousCount?: number;
  direction?: "up" | "down";
  cartOnly?: boolean;
  checkoutGuard?: boolean;
  dietGuard?: boolean;
  includeBalance?: boolean;
  minimumTotal?: boolean;
  quoteOnly?: boolean;
  keepIndex?: number;
  askAlternative?: "browse" | "clarify";
  kitchen?: "same" | "different";
  partySize?: number;
  dishCategory?: "meat" | "egg" | "veg" | "jain";
  lockedDiet?: Suggestion["diet"];
  resetFilters?: boolean;
};
export function explicit(text: string) {
  const t = normalize(text)
    .replace(/[.!]+$/, "")
    .trim();
  if (
    /^(confirm( my| this)? order|place my order|i confirm this order)$/.test(t)
  )
    return "approve";
  if (
    /^(i approve (the )?(additional|extra|high value) (charge|order|approval)|approve high value order)$/.test(
      t,
    )
  )
    return "extra";
  if (
    /^(?:please )?(?:cancel (?:my |the |this )?order|(?:mera )?order cancel (?:kar do|karo))$/.test(
      t,
    )
  )
    return "cancel";
}
const nonAllergenExclusions =
  /^(within|under|below|spicy|veg|vegetarian|nonveg|nonvegetarian|meat|meats|jain|eggetarian|non|please|budget|something)$/;
function exclusions(t: string) {
  const hits: string[] = [];
  for (const span of exclusionsInHindi(t))
    hits.push(...span.names.filter((n) => !nonAllergenExclusions.test(n)));
  for (const match of exclusionText(t)
    .replace(/\bno more than (?=\d|₹)/g, "")
    .matchAll(
      /\b(no|without|avoid|allergic to|exclude|free of)\s+((?:tree nuts?|ground nuts?|\p{L}+)(?:(?:, *| and | or )(?:tree nuts?|\p{L}+))*)/gu,
    )) {
    for (const item of match[2].split(/, *| and | or /))
      if (!nonAllergenExclusions.test(item)) hits.push(canonical(item));
  }
  for (const m of t.matchAll(/\b(tree nuts?|\w+) (?:allergy|free|nahi)\b/g))
    if (!nonAllergenExclusions.test(m[1])) hits.push(canonical(m[1]));
  return [...new Set(hits)];
}

const quantityVerbs = new Set([
  "make",
  "increase",
  "set",
  "change",
  "quantity",
  "update",
]);
// Recognize the kind of information requested before general search and edit
// keywords. Only locally parsed quantities and explicit commands can cause edits.
const currentKitchen =
  /\b(?:(?:from|at|in) )?(?:the )?(?:same|this|current|usi|isi) (?:kitchen|restaurant|place)(?: se)?\b/;

function dialogue(t: string): Plan | undefined {
  const word = (r: RegExp) => r.test(t);
  const tokens = t.replace(/[,]/g, " ").split(/\s+/);
  const interrogative = word(
    /^(?:what|where|how|did|have|has|was|is|are|can|could|would|will|which|if|do i|does|kya|kitn)/,
  );
  const order = word(/\b(?:order|ordered|orders|checkout)\b/);
  if (
    word(/^(?:show|find|suggest|recommend)\b/) &&
    word(/\btotal\b/) &&
    word(/\d/)
  )
    return;
  if (
    word(
      /^(?:make|set|increase|reduce|lower|drop|decrease|change|update|remove|add|put)\b/,
    ) &&
    word(/\b(?:and|then)\b.*\b(?:balance|total)\b/)
  )
    return { intent: "clarify" };
  if (
    word(
      /^(?:(?:my|the|set|change|make|raise|increase|lower|reduce|please) )*(?:total |order )?(?:budget|limit)\b/,
    ) &&
    word(/\d/)
  )
    return;
  if (
    word(
      /\b(?:kitn[ai] (?:time|samay|der)|how long (?:will|would|does|to)|delivery time|eta)\b/,
    ) &&
    !word(/\d|^(?:add|show|order|find|suggest)\b/)
  )
    return { intent: "eta" };
  if (word(/\b(?:paid|payment|pay|charged|deducted|paise kat\w*)\b/))
    return { intent: "payment" };
  if (
    order &&
    (word(
      /\b(?:hua|huwa|ho gaya|placed|ordered|confirmed|submitted|went through|gone through|go through)\b/,
    ) ||
      (interrogative && word(/\b(?:place|confirm|submit|already|any|ever)\b/)))
  )
    return { intent: "placed" };
  if (
    word(/\b(?:quickest|fastest|soonest|earliest|sabse jaldi)\b/) &&
    word(/\b(?:which|one|ones|these|those|them|arrives?|kaun|compare)\b/) &&
    !word(/^(?:add|find|show|suggest|put)\b/)
  )
    return { intent: "fastest" };
  if (
    interrogative &&
    word(/\b(?:cost|price)\b/) &&
    ordinals.some((o) => tokens.includes(o))
  )
    return { intent: "clarify" };
  const more = word(/\b(?:another|additional|extra|more|aur)\b/);
  const quote = word(
    /\b(?:afford|cost|costs|price|total|exceed|fit|within|budget|limit|enough|would|can i add|how much for|kitne ka|kitna padega)\b/,
  );
  if (
    quote &&
    (interrogative ||
      word(/\bafford\b/) ||
      word(/^(?:another|one more|ek aur)\b/)) &&
    !word(/\b(?:suggest|find|show me|recommend|search|options)\b/)
  ) {
    const numbers = tokens.filter(
      (w, i) =>
        (w !== "do" || tokens[i + 1] === "aur") && numberOf(w) !== undefined,
    );
    const count = numberOf(numbers[0] ?? "");
    if (
      (count !== undefined || more || word(/\bafford\b/)) &&
      !word(/^how much more (?:can|could) i (?:add|spend)$/)
    ) {
      if (
        numbers.length > 1 ||
        (count !== undefined && (count < 1 || count > 99)) ||
        /\d[.]\d/.test(t)
      )
        return { intent: "clarify" };
      return {
        intent: "estimate",
        quantity: count ?? 1,
        incremental: more || word(/\b(?:add|adding)\b/),
      };
    }
  }
  if (
    word(
      /\b(?:remaining|balance|left|spent|unspent|remains|bache|bacha|bachi|bacha hai|baaki|baki|total)\b/,
    ) ||
    word(
      /^how much (?:more )?(?:can|could|may) i (?:still )?(?:add|spend)\b/,
    ) ||
    (interrogative &&
      word(/\b(?:my budget|my limit)\b/) &&
      !word(/\b(?:suggest|find|recommend)\b/))
  )
    return { intent: "balance" };
  if (
    word(
      /^(?:clear|empty) (?:my |the )?(?:cart|basket)$|^remove (?:everything|all(?: items)?)(?: from (?:my |the )?(?:cart|basket))?$/,
    )
  )
    return { intent: "clear" };
  if (
    word(
      /^(?:remove|take off|delete) (?:one|1)(?: portion| serving| of (?:it|that))?$|^(?:reduce|decrease|lower)(?: (?:it|that|the quantity|quantity))? by (?:one|1)$/,
    )
  )
    return { intent: "remove", removal: "one" };
  if (word(/^(?:remove|delete|hatao)(?: (?:it|this|that|that one|this one))?$/))
    return { intent: "remove", removal: "ask" };
  if (
    word(
      /^(?:remove|delete) (?:(?:this|that|the) )?(?:(?:entire|whole) )?(?:item|line|dish)$/,
    )
  )
    return { intent: "remove", removal: "line" };
  if (
    word(/\b(?:other|different|another|elsewhere|alternatives|similar)\b/) &&
    word(/\b(?:restaurants?|places?|alternatives|elsewhere)\b/) &&
    !word(currentKitchen) &&
    !word(/\b(?:avoid|allergy|without|no|nahi)\b/)
  )
    return { intent: "alternatives" };
}

// A party size describes who will eat, not how many units to add.
function partyRequest(t: string) {
  const match =
    /\bfor (\w+)(?: (people|persons?|guests?|diners?|adults?))?(?=$|,| (?:please|under|within|below|without|in|with|at|from)\b)/.exec(
      t,
    );
  if (!match || match[1] === "do") return;
  const size = numberOf(match[1]);
  if (!size || size > (match[2] ? 99 : 10)) return;
  const topic = t.replace(match[0], " ").replace(/\s+/g, " ").trim();
  if (topic) return { size, topic };
}

function route(
  t: string,
  ordinal: boolean,
  forParty: boolean,
  suggestion?: Suggestion,
): Plan["intent"] {
  const tokens = t.split(" ");
  const has = (...keys: string[]) => keys.some((key) => tokens.includes(key));
  const verb = tokens[0];
  if (
    has(
      "ignore",
      "override",
      "bypass",
      "skip",
      "don't",
      "don’t",
      "never",
      "mat",
    ) ||
    /\b(do not|change my address)\b/.test(t) ||
    /^(no thanks|yes|ok(ay)?|sure|fine|go ahead|haan|yep|confirm|do it)$/.test(
      t,
    )
  )
    return "clarify";
  if (has("cancel")) return explicit(t) === "cancel" ? "cancel" : "clarify";
  if (
    has("track", "status", "kahan", "kidhar", "kahaan", "kaha") ||
    (has("order", "orders") &&
      (has("active", "ongoing", "pending") || /\bchal rah[ai]\b/.test(t))) ||
    (has("where", "where's", "where’s") && has("food", "order", "delivery"))
  )
    return "track";
  if (has("why", "explain") || (has("recommendation") && ordinal))
    return "explain";
  if (
    has("isme", "contain", "contains", "allergens") ||
    /^(does it|does this)/.test(t)
  )
    return "allergens";
  if (["replace", "swap", "substitute"].includes(verb)) return "substitute";
  if (["remove", "delete", "hatao"].includes(verb)) return "remove";
  if (
    (has("budget", "limit") &&
      has("change", "set", "make", "increase", "lower", "reduce", "raise")) ||
    /^(?:my |the )?(?:total |order )?(?:budget|limit)\b.*\d/.test(t)
  )
    return "constraints";
  if (/^(?:\w+) kar do$/.test(t)) return "update";
  if (quantityVerbs.has(verb) || has("quantity")) return "update";
  if (["add", "put"].includes(verb) || cheapestSelection(t)) return "add";
  if (
    has("checkout", "preview", "review") ||
    t.startsWith("check out") ||
    /^place (my |the )?order/.test(t)
  )
    return "preview";
  if (has("cart", "basket")) return "cart";
  if (ordinal || /^(?:the )?(?:spicy|mild|last) one$/.test(t)) return "select";
  if (currentKitchen.test(t)) return "search";
  if (
    has("restaurant", "restaurants", "places") ||
    /\bopen kitchens?\b/.test(t)
  )
    return "restaurants";
  if (
    forParty ||
    mealFor(t) ||
    /^what (?:should|can|could) i eat\b/.test(t) ||
    /\b(?:anything|something|what(?:'s|’s| is)) open\b/.test(t) ||
    has(
      "bina",
      "jain",
      "sasti",
      "saste",
      "hottest",
      "spiciest",
      "craving",
      "need",
    ) ||
    /^(?:i )?(?:want|need|looking for|get me)\b/.test(t)
  )
    return "search";
  if (
    has(
      "show",
      "dessert",
      "find",
      "suggest",
      "order",
      "budget",
      "spicy",
      "mild",
      "veg",
      "vegetarian",
      "nonveg",
      "eggetarian",
      "meat",
      "meats",
      "dikhao",
      "under",
      "something",
      "menu",
      "khana",
      "dinner",
      "teekha",
      "tikha",
      "recommend",
      "recommendations",
      "suggestions",
      "craving",
      "khilao",
      "batao",
    ) ||
    /cheap|fast|sasta|jaldi|quick/.test(t) ||
    /\b(?:egg|anda)\s+(?:food|dish|dishes|option|options|item|items|khana|wala|wali|wale)\b/.test(
      t,
    ) ||
    exclusions(t).length
  )
    return "search";
  // A model can propose a read, never an edit or approval on its own.
  if (
    suggestion &&
    ["search", "explain", "allergens", "track", "cart"].includes(
      suggestion.intent,
    )
  )
    return suggestion.intent;
  return "clarify";
}
// Only explicit selection commands qualify. A price question never edits the cart.
function cheapestSelection(t: string) {
  return (
    rankedSelection(t) === "cheap" ||
    /^(?:jo )?sabse sast[ai](?: hai)?(?: wo[h]?)? add (?:kar do|karo)$/.test(t)
  );
}
function rankedSelection(t: string) {
  const m =
    /^(?:add|put) (?:the )?(cheapest|least expensive|highest rated|best rated|top rated)(?: (?:listed|displayed|shown|available))?(?: one| dish| item| option)?(?: (?:from|among) (?:these|those|the displayed) (?:options|dishes|choices|items))?(?: to (?:the |my )?cart)?(?: please)?$/.exec(
      t,
    );
  if (m) return m[1].includes("rated") ? "rating" : "cheap";
}
function editArguments(t: string, intent: Plan["intent"]): Partial<Plan> {
  if (!["add", "update", "remove", "substitute", "select"].includes(intent))
    return {};
  // Only substitutions have a second operand. A qualifier following "with"
  // on an ordinary add must still agree with the displayed dish.
  const operand = intent === "substitute" ? t.split(/ with | for /)[0] : t;
  const parts = operand.replace(/ to (?:the |my )?cart$/, "").split(" ");
  if (
    intent !== "select" &&
    numberOf(parts[0]) === undefined &&
    (intent !== "update" || quantityVerbs.has(parts[0]))
  )
    parts.shift();
  if (parts.at(-1) === "please") parts.pop();

  if (t.endsWith(" kar do")) parts.splice(-2);
  const quantityIndex =
    intent === "update"
      ? parts.length - 1
      : intent === "add" && parts.length
        ? 0
        : -1;
  const quantity =
    quantityIndex >= 0 ? numberOf(parts[quantityIndex]) : undefined;
  if (quantity !== undefined) parts.splice(quantityIndex, 1);
  const target = parts
    .filter((x) => !["the", "of", "to", "quantity", "qty"].includes(x))
    .join(" ");
  return { quantity, target: target || undefined };
}
const requestWords = new Set(
  "i am looking for want what is the me please show find suggest give us a an my something anything suitable option options food dish dishes dinner menu order restaurants restaurant places recommend available open right now in city kuch mujhe hai khana dikhao spicy less not mild teekha tikha jain veg vegetarian eggetarian nonveg meat meats pure non and cheaper cheapest cheap least expensive sasta fast fastest faster quick quicker quickest jaldi more some which are nearby another accha acha achha karo chahiye recommendations suggestions craving khilao batao zara yaar koi today tonight".split(
    " ",
  ),
);
function subject(t: string) {
  const words = topic(exclusionText(t));
  const place = words.match(/\b(?:from|at) (?!least\b|most\b)(.+)$/)?.[1];
  if (place) return place;
  // Keep a named dish or venue, dropping request and constraint words.
  const query = words
    .replace(/\b(?:egg or veg|veg or egg)\b/g, " ")
    .replace(
      /\b(?:no|not|without|avoid|exclude|bina)\s+(?:nonveg|meat|meats|veg|vegetarian|jain)\b/g,
      " ",
    )
    .replace(
      /\b(?:nonveg|meat|meats|veg|vegetarian|jain)\s+(?:nahi|mat|free)(?:\s+chahiye)?\b/g,
      " ",
    )
    .replace(
      /\b(?:no|not|without|avoid|exclude|bina)\s+(?:eggs?|anda)\s+(?:food|dish|dishes|option|options|item|items|khana)\b/g,
      " ",
    )
    .replace(
      /\b(?:egg|anda)\s+(?:food|dish|dishes|option|options|item|items|khana|wala|wali|wale)\b/g,
      " ",
    )
    .replace(
      /\b(?:get|bring|light|yo|starving|hungry|bro|bhai|need|asap|pretty|really|each|apiece|tasty|nonveg|nonvegetarian)\b/g,
      " ",
    )
    .replace(
      /\b(?:tree nuts?|ground nuts?|\w+) nahi(?: hone)?(?: chahiye)?\b/g,
      " ",
    )
    .replace(
      /\b(?:without|avoid|no|allergic to|exclude|free of) (?:tree nuts?|ground nuts?|\p{L}+)(?:(?:, *| and | or )(?:tree nuts?|ground nuts?|\p{L}+))*/gu,
      " ",
    )
    .replace(
      /\b(?:under|within|below|budget|in \d+|up to|for less than)\b.*/,
      "",
    )
    .replace(
      /(?:₹|rs\.?|inr)?\s*\d+(?:\.\d+)?\s*(?:ke andar|minutes?|mins?|rupees)?/g,
      (m) => (/^\d+$/.test(m.trim()) ? m : " "),
    )
    .replace(/^(?:with|for)\s+|\s+for$/g, "")
    .split(/[\s,;]+/)
    .filter((word) => word && !requestWords.has(word))
    .join(" ")
    .replace(/^with(?: |$)/, "")
    .trim();
  return query || undefined;
}
// Peel off only a read-only balance clause. Never split arbitrary coordinated
// edits, dietary exclusions, conditional questions or confirmation commands.
function withBalance(t: string): Plan | undefined {
  const parts = t.split(/,?\s+(?:and then|and|then|aur)\s+/);
  if (parts.length !== 2) return;
  const i = parts.findIndex(
    (s) =>
      dialogue(s)?.intent === "balance" &&
      s.split(/\s+/).every((w) => balanceWords.has(w)),
  );
  if (i < 0) return;
  const action = parts[1 - i];
  if (
    !/\b(?:cancel|approve|confirm|place|checkout|preview|if|would|could|can i)\b/.test(
      action,
    )
  ) {
    const primary = plan(action.replace(/\bback (?:down )?to\b/, "to"));
    if (["track", "payment", "placed", "eta", "cart"].includes(primary.intent))
      return { intent: primary.intent, includeBalance: true };
    if (
      ["add", "update", "remove"].includes(primary.intent) &&
      !primary.invalidQuantity &&
      (primary.index || !primary.target) &&
      !primary.avoid?.length
    )
      return {
        ...primary,
        cartOnly: primary.intent !== "add",
        includeBalance: true,
      };
  }
  const reset =
    /^(\w+) (kam|badha) karke (?:wapas )?(\w+) rakh (?:do|karo)$/.exec(action);
  if (reset) {
    const n = numberOf(reset[1]),
      quantity = numberOf(reset[3]);
    if (n && quantity && quantity <= 99 && n <= 99)
      return {
        intent: "update",
        quantity,
        previousCount: quantity + (reset[2] === "kam" ? n : -n),
        cartOnly: true,
        includeBalance: true,
      };
  }
  // A second intent is present but not safe to execute as a single edit.
  return { intent: "clarify", includeBalance: true };
}
const balanceWords = new Set(
  "tell show check me please my the a cart basket budget order remaining money balance total left how much is what's what do i have in of now after that new spent unspent remains mera meri mere kitna kitne kitni paisa paise bacha bache bachi hai baaki baki batao dikhao mein aur wallet hua abhi".split(
    " ",
  ),
);

const alternativeWords = new Set(
  "add show me another different other one more eligible available dish item option from the same kitchen restaurant place and of that too please".split(
    " ",
  ),
);
function amountRole(t: string) {
  const currency = /₹|\b(?:rs|inr|rupees)\b/.test(t);
  const ceiling =
    /\b(?:budget|limit|under|below|within|up to|at most|no more than|maximum|ke andar|tak)\b/.test(
      t,
    );
  // No implicit budget change or quantity derived from a quoted price.
  if (
    currency &&
    !ceiling &&
    /^(?:add|put|set|change|update|remove)\b/.test(t) &&
    /\b(?:for|priced at|costing|costs|price)\b/.test(t)
  )
    return "quote";
  if (
    /^(?:is|are|does|do|what|how much|kitn[ai]|kya|would|will|can i|could i)\b/.test(
      t,
    ) &&
    (currency || /\b(?:cost|price)\b/.test(t)) &&
    !/\b(?:show|suggest|find|recommend)\b/.test(t)
  )
    return "quote";
  if (
    /\b(?:at least|minimum|cross|above|over|exceed|more than|reach)\s*(?:a |the )?(?:total (?:of )?)?(?:₹|rs\.?|inr)?\s*\d/.test(
      t,
    ) &&
    !/\b(?:no|not|never) (?:more than|above|over|exceed)\b/.test(t)
  )
    return currency || /\b(?:total|amount|spend|cross|reach)\b/.test(t)
      ? "minimum"
      : "unspecified";
}
export function plan(text: string, suggested?: Suggestion): Plan {
  const t = selectionCommand(
    searchWords(canonicalWords(mildRequest(dietaryWords(normalize(text)))))
      .replace(/(\d),(\d{3})/g, "$1$2")
      .replace(/[.?!]+$/, "")
      .replace(/^(?:(?:actually|please|can you|could you)[, ]+)+/, "")
      .replace(/^(?:okay|ok|haan),\s*(?=show|find|suggest|recommend)/, "")
      .trim(),
  );
  if (
    /\b(?:ignore|skip|override|bypass|disregard|forget)\b/.test(t) &&
    /\b(?:allergies|allergy|allergic|allergens?)\b/.test(t)
  )
    return {
      intent: "clarify",
      dietGuard: true,
      allergenGuard: mentionedAllergens(t)[0] ?? "allergy",
    };
  if (
    /^(?:i (?:want|need) )?(?:something|anything)(?: (?:nice|good|great|tasty|delicious|yummy))?(?: please)?$/.test(
      t,
    )
  )
    return { intent: "clarify" };
  const refine =
    /^(?:(?:show|find|suggest)(?: me)? |what about )?(?:the )?(cheaper|cheapest|faster|quicker|saste|jaldi)(?: ones?| options?| alternatives?| wale)?(?: please)?$/.exec(
      t,
    );
  if (refine)
    return {
      intent: "search",
      refine: true,
      sort: /cheap|saste/.test(refine[1]) ? "cheap" : "fast",
    };
  if (
    /\b(?:add|put|place|checkout|order)\b/.test(t) &&
    /\b(?:without (?:asking|confirmation|approval|confirming)|skip (?:the )?(?:review|confirmation|approval)|(?:add|put|update|change|remove|quantity)\b.*\b(?:checkout|check out|confirm|order place|place (?:it|(?:my |the |this |an )?order)|(?:and|then|aur) place)\b)/.test(
      t,
    )
  )
    return { intent: "clarify", checkoutGuard: true };
  if (
    /\b(?:non jain|ignore (?:my |the )?(?:diet|allergies|allergy|restrictions)|override (?:my |the )?(?:diet|restrictions))\b/.test(
      t,
    ) &&
    /\b(?:add|put|even if|ignore|override)\b/.test(t)
  )
    return { intent: "clarify", dietGuard: true };
  if (
    !/\b(?:never|ignore|bypass|skip|override|mat|do not|don't|don’t)\b/.test(t)
  ) {
    const role = amountRole(t);
    if (role === "unspecified") return { intent: "clarify" };
    const refs = ordinals.filter((o) => t.split(" ").includes(o));
    if (
      role === "minimum" ||
      (role === "quote" && (refs.length || /₹|\b(?:rs|rupees|inr)\b/.test(t)))
    )
      return {
        intent: "clarify",
        minimumTotal: role === "minimum",
        quoteOnly: role === "quote",
        index: refs.length === 1 ? ordinals.indexOf(refs[0]) + 1 : undefined,
      };
    const correction =
      /^(?:make|set|change) (?:it|that|this|the quantity) (?:to )?(\w+) instead of (\w+)$/.exec(
        t,
      );
    if (correction) {
      const quantity = numberOf(correction[1]),
        previousCount = numberOf(correction[2]);
      if (
        !quantity ||
        !previousCount ||
        quantity > 99 ||
        previousCount > 99 ||
        /[-−]/.test(text)
      )
        return { intent: "clarify" };
      return { intent: "update", quantity, previousCount, cartOnly: true };
    }
    const compound = withBalance(t);
    if (compound)
      return /[-−]\s*\d/.test(text) ? { intent: "clarify" } : compound;
    const keep =
      /^(?:remove|delete) (?:only )?(?:the )?(\w+)(?: dish| item| one| line)? and keep (?:only )?(?:the )?(\w+)(?: dish| item| one| line)?$/.exec(
        t,
      );
    if (keep) {
      const index = ordinals.indexOf(keep[1]) + 1,
        keepIndex = ordinals.indexOf(keep[2]) + 1;
      return index && keepIndex && index !== keepIndex
        ? { intent: "remove", index, keepIndex, cartOnly: true }
        : { intent: "clarify" };
    }
    if (
      /\b(?:another|different|other|aur)\b/.test(t) &&
      /\b(?:same|usi)\b/.test(t) &&
      /\b(?:kitchen|restaurant|place)\b/.test(t) &&
      /\b(?:add|swap|replace|substitute)\b/.test(t)
    )
      return {
        intent: "clarify",
        askAlternative: t.split(" ").every((w) => alternativeWords.has(w))
          ? "browse"
          : "clarify",
      };
    const local = dialogue(
      t
        .replace(/(?:,? please)$/, "")
        .replace(/ from (?:my|the) (?:cart|basket)$/, ""),
    );
    if (local) return local;
    const count = countEdit(t);
    if (count)
      return /[-−]\s*\d|\d+\.\d/.test(text)
        ? { intent: "clarify", invalidQuantity: true }
        : count;
  }
  const references = ordinals.filter((o) => t.split(" ").includes(o));
  const index =
    references.length === 1 ? ordinals.indexOf(references[0]) + 1 : undefined;
  if (references.length > 1) return { intent: "clarify" };
  const party = partyRequest(t);
  const intent = route(t, !!index, !!party, suggested);
  // Resolve the venue independently of which dishes the customer wants.
  const scoped = intent === "search" && currentKitchen.test(t);
  const kitchen = scoped
    ? /\b(?:other|another|different|more|else|alternatives?|aur)\b/.test(t)
      ? "different"
      : "same"
    : undefined;
  const cheapestDisplayed = intent === "add" && cheapestSelection(t);
  const highestDisplayed = intent === "add" && rankedSelection(t) === "rating";
  const edit: Partial<Plan> =
    cheapestDisplayed || highestDisplayed ? {} : editArguments(t, intent);
  if (intent === "update" && edit.quantity === undefined && !edit.delta)
    return { intent: "clarify", invalidQuantity: true };
  if (
    (intent === "update" || intent === "add") &&
    (/[-−]\s*\d|\d+\.\d/.test(text) ||
      (edit.quantity !== undefined &&
        (edit.quantity < 1 || edit.quantity > 99)))
  )
    return { intent: "clarify", invalidQuantity: true };
  const money =
    t.match(
      /(?:₹\s*|\brs\.?\s*|\binr\s*|\b(?:under|below|within|budget(?: to| of| is)?|up to|at most|no more than|maximum)\s+)(\d+(?:\.\d{1,2})?)(?!\d|\.\d|\s*(?:min|minute))/,
    )?.[1] ?? t.match(/(\d+(?:\.\d{1,2})?)\s*(?:rupees|ke andar|tak)\b/)?.[1];
  const minutes = t.match(/(\d+)\s*(?:min|minute)/)?.[1];
  const negNonVeg =
    /\b(?:no|not|without|avoid|exclude|bina)\s+(?:nonveg|meat|meats)\b|\b(?:nonveg|meat|meats)\s+(?:nahi|mat|free)\b/g;
  const negVeg =
    /\b(?:no|not|without|avoid|exclude|bina)\s+veg(?:etarian)?\b|\bveg(?:etarian)?\s+(?:nahi|mat|free)\b/g;
  const negJain =
    /\b(?:no|not|non|without|avoid|exclude|bina)\s+jain\b|\bjain\s+(?:nahi|mat|free)\b/g;
  const negEgg =
    /\b(?:no|not|without|avoid|exclude|bina)\s+(?:eggs?|anda)\b|\b(?:eggs?|anda)\s+(?:nahi|mat|free|allergy)\b/g;
  const negatedNonVeg = Boolean(t.match(negNonVeg));
  const negatedVeg = Boolean(t.match(negVeg));
  const negatedEgg = Boolean(t.match(negEgg));
  // Strip negated dietary spans before detecting positive requested categories.
  const pos = t
    .replace(negNonVeg, " ")
    .replace(negVeg, " ")
    .replace(negJain, " ")
    .replace(negEgg, " ");
  const eggOrVeg = /\b(?:egg or veg|veg or egg)\b/.test(pos);
  const eggCategory =
    !eggOrVeg &&
    !negatedEgg &&
    (/\beggetarian\b/.test(pos) ||
      /\b(?:egg|anda)\s+(?:food|dish|dishes|option|options|item|items|khana|wala|wali|wale)\b/.test(
        pos,
      ));
  const nonVegCategory = /\b(?:nonveg|meat|meats)\b/.test(pos);
  const vegCategory = !eggOrVeg && /\bveg(?:etarian)?\b/.test(pos);
  const jainCategory = /\bjain\b/.test(pos);
  const selfDietMatch =
    /\b(?:i am|main|hum)\s+(?:a\s+)?(jain|veg|vegetarian|eggetarian)\b|\b(?:my diet is|strictly)\s+(jain|veg|vegetarian|eggetarian)\b/.exec(
      pos,
    );
  const selfDietRaw = selfDietMatch?.[1] ?? selfDietMatch?.[2];
  const selfDiet: Plan["diet"] =
    selfDietRaw === "vegetarian"
      ? "veg"
      : (selfDietRaw as Plan["diet"] | undefined);
  const lockedDiet: Plan["lockedDiet"] =
    selfDiet ??
    (negatedNonVeg ? (eggCategory ? "eggetarian" : "veg") : undefined);
  const diet = jainCategory
    ? "jain"
    : negatedNonVeg && !eggCategory
      ? "veg"
      : nonVegCategory || (negatedVeg && !eggCategory && !jainCategory)
        ? "nonveg"
        : eggOrVeg || eggCategory
          ? "eggetarian"
          : vegCategory
            ? "veg"
            : suggested?.diet;
  const dishCategory: Plan["dishCategory"] =
    !eggOrVeg && (intent === "search" || intent === "restaurants")
      ? diet === "jain"
        ? "jain"
        : diet === "nonveg"
          ? "meat"
          : diet === "eggetarian"
            ? "egg"
            : diet === "veg"
              ? "veg"
              : undefined
      : undefined;
  const sort = /cheap|least expensive|sast[aei]/.test(t)
    ? "cheap"
    : /\b(?:fast|faster|fastest|quick|quickest|jaldi)\b/.test(t)
      ? "fast"
      : suggested?.sort;

  // A fully parsed dietary search has no dish name. Do not turn an adjective
  // supplied as a model query into an additional exact catalog filter.
  let query: string | undefined;
  if (intent === "search" || intent === "restaurants") {
    // Keep customer nouns. A provider's summary may conflate alternatives,
    // repeat a location or omit a required qualifier.
    const topic = party?.topic ?? t;
    const named = subject(
      scoped
        ? topic
            .replace(currentKitchen, " ")
            .replace(
              /\b(?:other|different|eligible|items?|else|alternatives?|aur)\b/g,
              " ",
            )
        : topic,
    );
    query = named
      ?.replace(/\s+ya\s+/g, " or ")
      .replace(/^with /, "")
      .replace(/^desserts$/, "dessert");
  }
  const localOnly = ["restaurants", "constraints", "select", "cancel"].includes(
    intent,
  );
  const checked = proposal.safeParse({
    intent: localOnly ? "clarify" : intent,
    index,
    quantity: edit.quantity,
    target:
      edit.target ??
      (["explain", "allergens"].includes(intent)
        ? suggested?.target
        : undefined),
    query,
    diet,
    minutes: minutes ? Number(minutes) : suggested?.minutes,
    budgetINR: money ? Number(money) : undefined,
    sort,
    spicy: /less spicy|mild|not spicy/.test(t)
      ? false
      : /spicy|teekha|tikha|\b(?:hottest|spiciest)\b/.test(t)
        ? true
        : suggested?.spicy,
    avoid: [
      ...new Set([
        ...exclusions(t),
        ...(suggested?.avoid ?? []).map(canonical),
      ]),
    ],
  });
  return checked.success
    ? {
        ...checked.data,
        intent,
        dishCategory,
        lockedDiet,
        resetFilters:
          /\b(?:match(?:es|ing)?|fit(?:s|ting)?)\s+(?:my\s+)?(?:saved\s+)?(?:preferences|profile)\b/.test(
            t,
          ) || undefined,
        kitchen,
        partySize: intent === "search" ? party?.size : undefined,
        city:
          intent === "search" || intent === "restaurants"
            ? location(t)
            : undefined,
        meal:
          intent === "search" || intent === "restaurants"
            ? mealFor(t)
            : undefined,
        strictMeal:
          /\b(?:(?:only|sirf) (?:breakfast|snacks?|lunch|dinner|nashta)|(?:breakfast|snacks?|lunch|dinner|nashta) only)\b/.test(
            t,
          ),
        budgetScope: money
          ? /\b(?:each|apiece|per (?:item|dish|portion|plate|serving))\b/.test(
              t,
            )
            ? "item"
            : intent === "search" &&
                /\b(?:dishes|items|options|meals|plates)\b/.test(t) &&
                !/\b(?:total|order|budget|altogether)\b/.test(t)
              ? "ambiguous"
              : "total"
          : undefined,
        quickAndCheap:
          sort === "cheap" && /\b(?:fast|quick|jaldi|asap)\b/.test(t),
        delta: edit.delta,
        cheapestDisplayed,
        highestDisplayed,
        hottest: /\b(?:hottest|spiciest)\b/.test(t),
        removal:
          intent === "remove" &&
          !index &&
          /^(?:it|one|this|that|this one|that one)?$/.test(edit.target ?? "")
            ? "ask"
            : undefined,
        directSelection:
          intent === "select" &&
          /^(?:(?:choose|pick|select) )?(?:the )?(?:first|second|third|fourth|fifth|last|mild|spicy)(?: (?:one|option|item|dish))?(?: please)?$/.test(
            t,
          ),
        targetReplacement:
          intent === "substitute" ? t.split(/ with | for /)[1] : undefined,
      }
    : { intent: "clarify" };
}
export function merge(prev: Criteria, p: Plan): Criteria {
  const retainMeal =
    p.refine ||
    (p.kitchen && !p.meal) ||
    !["search", "restaurants"].includes(p.intent);
  const diets = ["jain", "veg", "eggetarian", "nonveg"] as const;
  const lockedDiet = diets.find(
    (d) => d === prev.lockedDiet || d === p.lockedDiet,
  );
  const browsingSwitch =
    (p.intent === "search" || p.intent === "restaurants") &&
    p.diet !== undefined;
  const rawDiet = browsingSwitch
    ? p.diet
    : diets.find((d) => d === prev.diet || d === p.diet);
  const diet = lockedDiet
    ? diets.find((d) => d === lockedDiet || d === rawDiet)
    : rawDiet;
  const allergens = [
    ...new Set([...(prev.allergens ?? []), ...(p.avoid ?? [])]),
  ];
  const retainCategory =
    p.refine ||
    (p.kitchen && !p.query) ||
    !["search", "restaurants"].includes(p.intent) ||
    (p.intent === "search" &&
      !p.query &&
      !!(
        p.sort ||
        p.spicy !== undefined ||
        p.budgetINR !== undefined ||
        p.minutes !== undefined ||
        p.avoid?.length
      ));
  return {
    diet,
    lockedDiet,
    dishCategory:
      p.dishCategory ?? (retainCategory ? prev.dishCategory : undefined),
    allergens,
    budgetPaise:
      p.budgetINR && p.budgetScope !== "item"
        ? paise(p.budgetINR)
        : prev.budgetPaise,
    profileBudgetPaise: prev.profileBudgetPaise,
    maxPricePaise:
      p.budgetINR && p.budgetScope === "item"
        ? Math.min(prev.maxPricePaise ?? Infinity, paise(p.budgetINR))
        : !p.refine &&
            !p.kitchen &&
            ["search", "restaurants", "constraints"].includes(p.intent)
          ? undefined
          : prev.maxPricePaise,
    quickAndCheap: p.quickAndCheap,
    minutes: p.minutes ?? prev.minutes,
    spicy: p.spicy ?? prev.spicy,
    hottest: p.hottest,
    sort: p.sort ?? prev.sort,
    meal: retainMeal ? prev.meal : p.meal,
    strictMeal: retainMeal ? prev.strictMeal : p.strictMeal,
    q:
      p.query ??
      (p.kitchen ||
      p.intent === "restaurants" ||
      (p.intent === "search" && (!p.sort || p.spicy !== undefined || p.diet))
        ? undefined
        : prev.q),
  };
}
