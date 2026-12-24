import type { MemoryAction } from "@/lib/chat";
import type { Cart } from "@/lib/commerce";
import { normalize, rupees } from "@/lib/preferences";
import type {
  ChatTurn,
  DishRecommendation,
  PreviousOrderSummary,
} from "@/components/ordering/types";
import { currentAccount } from "@/server/auth/session";
import { tighten } from "@/server/commerce/catalog";
import { rules } from "@/server/agent/discovery";
import { ChatError, type Tools } from "@/server/agent/mcp";
import type { State } from "@/server/agent/session";
import { ask } from "@/server/agent/references";
import { recommendations } from "./context";
import { forCustomer, memoryEnabled } from "./history";

// A previous review can outlive the panel, including across tabs. An old
// selection must not carry personal context past opt-out or expiry.
export async function refreshMemoryOptions(uid: string, state: State) {
  const ref = state.memoryRef;
  if (!ref) return;
  const account = await currentAccount();
  if (!account || account.userId !== uid) throw new ChatError("unauthorized");
  if (ref.until > Date.now() && (await memoryEnabled(account))) return;
  delete state.memoryRef;
  delete state.selected;
  delete state.optionsUntil;
  delete state.clarification;
  state.options = [];
}

export async function freshCatalog(tools: Tools, state: State, cart: Cart) {
  const { menus } = await tools.call("search", {
    ...tighten(cart.constraints, rules(state.criteria)),
    includeMenu: true,
  });
  return recommendations(menus ?? [], cart, state.criteria, new Date());
}

const date = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
function describe(order: PreviousOrderSummary) {
  return order.items
    .map((i) => {
      const price =
        i.priceChanged && i.currentUnitPaise !== null
          ? " → " + rupees(i.currentUnitPaise) + " now"
          : "";
      const reason = i.currentlyEligible
        ? ""
        : " (" + i.eligibilityReasons.join(" ") + ")";
      return (
        i.previousQuantity +
        " × " +
        i.dishName +
        " at " +
        rupees(i.previousUnitPaise) +
        " each" +
        price +
        reason
      );
    })
    .join(", ");
}

