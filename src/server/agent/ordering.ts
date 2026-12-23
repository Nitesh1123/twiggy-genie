import type { Cart, Menu, Order } from "@/lib/commerce";
import { normalize, rupees } from "@/lib/preferences";
import type { Message, Snapshot } from "@/lib/chat";
import type { ChatTurn, OrderTrackingData } from "@/components/ordering/types";
import type { State } from "./session";
import { ChatError, type Tools } from "./mcp";
import {
  card,
  clarify,
  discover,
  explain,
  matchesTime,
  rules,
} from "./discovery";
import {
  ask,
  askDishes,
  candidates,
  resolveChoice,
  termOf,
} from "./references";
import { cartAnswer, orderAnswer, fastest } from "./questions";
import { pricedChange } from "./feedback";
import { explicit, type Plan, merge } from "./planner";

export function tracking(
  order: Order,
  restaurantName: string,
): OrderTrackingData {
  return {
    orderId: order.orderId,
    currentStatus: order.status,
    restaurantName,
    totalPaise: order.totalPaise,
    events: order.history.map((h) => ({ status: h.status, timestamp: h.at })),
    canCancel: ["PLACED", "ACCEPTED"].includes(order.status),
  };
}
function assertCart(cart: Cart, m: Menu, state: State) {
  if (cart.warnings.length) throw new ChatError(cart.warnings[0]);
  for (const line of cart.items) {
    const d = m.items.find((d) => d.itemId === line.itemId);
    if (
      !d?.eligible ||
      (state.criteria.minutes !== undefined &&
        d.etaMinutes > state.criteria.minutes) ||
      line.unitPaise !== d.pricePaise
    )
      throw new ChatError("constraints_changed");
  }
}
export async function snapshot(
  id: string,
  state: State,
  tools: Tools,
  cart: Cart,
): Promise<Snapshot> {
  state.cartRevision = cart.revision;
  state.cartRestaurantId = cart.restaurantId;
  const seen = tools.displayMenu();
  const sameMenu =
    seen &&
    !cart.warnings.length &&
    seen.restaurant.restaurantId === cart.restaurantId &&
    cart.items.every((line) =>
      seen.items.some(
        (d) =>
          d.itemId === line.itemId &&
          d.name === line.name &&
          d.pricePaise === line.unitPaise,
      ),
    );
  const m = !cart.restaurantId
    ? null
    : sameMenu
      ? seen
      : await tools.call("menu", { restaurantId: cart.restaurantId });
  const cartItems = cart.items.map((x) => {
    const d = m?.items.find((d) => d.itemId === x.itemId);
    return {
      itemId: x.itemId,
      dishId: x.itemId,
      name: x.name,
      quantity: x.quantity,
      unitPricePaise: x.unitPaise,
      kind: d?.kind ?? null,
      jain: d?.jain,
      allergensNote: d?.allergens?.join(", "),
    };
  });
  const p = state.pending;
  if (
    p &&
    (Date.parse(p.ticket.expiresAt) <= Date.now() ||
      p.ticket.cart.revision !== cart.revision ||
      p.ticket.cart.totalPaise !== cart.totalPaise ||
      cart.warnings.length)
  )
    delete state.pending;
  const active = state.pending;
  return {
    conversationId: id,
    turns: state.turns,
    cart,
    cartItems,
    cartRestaurantName: m?.restaurant.name,
    approval: active?.phase ?? "none",
    orderPreview: active
      ? {
          confirmationId: active.nonce,
          revision: cart.revision,
          restaurantName: active.restaurant,
          items: cartItems,
          totalPaise: cart.totalPaise,
          expiresAtIso: active.ticket.expiresAt,
          requiresHighValueConfirmation: active.ticket.requiresExtraApproval,
        }
      : null,
    tracking: state.order
      ? tracking(state.order, state.restaurant ?? "Your restaurant")
      : null,
    order: state.order ?? null,
  };
}

