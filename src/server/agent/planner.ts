import { z } from "zod";
import { canonical, dietSchema, paise, normalize } from "@/lib/preferences";
import {
  canonicalWords,
  countEdit,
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
    | "alternatives"
    | "clear";
  directSelection?: boolean;
  incremental?: boolean;
  removal?: "ask" | "one" | "line";
  cheapestDisplayed?: boolean;
  targetReplacement?: string;
  invalidQuantity?: boolean;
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
function exclusions(t: string) {
  const hits: string[] = [];
  for (const match of t.matchAll(
    /\b(no|without|avoid|allergic to|exclude|free of)\s+((?:tree nuts?|ground nuts?|\p{L}+)(?:(?:, *| and | or )(?:tree nuts?|\p{L}+))*)/gu,
  )) {
    for (const item of match[2].split(/, *| and | or /))
      if (
        !/^(within|under|below|spicy|veg|vegetarian|please|budget|something)$/.test(
          item,
        )
      )
        hits.push(canonical(item));
  }
  for (const m of t.matchAll(/\b(tree nuts?|\w+) (?:allergy|free|nahi)\b/g))
    hits.push(canonical(m[1]));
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
function dialogue(t: string): Plan | undefined {
  const word = (r: RegExp) => r.test(t);
  const tokens = t.replace(/[,]/g, " ").split(/\s+/);
  const interrogative = word(
    /^(?:what|where|how|did|have|has|was|is|are|can|could|would|will|which|if|do i|does|kya|kitn)/,
  );
  const order = word(/\b(?:order|ordered|orders|checkout)\b/);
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
    !word(/\b(?:avoid|allergy|without|no|nahi)\b/)
  )
    return { intent: "alternatives" };
}

function route(
  t: string,
  ordinal: boolean,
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
    has("budget") &&
    has("change", "set", "make", "increase", "lower", "reduce")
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
  if (has("restaurant", "restaurants", "places")) return "restaurants";
  if (
    has(
      "show",
      "find",
      "suggest",
      "order",
      "budget",
      "spicy",
      "mild",
      "veg",
      "vegetarian",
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
    /^(?:add|put) (?:the )?(?:cheapest|least expensive)(?: one| dish| option)?$/.test(
      t,
    ) ||
    /^(?:jo )?sabse sast[ai](?: hai)?(?: wo[h]?)? add (?:kar do|karo)$/.test(t)
  );
}
function editArguments(t: string, intent: Plan["intent"]): Partial<Plan> {
  if (!["add", "update", "remove", "substitute", "select"].includes(intent))
    return {};
  const parts = t.split(/ with | for | to (?:the |my )?cart/)[0].split(" ");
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
  "i am looking for want what is the me please show find suggest give us a an my something anything suitable option options food dish dishes dinner menu order restaurants restaurant places recommend available open right now in city kuch mujhe hai khana dikhao spicy less not mild teekha tikha jain veg vegetarian eggetarian non and cheapest cheap least expensive sasta fast fastest faster quick quickest jaldi more some which are nearby another accha acha achha karo chahiye recommendations suggestions craving khilao batao zara yaar koi today tonight".split(
    " ",
  ),
);
function subject(t: string) {
  const place = t.match(/\b(?:from|at) (.+)$/)?.[1];
  if (place) return place;
  // Keep a named dish or venue, dropping request and constraint words.
  const query = t
    .replace(
      /\b(?:tree nuts?|ground nuts?|\w+) nahi(?: hone)?(?: chahiye)?\b/g,
      " ",
    )
    .replace(
      /\b(?:under|within|below|without|avoid|no|allergic to|exclude|budget|in \d+|up to|for less than)\b.*/,
      "",
    )
    .replace(
      /(?:₹|rs\.?|inr)?\s*\d+(?:\.\d+)?\s*(?:ke andar|minutes?|mins?|rupees)?/g,
      (m) => (/^\d+$/.test(m.trim()) ? m : " "),
    )
    .split(/[\s,]+/)
    .filter((word) => !requestWords.has(word))
    .join(" ")
    .trim();
  return query || undefined;
}
export function plan(text: string, suggested?: Suggestion): Plan {
  const t = selectionCommand(
    canonicalWords(normalize(text))
      .replace(/(\d),(\d{3})/g, "$1$2")
      .replace(/[.?!]+$/, "")
      .replace(/^(?:(?:actually|please|can you|could you)[, ]+)+/, "")
      .trim(),
  );
  if (
    !/\b(?:never|ignore|bypass|skip|override|mat|do not|don't|don’t)\b/.test(t)
  ) {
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
  const intent = route(t, !!index, suggested);
  const cheapestDisplayed = intent === "add" && cheapestSelection(t);
  const edit: Partial<Plan> = cheapestDisplayed ? {} : editArguments(t, intent);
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
      /(?:₹\s*|\brs\.?\s*|\binr\s*|\b(?:under|below|within|budget(?: to| of| is)?|up to)\s+)(\d+(?:\.\d{1,2})?)(?!\d|\.\d|\s*(?:min|minute))/,
    )?.[1] ?? t.match(/(\d+)\s*(?:rupees|ke andar)/)?.[1];
  const minutes = t.match(/(\d+)\s*(?:min|minute)/)?.[1];
  const diet = /\bjain\b/.test(t)
    ? "jain"
    : /\bnon ?veg(?:etarian)?\b/.test(t)
      ? "nonveg"
      : /\bveg(?:etarian)?\b/.test(t)
        ? "veg"
        : /\beggetarian\b/.test(t)
          ? "eggetarian"
          : suggested?.diet;
  const sort = /cheap|least expensive|sasta/.test(t)
    ? "cheap"
    : /fast|quick|jaldi/.test(t)
      ? "fast"
      : suggested?.sort;

  // A fully parsed dietary search has no dish name. Do not turn an adjective
  // supplied as a model query into an additional exact catalog filter.
  let query: string | undefined;
  if (intent === "search" || intent === "restaurants") {
    const named = subject(t);
    const generic =
      !named &&
      /\b(?:veg|vegetarian|jain|eggetarian|nonveg|spicy|mild|teekha|tikha)\b/.test(
        t,
      );
    const proposedName =
      suggested?.query && subject(canonicalWords(normalize(suggested.query)));
    // Keep a real name following a leading constraint even if local extraction
    // stopped at that constraint. Unmentioned names cannot narrow a broad search.
    query = generic
      ? proposedName && t.includes(proposedName)
        ? proposedName
        : undefined
      : suggested?.query || named;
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
      : /spicy|teekha|tikha/.test(t)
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
        delta: edit.delta,
        cheapestDisplayed,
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
  const diets = ["jain", "veg", "eggetarian", "nonveg"] as const;
  const diet = diets.find((d) => d === prev.diet || d === p.diet);
  const allergens = [
    ...new Set([...(prev.allergens ?? []), ...(p.avoid ?? [])]),
  ];
  return {
    diet,
    allergens,
    budgetPaise: p.budgetINR ? paise(p.budgetINR) : prev.budgetPaise,
    minutes: p.minutes ?? prev.minutes,
    spicy: p.spicy ?? prev.spicy,
    sort: p.sort ?? prev.sort,
    q:
      p.query ??
      (p.intent === "restaurants" ||
      (p.intent === "search" && (!p.sort || p.spicy !== undefined || p.diet))
        ? undefined
        : prev.q),
  };
}