export async function review(
  uid: string,
  action: MemoryAction,
  state: State,
  tools: Tools,
  cart: Cart,
  turn: ChatTurn,
  fromChoice = false,
) {
  const { target } = action;
  const ref = state.memoryRef;
  const prior =
    ref && ref.until > Date.now() && ref.revision === cart.revision
      ? ref.source
      : undefined;
  delete state.memoryRef;
  delete state.pending;
  delete state.selected;
  state.options = [];
  const show = (options: DishRecommendation[], message: string) => {
    state.options = options.slice(0, 8);
    if (state.options.length === 1) state.selected = state.options[0].id;
    if (state.options.length) turn.recommendations = state.options;
    turn.content =
      message +
      (state.options.length ? " Choose a dish to add one portion." : "") +
      " Your cart is unchanged.";
    return cart;
  };
  const catalog = await freshCatalog(tools, state, cart);
  if (target === "meal")
    return show(
      catalog.timeOfDay.dishes,
      catalog.timeOfDay.periodLabel +
        (catalog.timeOfDay.dishes.length
          ? ". Open options that fit your filters."
          : ". No eligible options right now."),
    );
  const account = await currentAccount();
  if (!account || account.userId !== uid) throw new ChatError("unauthorized");
  const memory = await forCustomer(account, catalog);
  if (!memory.enabled)
    return show(
      [],
      "Order memory is paused. Turn it on to use previous deliveries.",
    );
  const orders = memory.recentOrders;
  if (!orders.length)
    return show(
      [],
      "There are no delivered orders to review yet. Try asking for a meal suggestion.",
    );
  let source =
    action.source ??
    (["again", "similar"].includes(target) ? prior : undefined);
  if (!source && target === "usual") {
    const top = memory.frequentDishes[0]?.orderCount;
    const tied = memory.frequentDishes.filter((d) => d.orderCount === top);
    if (tied.length > 1) {
      ask(
        state,
        turn,
        { intent: "clarify" },
        "These dishes appeared equally often. Which one should I review?",
        tied.map((d) => ({
          ref: d.itemId,
          label: d.dishName,
          restaurantName: d.restaurantName,
        })),
      );
      state.clarification!.memory = "itemId";
      return cart;
    }
    if (tied.length) source = { itemId: tied[0].itemId };
  }
  const yesterday = date.format(new Date(Date.now() - 86400000));
  const list =
    target === "yesterday"
      ? orders.filter(
          (o) => date.format(new Date(o.completedAtIso)) === yesterday,
        )
      : orders;
  if (
    !source &&
    (!list.length ||
      (list.length > 1 && ["usual", "again", "yesterday"].includes(target)))
  ) {
    ask(
      state,
      turn,
      { intent: "clarify" },
      !list.length
        ? "I don’t see a delivery from yesterday among your recent orders. Which delivery did you mean?"
        : target === "usual"
          ? "No repeated favourite yet. Which delivery should I review?"
          : "Which delivery should I review?",
      (list.length ? list : orders).slice(0, 4).map((o) => ({
        ref: o.orderId,
        label: o.items[0].dishName,
        restaurantName: o.restaurantName,
        note: o.completedLabel,
      })),
    );
    state.clarification!.memory = "orderId";
    return cart;
  }
  source ??= { orderId: list[0].orderId };
  const id = "itemId" in source ? source.itemId : undefined;
  const frequent = memory.frequentDishes.find((d) => d.itemId === id);
  const order =
    "orderId" in source
      ? orders.find((o) => o.orderId === source.orderId)
      : undefined;
  if (!order && !frequent)
    return show(
      [],
      "That selection is no longer available. Please refresh your recent orders.",
    );
  state.memoryRef = {
    source,
    until: Date.now() + 300000,
    revision: cart.revision,
  };
  const ids = new Set(order ? order.items.map((i) => i.itemId) : [id]);
  if (target === "similar") {
    const name = order?.items[0].dishName ?? frequent!.dishName;
    // 07F's Similar callback carries a label. If multiple kitchens offered that
    // name, bind the choice to an owned ID before using it as a reference.
    if (action.source && !fromChoice) {
      const matches = new Map<
        string,
        { ref: string; label: string; restaurantName: string }
      >();
      for (const o of orders.slice(0, 3)) {
        const first = o.items[0];
        if (first.dishName === name && !matches.has(first.itemId))
          matches.set(first.itemId, {
            ref: "o:" + o.orderId,
            label: name,
            restaurantName: o.restaurantName,
          });
      }
      for (const d of memory.frequentDishes)
        if (d.dishName === name && !matches.has(d.itemId))
          matches.set(d.itemId, {
            ref: "d:" + d.itemId,
            label: name,
            restaurantName: d.restaurantName,
          });
      if (matches.size > 1) {
        delete state.memoryRef;
        ask(
          state,
          turn,
          { intent: "clarify" },
          "Which kitchen’s dish should I use for similar options?",
          [...matches.values()],
        );
        state.clarification!.memory = "similar";
        return cart;
      }
    }
    const cuisine = order?.cuisine ?? frequent?.cuisine;
    const words = normalize(name)
      .split(" ")
      .filter((w) => w.length >= 3);
    const score = (d: DishRecommendation) =>
      words.filter((w) => normalize(d.name).split(" ").includes(w)).length * 2 +
      Number(
        !!cuisine &&
          catalog.byId.get(d.id)?.menu.restaurant.cuisine === cuisine,
      );
    const choices = catalog.candidates
      .filter((d) => !ids.has(d.id) && score(d) > 0)
      .sort((a, b) => score(b) - score(a));
    return show(
      choices.slice(0, 4),
      choices.length
        ? "These options share dish names or cuisine with " + name + "."
        : "No similar eligible dishes are open within your current limits.",
    );
  }
  if (frequent) {
    const d = frequent;
    return show(
      catalog.candidates.filter(
        (i) => i.id === d.itemId && d.currentlyEligible,
      ),
      d.dishName +
        " from " +
        d.restaurantName +
        " appeared in " +
        d.orderCount +
        " delivered orders. Last price " +
        rupees(d.previousUnitPaise) +
        (d.priceChanged && d.currentUnitPaise !== null
          ? ", now " + rupees(d.currentUnitPaise)
          : "") +
        ". " +
        d.eligibilityReasons.join(" "),
    );
  }
  const o = order!;
  const options = o.items.flatMap((i) =>
    i.currentlyEligible
      ? catalog.candidates.filter((d) => d.id === i.itemId)
      : [],
  );
  return show(
    options,
    (target === "usual" ? "No repeated favourite yet. " : "") +
      o.restaurantName +
      " · " +
      o.completedLabel +
      ". " +
      describe(o) +
      ". Previous total " +
      rupees(o.previousTotalPaise) +
      ". " +
      o.statusReasons.join(" "),
  );
}