export async function respond(
  input: Message,
  state: State,
  tools: Tools,
  cart: Cart,
  turn: ChatTurn,
  p: Plan,
) {
  let a = input.action;
  const pending = state.pending;
  const command = a?.type ?? explicit(input.message);
  const stop = (code: string): never => {
    throw new ChatError(code);
  };
  if (input.revision !== undefined && input.revision !== cart.revision)
    stop("stale_cart");
  const revised =
    state.cartRevision !== undefined && state.cartRevision !== cart.revision;
  if (revised) delete state.lastLine;
  if (revised || !state.optionsUntil || state.optionsUntil <= Date.now()) {
    state.options = [];
    delete state.selected;
  }
  state.cartRevision = cart.revision;
  state.cartRestaurantId = cart.restaurantId;
  const pick = resolveChoice(state, p, a?.type === "choice" ? a.id : undefined);
  delete state.clarification;
  if (pick) {
    p = pick.pending.plan;
    a = undefined;
    if (pick.ref === "keep" && !pick.pending.options) {
      turn.content = "I kept your cart unchanged.";
      return cart;
    }
    // A generic ordinal must never authorize clearing a different restaurant's cart.
    if (p.intent === "clear" && (command !== "choice" || pick.ref !== "start"))
      return stop("ambiguous_choice");
    if (pick.pending.lineId && p.intent === "remove")
      p = { ...p, removal: pick.ref === "one" ? "one" : "line" };
  }
  if (!a && ["balance", "cart", "estimate"].includes(p.intent)) {
    cartAnswer(cart, p, state, turn, pick?.ref);
    return cart;
  }
  if (!a && (p.intent === "placed" || p.intent === "payment")) {
    await orderAnswer(tools, state, turn, p.intent === "payment");
    return cart;
  }
  if (!a && p.intent === "fastest") {
    await fastest(tools, state, turn, cart);
    return cart;
  }
  const orderAction =
    command === "cancel" || p.intent === "cancel"
      ? "cancel"
      : p.intent === "track"
        ? "track"
        : undefined;
  if (!orderAction && !["explain", "allergens"].includes(p.intent))
    delete state.pending;
  if (!a && p.intent === "clear") {
    const anchor = cart.items[0];
    if (!anchor) return stop("empty_cart");
    const cleared = await tools.call("remove", {
      revision: cart.revision,
      itemId: anchor.itemId,
      clearAll: true,
    });
    delete state.lastLine;
    delete state.selected;
    state.options = [];
    turn.content = "Your cart is empty.";
    if (pick) {
      await discover(tools, state, turn, cleared);
      turn.content =
        "You approved clearing the previous cart. Choose a new dish to add. " +
        turn.content;
    }
    return cleared;
  }
  if (command === "dismiss") {
    turn.content = "Preview closed. Your cart is unchanged.";
    return cart;
  }
  if (command === "approve" || command === "extra") {
    const nonce =
      a?.type === "approve" || a?.type === "extra" ? a.nonce : input.previewId;
    if (
      !pending ||
      !input.conversationId ||
      nonce !== pending.nonce ||
      pending.phase !== (command === "approve" ? "confirm" : "extra")
    )
      return stop("confirmation_invalid");
    const ticket = pending.ticket;
    if (Date.parse(ticket.expiresAt) <= Date.now())
      stop("confirmation_expired");
    if (
      ticket.cart.revision !== cart.revision ||
      ticket.cart.totalPaise !== cart.totalPaise ||
      cart.warnings.length
    )
      stop("stale_cart");
    if (ticket.requiresExtraApproval && command === "approve") {
      state.pending = {
        ...pending,
        nonce: crypto.randomUUID(),
        phase: "extra",
      };
      turn.content =
        "This exceeds ₹2,000. Separately approve " +
        rupees(cart.totalPaise) +
        " to place this order.";
      return cart;
    }
    const order = await tools.call("place", {
      confirmationId: ticket.confirmationId,
      confirmed: true,
      extraApproved: command === "extra",
    });
    state.order = order;
    state.restaurant = pending.restaurant;
    state.venues = Object.fromEntries([
      [order.orderId, pending.restaurant],
      ...Object.entries(state.venues ?? {}).slice(0, 4),
    ]);
    delete state.lastLine;
    state.options = [];
    delete state.selected;
    state.criteria = {};
    turn.content =
      "Order placed · " +
      rupees(order.totalPaise) +
      ". You can follow it below.";
    return tools.call("view", {});
  }

  if (orderAction) {
    await answerOrder(
      state,
      tools,
      turn,
      orderAction,
      a?.type === "cancel" ? a.orderId : pick?.ref,
    );
    return cart;
  }
  if (!a && p.intent === "clarify") {
    if (p.invalidQuantity) return stop("quantity_limit");
    clarify(
      turn,
      pending
        ? "I haven’t placed anything. Would you like a fresh preview?"
        : "Would you like to find a dish, see your cart, or review an order?",
      pending ? ["Review cart"] : ["Show my cart", "Suggest vegetarian dishes"],
    );
    return cart;
  }
  if (!a && ["explain", "allergens", "select"].includes(p.intent)) {
    if (pick?.pending.options) {
      state.selected = pick.ref;
      p = { intent: p.intent };
    }
    await explain(tools, state, p, turn);
    return cart;
  }
  if (a?.type === "alternatives") {
    const line = cart.items.find((l) => l.itemId === a.itemId);
    if (!line) return stop("not_found");
    state.lastLine = line.itemId;
    clarify(
      turn,
      "What should replace " +
        line.name +
        "? Choose an option or name another dish from this restaurant.",
      [
        "Replace it with something less spicy",
        "Replace that with something cheaper",
      ],
    );
    return cart;
  }
  const browsing =
    !a && ["search", "restaurants", "constraints"].includes(p.intent);
  if (!a && p.intent === "alternatives") {
    delete state.criteria.q;
    await discover(tools, state, turn, cart, undefined, false, true);
    return cart;
  }
  if (
    browsing &&
    cart.items.length &&
    p.spicy !== undefined &&
    !pick &&
    p.intent !== "constraints"
  ) {
    // Spice is a discovery preference. New safety and delivery limits still apply at checkout.
    state.options = [];
    delete state.selected;
    const { spicy, ...hard } = p;
    state.criteria = merge(state.criteria, {
      ...hard,
      query: state.criteria.q,
      sort: state.criteria.sort,
    });
    ask(
      state,
      turn,
      p,
      "Your cart is unchanged. Would you like to browse " +
        (spicy ? "spicy" : "mild") +
        " additions separately, or keep the current selection?",
      [
        {
          ref: "browse",
          label: "Browse " + (spicy ? "spicy" : "mild") + " additions",
        },
        { ref: "keep", label: "Keep my cart" },
      ],
    );
    return cart;
  }
  if (
    !a &&
    (browsing ||
      p.intent === "add" ||
      p.intent === "update" ||
      p.intent === "substitute")
  )
    state.criteria = merge(state.criteria, p);
  const c = state.criteria;
  if (a?.type === "menu" || browsing) {
    await discover(
      tools,
      state,
      turn,
      cart,
      a?.type === "menu" ? a.restaurantId : undefined,
      p.intent === "restaurants",
    );
    return cart;
  }
  if (a?.type === "preview" || (!a && p.intent === "preview")) {
    if (!cart.restaurantId) return stop("empty_cart");
    const m = await tools.call("menu", {
      restaurantId: cart.restaurantId,
      ...rules(c),
    });
    assertCart(cart, m, state);
    const ticket = await tools.call("preview", {
      revision: cart.revision,
      ...rules(c),
    });
    state.pending = {
      ticket,
      nonce: crypto.randomUUID(),
      phase: "confirm",
      restaurant: m.restaurant.name,
    };
    turn.content =
      "Review " +
      ticket.cart.items.map((l) => l.quantity + " × " + l.name).join(", ") +
      " for " +
      rupees(ticket.cart.totalPaise) +
      ". Confirm this order within five minutes." +
      (ticket.requiresExtraApproval
        ? " A separate approval is required above ₹2,000."
        : "");
    return cart;
  }
  if (
    a?.type === "add" ||
    (!a && p.intent === "add") ||
    (!a &&
      p.intent === "update" &&
      !cart.items.length &&
      !p.delta &&
      p.quantity)
  ) {
    const displayed = pick?.pending.options ?? state.options;
    const id = a?.type === "add" ? a.itemId : pick?.ref;
    let matches = id
      ? displayed.filter((d) => d.id === id)
      : candidates(
          displayed,
          p,
          displayed.find((d) => d.id === state.selected),
        );
    if (!id && p.cheapestDisplayed) {
      const lowest = Math.min(...displayed.map((d) => d.pricePaise));
      matches = displayed.filter((d) => d.pricePaise === lowest);
    }
    if (id && !matches.length) return stop("not_found");
    const term = termOf(p.target);
    const named =
      !id &&
      !p.index &&
      term &&
      !/^(this|it|that|one|item|this one|that one|last one)$/.test(term);
    if (named) {
      // Check the whole menu for identical names beyond the visible ranking cut-off.
      const venues = new Set(matches.map((x) => x.restaurantId));
      const menus =
        (
          await tools.call("search", {
            ...rules(c),
            q: term,
            includeMenu: true,
          })
        ).menus ?? [];
      const all = menus
        .filter(
          (m) =>
            (!cart.restaurantId ||
              cart.restaurantId === m.restaurant.restaurantId) &&
            (!venues.size || venues.has(m.restaurant.restaurantId)),
        )
        .flatMap((m) => m.items.map((d) => card(m, d)));
      const found = candidates(all, p);
      matches = found.filter(
        (d) =>
          d.eligible &&
          d.isRestaurantOpen &&
          (!c.minutes || Number(d.etaMinutes) <= c.minutes) &&
          (c.spicy === undefined ||
            (!!d.spiceLevel &&
              (c.spicy ? d.spiceLevel >= 4 : d.spiceLevel <= 2))),
      );
      if (!matches.length && found.length)
        return stop(found[0].exclusions[0] ?? "constraints_changed");
      if (
        matches.length === 1 &&
        !displayed.some((d) => d.id === matches[0].id)
      ) {
        askDishes(state, turn, p, matches);
        turn.content =
          "I found one matching dish outside the displayed choices. Add this one?";
        return cart;
      }
    }
    if (matches.length !== 1) {
      if (matches.length) askDishes(state, turn, p, matches);
      else
        clarify(
          turn,
          cart.items.length
            ? "I can’t identify that option. Please choose a current dish or ask for fresh options."
            : "No matching recommendation. Which dish would you like me to find?",
        );
      return cart;
    }
    const option = matches[0];
    if (!option.restaurantId) return stop("not_found");
    const m = await tools.call("menu", {
      restaurantId: option.restaurantId,
      ...rules(c),
    });
    const d = m.items.find((x) => x.itemId === option.id);
    if (!d?.eligible || !m.restaurant.open)
      return stop(d?.reasons[0] ?? "constraints_changed");
    if (!matchesTime(d, c) || d.pricePaise !== option.pricePaise)
      return stop("constraints_changed");
    if (cart.restaurantId && option.restaurantId !== cart.restaurantId) {
      ask(
        state,
        turn,
        { intent: "clear" },
        "This dish is from another restaurant. Clear all " +
          cart.items.reduce((sum, l) => sum + l.quantity, 0) +
          " portions (" +
          rupees(cart.totalPaise) +
          ") before choosing a new dish?",
        [
          { ref: "keep", label: "Keep my cart" },
          { ref: "start", label: "Clear cart and start fresh" },
        ],
      );
      return cart;
    }
    const quantity = p.quantity ?? 1;
    cart = await pricedChange(
      cart,
      cart.totalPaise + d.pricePaise * quantity,
      c.budgetPaise,
      () =>
        tools.call("add", {
          revision: cart.revision,
          itemId: d.itemId,
          quantity,
          ...rules(c),
        }),
    );
    state.lastLine = state.selected = d.itemId;
    if (!state.options.some((o) => o.id === d.itemId))
      state.options = [card(m, d)];
  } else {
    if (!cart.items.length || !cart.restaurantId) return stop("empty_cart");
    const lineId =
      a?.type === "quantity"
        ? a.itemId
        : (pick?.pending.lineId ?? pick?.pending.replacement ?? pick?.ref);
    const m = await tools.call("menu", {
      restaurantId: cart.restaurantId,
      ...rules(c),
    });
    const lines = cart.items.map((l) => ({
      ...l,
      spiceLevel: m.items.find((d) => d.itemId === l.itemId)?.spiceLevel,
    }));
    const matches = lineId
      ? lines.filter((l) => l.itemId === lineId)
      : candidates(
          lines,
          { ...p, spicy: p.intent === "substitute" ? undefined : p.spicy },
          lines.find((l) => l.itemId === state.lastLine),
        );
    if (!matches.length) return stop("not_found");
    if (matches.length > 1) {
      const available = matches.flatMap((l) => {
        const d = m.items.find((d) => d.itemId === l.itemId);
        return d ? [card(m, d)] : [];
      });
      askDishes(state, turn, p, available);
      return cart;
    }
    const item = matches[0];
    const common = { revision: cart.revision, itemId: item.itemId };
    if (p.intent === "remove" && p.removal === "ask" && item.quantity > 1) {
      const closed = cart.warnings.includes("closed");
      const question = closed
        ? "I can’t remove just one portion while the restaurant is closed. Keep this item or remove all " +
          item.quantity +
          " portions of " +
          item.name +
          "?"
        : "Remove one portion or all " +
          item.quantity +
          " portions of " +
          item.name +
          "?";
      ask(
        state,
        turn,
        p,
        question,
        [
          closed
            ? { ref: "keep", label: "Keep my cart" }
            : { ref: "one", label: "Remove one portion" },
          { ref: "line", label: "Remove all " + item.quantity + " portions" },
        ],
        { lineId: item.itemId },
      );
      return cart;
    }
    if (p.intent === "remove" && p.removal === "one" && item.quantity > 1) {
      p = { intent: "update", quantity: item.quantity - 1 };
    }
    if (p.intent === "remove" || (a?.type === "quantity" && a.quantity === 0)) {
      cart = await tools.call("remove", common);
      // Removed items must not remain actionable recommendations.
      if (state.lastLine === item.itemId) delete state.lastLine;
      state.options = [];
      delete state.selected;
    } else if (p.intent === "substitute") {
      const less = p.spicy === false;
      const cheaper = p.sort === "cheap";
      const target = p.targetReplacement;
      if (!target && !less && !cheaper) {
        clarify(turn, "What would you like instead?");
        return cart;
      }
      const choices = m.items
        .filter(
          (d) =>
            d.eligible &&
            d.itemId !== item.itemId &&
            matchesTime(d, c) &&
            (!pick?.pending.replacement || pick.ref === d.itemId) &&
            (less
              ? !!item.spiceLevel &&
                !!d.spiceLevel &&
                d.spiceLevel < item.spiceLevel
              : cheaper
                ? d.pricePaise < item.unitPaise
                : normalize(d.name) === target),
        )
        .sort((x, y) => x.pricePaise - y.pricePaise);
      if (!choices.length) {
        clarify(
          turn,
          "I can’t verify a suitable replacement. Your cart is unchanged. Would you like another dish?",
        );
        return cart;
      }
      if (!less && !cheaper && choices.length > 1) {
        askDishes(
          state,
          turn,
          p,
          choices.map((d) => card(m, d)),
          item.itemId,
        );
        return cart;
      }
      const chosen = choices[0];
      cart = await pricedChange(
        cart,
        cart.totalPaise + (chosen.pricePaise - item.unitPaise) * item.quantity,
        c.budgetPaise,
        () =>
          tools.call("substitute", {
            ...common,
            replacementId: chosen.itemId,
            ...rules(c),
          }),
      );
      state.lastLine = state.selected = chosen.itemId;
      state.options = [card(m, chosen)];
    } else {
      const quantity =
        a?.type === "quantity"
          ? a.quantity
          : p.delta
            ? item.quantity + p.delta
            : p.quantity;
      if (!quantity || quantity < 1 || quantity > 99)
        return stop("quantity_limit");
      const current = m.items.find((d) => d.itemId === item.itemId);
      if (!current?.eligible)
        return stop(current?.reasons[0] ?? "constraints_changed");
      if (c.minutes && current.etaMinutes > c.minutes)
        return stop("constraints_changed");
      cart = await pricedChange(
        cart,
        cart.totalPaise + (quantity - item.quantity) * item.unitPaise,
        c.budgetPaise,
        () => tools.call("update", { ...common, quantity, ...rules(c) }),
      );
      state.lastLine = item.itemId;
    }
  }
  turn.content = cart.items.length
    ? "Updated · " +
      cart.items.map((l) => l.quantity + " × " + l.name).join(", ") +
      " · " +
      rupees(cart.totalPaise) +
      "."
    : "Your cart is empty.";
  return cart;
}
async function answerOrder(
  state: State,
  tools: Tools,
  turn: ChatTurn,
  action: "track" | "cancel",
  requested?: string,
) {
  const ids = await tools.recentOrders();
  if (requested && !ids.includes(requested)) throw new ChatError("not_found");
  const active: Order[] = [];
  for (const orderId of requested ? [requested] : ids) {
    const order = await tools.call("track", { orderId });
    if (state.order?.orderId === orderId) state.order = order;
    if (!["DELIVERED", "CANCELLED"].includes(order.status)) active.push(order);
  }
  if (!active.length) {
    turn.content =
      "You have no active order to " +
      action +
      ". " +
      (state.pending
        ? "A checkout preview hasn’t placed an order. Review it when you’re ready."
        : "You can check your cart or browse dishes.");
    return;
  }
  if (active.length > 1) {
    ask(
      state,
      turn,
      { intent: action },
      "Which active order would you like to " + action + "? Most recent first.",
      active.map((o) => ({
        ref: o.orderId,
        label:
          (action === "cancel" ? "Cancel " : "Track ") +
          o.items[0].name +
          " · #" +
          o.orderId.slice(-6),
        pricePaise: o.totalPaise,
        restaurantName: state.venues?.[o.orderId],
        note: o.status.replaceAll("_", " "),
      })),
    );
    return;
  }
  const order = active[0];
  state.restaurant =
    state.venues?.[order.orderId] ??
    (state.order?.orderId === order.orderId ? state.restaurant : undefined);
  state.order = order;
  if (action === "cancel")
    state.order = await tools.call("cancel", { orderId: order.orderId });
  turn.content =
    "Order status · " +
    state.order.status.replaceAll("_", " ").toLowerCase() +
    ".";
}
