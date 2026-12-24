import type { Plan } from "./planner";

const words = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
export const ordinals = ["first", "second", "third", "fourth", "fifth"];

const counts = new Map(
  [...words, "ek", "do", "teen", "chaar"].map((word, i) => [
    word,
    i < words.length ? i : i - words.length + 1,
  ]),
);
export function numberOf(token: string) {
  return /^\d+$/.test(token) ? Number(token) : counts.get(token);
}

// Limit spelling normalization to individual tokens, never a fuzzy match on dish names.
const aliases = new Map(
  Object.entries({
    shw: "show",
    gimme: "show",
    im: "i am",
    spcy: "spicy",
    chatpata: "spicy",
    chatpati: "spicy",
    meetha: "dessert",
    mithai: "dessert",
    bhejo: "show",
    pehla: "first",
    pehli: "first",
    pahla: "first",
    dusra: "second",
    doosra: "second",
    dusri: "second",
    teesra: "third",
    tisra: "third",
    chautha: "fourth",
    paanchva: "fifth",
    "1st": "first",
    "2nd": "second",
    "3rd": "third",
    "4th": "fourth",
    "5th": "fifth",
    daalna: "daal",
    dalo: "daalo",
    badhao: "badha",
    badhaao: "badha",
    chahie: "chahiye",
    chahiyeh: "chahiye",
    tikhaa: "tikha",
    teekhaa: "teekha",
    dikhaao: "dikhao",
    dikha: "dikhao",
    pls: "please",
    plz: "please",
    kr: "kar",
    kro: "karo",
    paanch: "five",
    panch: "five",
    saat: "seven",
    aath: "eight",
    das: "ten",
  }),
);
export function canonicalWords(t: string) {
  return t
    .replace(/\bi['’]m\b/g, "i am")
    .replace(/\b[a-z0-9]+\b/g, (word) => aliases.get(word) ?? word);
}

// Recognize a complete count expression before general edit routing. A trailing
// "do" in an imperative is a helper verb, while the count at the front can be two.
export function countEdit(t: string): Plan | undefined {
  const tokens = t
    .replace(/(?:,? please)$/, "")
    .replace(/ (?:kar|daal|badha) do$/, (s) =>
      s.startsWith(" kar") ? "" : s.slice(0, -3),
    )
    .split(" ");
  const has = (...ws: string[]) => ws.some((w) => tokens.includes(w));
  const plus =
    has("more", "extra", "aur", "badha", "another") ||
    (has("increase", "raise", "bump") && has("by"));
  const minus = has(
    "reduce",
    "lower",
    "decrease",
    "kam",
    "less",
    "fewer",
    "ghata",
  );
  const absolute =
    has(
      "bas",
      "sirf",
      "chahiye",
      "make",
      "set",
      "change",
      "update",
      "quantity",
    ) ||
    (has("increase", "reduce", "decrease", "lower") && has("to"));
  const numbers = tokens.map(numberOf).filter((n) => n !== undefined);
  if (numbers.length > 1 && (plus || minus || absolute || has("add", "put")))
    return { intent: "clarify" };
  if (!plus && !minus && !absolute) return;
  // Unknown words may denote a named line, a price question or an exclusion.
  if (!tokens.every((w) => numberOf(w) !== undefined || editWords.has(w)))
    return;
  if (!numbers.length) return;
  if ((plus && minus) || (plus && has("to"))) return { intent: "clarify" };
  const n = numbers[0];
  if (n < 1 || n > 99) return { intent: "clarify", invalidQuantity: true };
  if (has("to") || (absolute && !plus && !minus))
    return { intent: "update", quantity: n };
  if (minus && n === 1) return { intent: "remove", removal: "one" };
  return { intent: "update", delta: minus ? -n : n };
}
const editWords = new Set(
  "make that it this its the quantity qty portions portion servings serving pieces units of to by set update change increase decrease lower raise bump up reduce add put more extra another less fewer only just aur daal daalo badha kam ghata kar karo bas sirf hi chahiye mujhe isko iski isme isse ek".split(
    " ",
  ),
);

// Word order differs between English and Hinglish. Require an explicit add verb.
export function selectionCommand(t: string) {
  const match =
    /^(?:the )?(first|second|third|fourth|fifth|last|cheapest)(?: wala| wali| one| option| item)? (?:add|daal)(?: kar)? (?:do|karo)$/.exec(
      t,
    );
  return match ? "add the " + match[1] + " one" : t;
}
