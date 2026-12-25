import type {
  ChatTurn,
  DishRecommendation,
  ClarificationChoice,
} from "@/components/ordering/types";
import type { Choice, State } from "./session";
import type { Plan } from "./planner";
import { normalize, rupees } from "@/lib/preferences";
import { ChatError } from "./mcp";
import { descriptor } from "./language";

// The index identifies a position, never permission to ignore a description.
export function conflicts(p: Plan, name: string) {
  if (!p.index && !/^last\b/.test(p.target ?? "")) return false;
  const description = descriptor(normalize(p.target ?? ""));
  return !!description && !normalize(name).includes(description);
}

export function termOf(target = "") {
  return normalize(target)
    .replace(/^(?:regular|plain|normal|spicy|mild)\s+/, "")
    .replace(/[.!?]+$/, "");
}
export function candidates<
  T extends { name: string; spiceLevel?: number | null },
>(items: T[], p: Plan, selected?: T) {
  if (p.index) return items.slice(p.index - 1, p.index);
  if (/^last\b/.test(p.target ?? "")) return items.slice(-1);
  const term = termOf(p.target);
  const filtered =
    p.spicy === undefined
      ? items
      : items.filter(
          (d) =>
            d.spiceLevel != null &&
            (p.spicy ? d.spiceLevel >= 4 : d.spiceLevel <= 2),
        );
  if (!term || /^(it|this|that|one|item|this one|that one)$/.test(term))
    return selected && filtered.includes(selected) ? [selected] : filtered;
  const exact = filtered.filter((d) => normalize(d.name) === term);
  if (exact.length || /^(regular|plain|normal)\b/.test(p.target ?? ""))
    return exact;
  return filtered.filter((d) => normalize(d.name).includes(term));
}
export function ask(
  state: State,
  turn: ChatTurn,
  plan: Plan,
  question: string,
  options: (Omit<ClarificationChoice, "id"> & { ref: string })[],
  extra: Pick<
    NonNullable<State["clarification"]>,
    "options" | "replacement" | "lineId"
  > = {},
) {
  turn.content = question;
  const choices: Choice[] = [];
  turn.clarificationChoices = options.map(({ ref, ...display }, index) => {
    const id = crypto.randomUUID();
    choices.push({ id, ref, spiceLevel: display.spiceLevel });
    return {
      ...display,
      id,
      prompt: display.prompt ?? "Option " + (index + 1),
    };
  });
  state.clarification = {
    plan,
    until: Date.now() + 5 * 60_000,
    revision: state.cartRevision ?? 0,
    choices,
    ...extra,
  };
}
export function askDishes(
  state: State,
  turn: ChatTurn,
  plan: Plan,
  options: DishRecommendation[],
  replacement?: string,
) {
  const list = options.slice(0, 8);
  ask(
    state,
    turn,
    plan,
    "Which dish do you mean? " +
      list
        .map(
          (d, i) =>
            i +
            1 +
            ". " +
            d.name +
            " at " +
            d.restaurantName +
            " · " +
            rupees(d.pricePaise) +
            " · spice " +
            (d.spiceLevel ? d.spiceLevel + "/5" : "unknown") +
            " · " +
            d.etaMinutes +
            " min",
        )
        .join(". "),
    list.map((d) => ({
      ref: d.id,
      label: d.name,
      restaurantName: d.restaurantName,
      pricePaise: d.pricePaise,
      kind: d.kind,
      jain: d.jain,
      spiceLevel: d.spiceLevel,
      etaMinutes: d.etaMinutes,
      note: d.rating ? "Rated " + d.rating + "/5" : undefined,
    })),
    { options: list, replacement },
  );
}
export function resolveChoice(state: State, plan: Plan, id?: string) {
  const pending = state.clarification;
  if (!pending) {
    if (id) throw new ChatError("stale_choice");
    return;
  }
  if (!id && (plan.intent !== "select" || !plan.directSelection)) return;
  if (
    !pending.until ||
    pending.until <= Date.now() ||
    pending.revision !== state.cartRevision
  )
    throw new ChatError("stale_choice");
  const found = id
    ? pending.choices.find((c) => c.id === id)
    : candidates(
        pending.choices.map((c) => ({ ...c, name: "" })),
        plan,
      );
  const choice = Array.isArray(found)
    ? found.length === 1
      ? found[0]
      : undefined
    : found;
  if (!choice) throw new ChatError("ambiguous_choice");
  return { pending, ref: choice.ref };
}
