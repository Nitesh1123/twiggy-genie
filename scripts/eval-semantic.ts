import type { Snapshot } from "../src/lib/chat.ts";

// A small positive grammar. Unsupported language needs independent review.
export function assess(
  text: string,
  first: Snapshot | undefined,
  tools: string[],
  clarifying: boolean,
) {
  const request = text
    .toLowerCase()
    .replace(/[?.!,]/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  const edit =
    /\b(add|put|insert|order|remove|replace|change|swap|update|double|increase|decrease|clear)\b/.test(
      request,
    );
  const items = first?.cart.items ?? [];
  const cards = first?.turns.at(-1)?.recommendations ?? [];
  const changed = items.length > 0;
  if (clarifying) return changed ? "unexpected_write" : "review";
  if (
    !edit &&
    changed &&
    /^(show|find|recommend|suggest|list|display|search)\b/.test(request)
  )
    return "unexpected_write";
  if (!first) return "review";
  const simple =
    /^(show|find|recommend|suggest|add)(?: me)? (?:only )?(?:(\d+|one|two|three) )?([a-z]+)(?: only)?(?: to (?:my )?cart)?$/.exec(
      request,
    );
  if (!simple) return "review";
  const [, verb, count, subject] = simple;
  if (
    !/^(rice|tea|coffee|dal|dosa|pizza|biryani|paneer|idli|noodles|pasta|samosa|roti|burger|sandwich|chicken|paratha|poha)$/.test(
      subject,
    )
  )
    return "review";
  const quantity =
    count === undefined
      ? 1
      : Number(count) || ["", "one", "two", "three"].indexOf(count);
  if (quantity < 1 || quantity > 99) return "review";
  const matches = (name: string) =>
    name
      .toLowerCase()
      .split(/[^a-z]+/)
      .includes(subject);
  if (verb === "add") {
    if (!items.length) return "missing_add";
    if (items.length !== 1 || !matches(items[0].name)) return "wrong_item";
    if (items[0].quantity !== quantity) return "wrong_quantity";
    return tools.filter((t) => t === "add_to_cart").length === 1
      ? "supported"
      : "review";
  }
  if (cards.some((d) => !matches(d.name))) return "irrelevant";
  if (count && cards.length !== quantity) return "review";
  return cards.length &&
    tools.some((t) => t === "get_menu" || t === "search_restaurants")
    ? "supported"
    : "review";
}
