import type { Cart } from "@/lib/commerce";
import type { ChatTurn, DishRecommendation } from "@/components/ordering/types";
import { rupees } from "@/lib/preferences";
import type { State } from "./session";
import type { Tools } from "./mcp";
import type { Plan } from "./planner";
import { card, clarify, matchesTime, rules } from "./discovery";
import { askDishes } from "./references";
import { allowance } from "./spending";

// These handlers have no mutation or approval path. A cart quote is never
// evidence of a payment. All amounts are integer paise from this turn's view.
export function cartAnswer(
  cart: Cart,
  p: Plan,
  state: State,
  turn: ChatTurn,
  lineId?: string,
  profileBudgetPaise?: number,
) {
  const { items, totalPaise: total, warnings } = cart;
  const { remainingAllowancePaise: left, activeBudgetPaise: limit } = allowance(
    cart,
    state,
    profileBudgetPaise,
  );
  const remaining =
    limit === undefined
      ? warnings.includes("budget")
        ? "Your cart is already over budget."
        : "I can’t verify your remaining budget."
      : total > limit
        ? "Your cart is " +
          rupees(total - limit) +
          " over your " +
          rupees(limit) +
          " order budget."
        : "You have " + rupees(left!) + " remaining in your order budget.";
  const availability = warnings.includes("closed")
    ? " This restaurant is closed. Additions and checkout are unavailable. You can keep this cart, remove an item or find similar food elsewhere."
    : warnings.length
      ? " Review the cart warnings before ordering."
      : "";
  const summary = items.length
    ? "Your cart contains " +
      items.map((l) => l.quantity + " × " + l.name).join(", ") +
      ". Total " +
      rupees(total) +
      "."
    : "Your cart is empty. Total " + rupees(0) + ".";
  if (p.intent !== "estimate") {
    turn.content = summary + " " + remaining + availability;
    return;
  }
  const line =
    items.find((l) => l.itemId === (lineId ?? state.lastLine)) ??
    (items.length === 1 && !lineId ? items[0] : undefined);
  if (!line) {
    clarify(
      turn,
      items.length
        ? "Which cart item should I price? Please select a line first."
        : "Which dish should I price? Your cart is empty.",
    );
    return;
  }
  const count = p.quantity ?? 1;
  const projected =
    total + line.unitPaise * (p.incremental ? count : count - line.quantity);
  turn.content =
    remaining +
    " " +
    line.name +
    " costs " +
    rupees(line.unitPaise) +
    " per portion. " +
    (p.incremental
      ? count === 1
        ? "Another portion"
        : count + " more portions"
      : count + " in total") +
    " would bring your cart to " +
    rupees(projected) +
    (limit === undefined
      ? "."
      : projected > limit
        ? ", " + rupees(projected - limit) + " over budget."
        : ", leaving " + rupees(limit - projected) + ".") +
    availability;
}

export async function orderAnswer(
  tools: Tools,
  state: State,
  turn: ChatTurn,
  payment: boolean,
) {
  let order;
  try {
    const id = (await tools.recentOrders(true))[0];
    order = id ? await tools.call("track", { orderId: id }) : undefined;
  } catch (error) {
    if (
      error instanceof Error &&
      ["unavailable", "not_found", "tool_error"].includes(error.message)
    ) {
      turn.content =
        "I can’t verify your order history or payment right now. Check your orders before trying again.";
      return;
    }
    throw error;
  }
  if (order && state.order?.orderId === order.orderId) state.order = order;
  const status = order
    ? "Your most recent order was placed. Its current status is " +
      order.status.toLowerCase().replaceAll("_", " ") +
      "."
    : "I found no order placed on this account." +
      (state.pending ? " A preview alone doesn’t place an order." : "");
  turn.content =
    (payment
      ? "I can’t verify payment. Order placement doesn’t establish that you paid. "
      : "") + status;
}

export async function fastest(
  tools: Tools,
  state: State,
  turn: ChatTurn,
  cart: Cart,
) {
  const fresh: DishRecommendation[] = [];
  // At most five displayed dishes. Do not substitute another search or a different
  // item when one of the compared recommendations has gone stale.
  delete state.selected;
  for (const id of new Set(state.options.map((d) => d.restaurantId))) {
    if (!id) continue;
    const menu = await tools.call("menu", {
      restaurantId: id,
      ...rules(state.criteria),
    });
    for (const old of state.options.filter((d) => d.restaurantId === id)) {
      const dish = menu.items.find((d) => d.itemId === old.id);
      if (
        !dish?.eligible ||
        !menu.restaurant.open ||
        dish.pricePaise !== old.pricePaise ||
        !matchesTime(dish, state.criteria)
      )
        continue;
      if (
        cart.restaurantId === id &&
        (dish.pricePaise > (cart.remainingBudgetPaise ?? Infinity) ||
          cart.totalPaise + dish.pricePaise >
            (state.criteria.budgetPaise ?? Infinity))
      )
        continue;
      fresh.push(card(menu, dish));
    }
  }
  if (!fresh.length || fresh.length !== state.options.length) {
    state.options = [];
    clarify(
      turn,
      "There are no current options to compare. Would you like a fresh search at open restaurants?",
      ["Find similar food from open restaurants"],
    );
    return;
  }
  const best = Math.min(...fresh.map((d) => d.etaMinutes!));
  const tied = fresh.filter((d) => d.etaMinutes === best);
  if (tied.length > 1) {
    askDishes(state, turn, { intent: "select" }, tied);
    turn.content = "These tie at " + best + " min. " + turn.content;
    return;
  }
  const d = tied[0];
  state.selected = d.id;
  turn.recommendations = [d];
  turn.content =
    d.name +
    " at " +
    d.restaurantName +
    " is fastest at an estimated " +
    best +
    " min. " +
    rupees(d.pricePaise) +
    " per portion.";
}
