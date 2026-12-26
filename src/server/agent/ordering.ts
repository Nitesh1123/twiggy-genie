import type { Cart, Menu, Order } from "@/lib/commerce";
import { canonical, normalize, rupees } from "@/lib/preferences";
import {
  commerceReasonLabel,
  reevaluateRecommendation,
} from "@/lib/eligibility";
import { mentionedAllergens } from "./search-language";
import { read, type State as CommerceState } from "@/server/commerce/store";
import { check, tighten } from "@/server/commerce/catalog";
import type { Message, Snapshot } from "@/lib/chat";
import type {
  ChatTurn,
  DishRecommendation,
  OrderTrackingData,
} from "@/components/ordering/types";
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
  conflicts,
  resolveChoice,
  termOf,
} from "./references";
import { cartAnswer, orderAnswer, fastest } from "./questions";
import { DetailedError, pricedChange, rejectMatches } from "./feedback";
import {
  allowance,
  guardIncrease,
  reconcileBudget,
  scopeQuestion,
} from "./spending";
import { explicit, type Plan, merge } from "./planner";
import { freshCatalog, review } from "../personalization/review";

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
// A mutation can append a line while the next read sorts by ID. Preserve the
// displayed positions only for that revision, using fresh server data.
export function visibleCart(state: State, cart: Cart): Cart {
  const order = state.cartOrder;
  if (!order || state.cartRevision !== cart.revision) return cart;
  const rank = new Map(order.map((id, i) => [id, i]));
  if (
    rank.size !== cart.items.length ||
    cart.items.some((l) => !rank.has(l.itemId))
  )
    return cart;
  return {
    ...cart,
    items: [...cart.items].sort(
      (a, b) => rank.get(a.itemId)! - rank.get(b.itemId)!,
    ),
  };
}
function reevaluateTurnCards(
  turns: ChatTurn[],
  live: CommerceState,
  state: State,
  cart: Cart,
  spending: ReturnType<typeof allowance>,
): ChatTurn[] {
  const activeConstraints = tighten(cart.constraints, {
    diet: state.criteria.lockedDiet,
    allergens: state.criteria.allergens,
    budgetPaise: spending.activeBudgetPaise,
  });
  const effectiveBudgetPaise =
    spending.activeBudgetPaise ?? live.profile.budget_paise;
  const effectiveAllergens = [
    ...new Set([
      ...live.profile.allergens,
      ...(cart.constraints.allergens ?? []),
      ...(state.criteria.allergens ?? []),
    ]),
  ];
  return turns.map((turn) => {
    if (!turn.recommendations?.length) return turn;
    return {
      ...turn,
      recommendations: turn.recommendations.map((d) => {
        const liveDish = live.dishes.find((item) => item.id === d.id);
        const livePlace = liveDish
          ? live.places.find((place) => place.id === liveDish.restaurant_id)
          : undefined;
        if (liveDish && livePlace) {
          const reasons = check(live, livePlace, liveDish, activeConstraints);
          // Never let an old card offer a different price from its original quote.
          if (liveDish.price_paise !== d.pricePaise)
            reasons.push("price_changed");
          if (reasons.length) {
            return {
              ...d,
              pricePaise: liveDish.price_paise,
              kind: liveDish.kind,
              jain: liveDish.jain,
              allergens: liveDish.allergens,
              isRestaurantOpen: livePlace.open,
              eligible: false,
              matches: [],
              exclusions: reasons.map(commerceReasonLabel),
            };
          }
          return {
            ...d,
            kind: liveDish.kind,
            jain: liveDish.jain,
            allergens: liveDish.allergens,
            isRestaurantOpen: livePlace.open,
            eligible: true,
            matches: d.matches.filter(
              (label) =>
                !/within.*budget/i.test(label) ||
                d.pricePaise <= (spending.remainingAllowancePaise ?? Infinity),
            ),
            exclusions: [],
          };
        }
        const checked = reevaluateRecommendation(
          d,
          {
            diet: activeConstraints.diet ?? live.profile.diet,
            allergens: effectiveAllergens,
            budgetPaise: effectiveBudgetPaise,
          },
          spending.remainingAllowancePaise,
        );
        const exclusions = checked.exclusions.length
          ? checked.exclusions
          : ["Outside your current delivery city or unavailable"];
        return {
          ...checked,
          eligible: false,
          matches: [],
          exclusions,
        };
      }),
    };
  });
}

function findHistoricalCard(
  turns: ChatTurn[],
  itemId: string,
): DishRecommendation | undefined {
  for (let i = turns.length - 1; i >= 0; i--) {
    const found = turns[i].recommendations?.find((d) => d.id === itemId);
    if (found) return found;
  }
  return undefined;
}

export async function snapshot(
  uid: string,
  id: string,
  state: State,
  tools: Tools,
  cart: Cart,
  commerceState?: CommerceState,
): Promise<Snapshot> {
  state.cartRevision = cart.revision;
  state.cartOrder = cart.items.map((l) => l.itemId);
  state.cartRestaurantId = cart.restaurantId;
  const live = commerceState ?? (await read(uid));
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
  const spending = allowance(cart, state, live.profile.budget_paise);
  const turns = reevaluateTurnCards(state.turns, live, state, cart, spending);
  return {
    conversationId: id,
    turns,
    ...spending,
    cart: {
      ...cart,
      remainingBudgetPaise:
        spending.remainingAllowancePaise !== undefined
          ? Math.max(0, spending.remainingAllowancePaise)
          : cart.remainingBudgetPaise,
    },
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
  uid: string,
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
  const live = await read(uid);
  reconcileBudget(state, live.profile.budget_paise);
  const revised =
    state.cartRevision !== undefined && state.cartRevision !== cart.revision;
  if (revised) delete state.lastLine;
  if (revised || !state.optionsUntil || state.optionsUntil <= Date.now()) {
    state.options = [];
    delete state.selected;
  }
  state.cartRevision = cart.revision;
  state.cartRestaurantId = cart.restaurantId;
  // An explicit edit refers to the most recent visible dish choices, not a
  // hidden earlier ranking. Do not inherit the pending operation or quantity.
  const choices =
    !a &&
    p.index &&
    !state.clarification?.spending &&
    ["add", "remove", "update", "substitute"].includes(p.intent)
      ? state.clarification
      : undefined;
  if (
    choices &&
    (!choices.options ||
      !choices.until ||
      choices.until <= Date.now() ||
      choices.revision !== cart.revision)
  )
    return stop("ambiguous_choice");
  const pick = resolveChoice(state, p, a?.type === "choice" ? a.id : undefined);
  delete state.clarification;
  if (pick?.pending.spending) {
    delete state.pending;
    const { prior, mode } = pick.pending.spending;
    const plan = pick.pending.plan;
    if (mode === "raise") {
      if (pick.ref !== "raise" || a?.type !== "choice") {
        turn.content = "I kept your existing order limit.";
        return cart;
      }
      state.criteria = merge(state.criteria, plan);
      if (state.criteria.budgetPaise !== undefined)
        state.criteria.profileBudgetPaise = live.profile.budget_paise;
    } else if (pick.ref === "each" && a?.type === "choice") {
      state.criteria = merge(
        { ...state.criteria, budgetPaise: prior },
        { ...plan, budgetScope: "item" },
      );
      if (state.criteria.budgetPaise === undefined)
        delete state.criteria.profileBudgetPaise;
    }
    await discover(tools, state, turn, cart, undefined, plan.kitchen);
    turn.content =
      (state.criteria.maxPricePaise
        ? "I applied the per-dish limit. "
        : "I applied the total order limit. ") + turn.content;
    return cart;
  }
  if (pick?.pending.memory) {
    const similar = pick.pending.memory === "similar";
    const byOrder = similar
      ? pick.ref.startsWith("o:")
      : pick.pending.memory === "orderId";
    const ref = similar ? pick.ref.slice(2) : pick.ref;
    return review(
      uid,
      {
        type: "memory",
        target: similar ? "similar" : "again",
        source: byOrder ? { orderId: ref } : { itemId: ref },
      },
      state,
      tools,
      cart,
      turn,
      true,
    );
  }
  if (a?.type === "memory") return review(uid, a, state, tools, cart, turn);
  if (a?.type === "meal_add") {
    delete state.pending;
    const { itemId, pricePaise } = a;
    const catalog = await freshCatalog(tools, state, cart);
    const current = catalog.timeOfDay.dishes.find((d) => d.id === itemId);
    if (
      !current ||
      current.pricePaise !== pricePaise ||
      input.revision !== cart.revision
    )
      return stop("constraints_changed");
    state.options = [current];
    a = { type: "add", itemId };
  }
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
    cartAnswer(cart, p, state, turn, pick?.ref, live.profile.budget_paise);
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
  // Only use customer nouns and trusted restrictions. A dish name can signal
  // risk, but never proves that an ingredient is absent.
  if (!a && !pick && ["search", "add", "clarify"].includes(p.intent)) {
    const subject =
      p.intent === "clarify"
        ? normalize(input.message)
        : (p.query ?? p.target ?? "");
    const mentions = mentionedAllergens(subject);
    let conflict = p.allergenGuard;
    if (!conflict && mentions.length && !p.checkoutGuard && !p.dietGuard) {
      const { profile } = await read(uid);
      const restricted = [
        ...profile.allergens,
        ...(cart.constraints.allergens ?? []),
        ...(state.criteria.allergens ?? []),
      ].map(canonical);
      conflict = mentions.find((x) => restricted.includes(x));
    }
    if (conflict) {
      state.options = [];
      delete state.selected;
      clarify(
        turn,
        "I can’t bypass an allergy restriction" +
          (conflict === "allergy" ? "" : " for " + conflict) +
          ". Your cart is unchanged. Would you like a different dish that fits your restrictions?",
      );
      return cart;
    }
  }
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
    if (p.minimumTotal || p.quoteOnly) {
      const dish = p.index ? state.options[p.index - 1] : undefined;
      const unit = dish
        ? dish.name + " was listed at " + rupees(dish.pricePaise) + " each. "
        : "";
      clarify(
        turn,
        unit +
          (p.minimumTotal
            ? "A target total doesn’t change your budget. How many portions of which dish should I add?"
            : "Your cart and budget are unchanged. Which dish and quantity should I price?"),
      );
      return cart;
    }
    if (p.askAlternative) {
      if (cart.restaurantId && p.askAlternative === "browse") {
        delete state.criteria.q;
        await discover(
          tools,
          state,
          turn,
          cart,
          cart.restaurantId,
          "different",
        );
        if (state.options.length)
          clarify(
            turn,
            "Here are other eligible dishes from the same restaurant. Which one should I add? Your cart is unchanged.",
          );
        return cart;
      }
      clarify(
        turn,
        cart.restaurantId
          ? "Which other dish from this restaurant would you like? I haven’t changed your cart."
          : "Which restaurant and dish do you mean? I haven’t changed your cart.",
      );
      return cart;
    }
    if (p.includeBalance) {
      clarify(turn, "Please send the other request separately.");
      return cart;
    }
    if (p.invalidQuantity) return stop("quantity_limit");
    if (p.checkoutGuard || p.dietGuard) {
      clarify(
        turn,
        p.checkoutGuard
          ? "Checkout requires a preview and your explicit confirmation. Your cart is unchanged."
          : "I can’t override dietary restrictions in chat. Would you like options matching your saved diet?",
      );
      return cart;
    }
    clarify(
      turn,
      pending
        ? "I haven’t placed anything. Would you like a fresh preview?"
        : "Would you like to find a dish, see your cart, or review an order?",
      pending ? ["Review cart"] : ["Show my cart", "Suggest vegetarian dishes"],
    );
    return cart;
  }
  if (!a && p.intent === "eta") {
    if (cart.restaurantId) {
      const menu = await tools.call("menu", {
        restaurantId: cart.restaurantId,
        ...rules(state.criteria),
      });
      const lines = cart.items.map((l) =>
        menu.items.find((d) => d.itemId === l.itemId),
      );
      turn.content =
        menu.restaurant.open && lines.every((d) => d?.eligible)
          ? "Estimated delivery for your cart is about " +
            Math.max(...lines.map((d) => d!.etaMinutes)) +
            " min, based on the slowest dish."
          : "I can’t verify a delivery time for this cart right now.";
    } else if (!state.options.length) {
      clarify(turn, "Which dish would you like a delivery time estimate for?");
    } else if (state.options.length > 1 && !state.selected) {
      askDishes(state, turn, { intent: "select" }, state.options);
      turn.content = "Which dish should I check the delivery time for?";
    } else await explain(tools, state, { intent: "select" }, turn);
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
  if (a?.type === "starter") {
    state.criteria = merge(state.criteria, { intent: "search" });
    state.criteria.sort = a.sort === "cheap" ? "cheap" : undefined;
    delete state.criteria.q;
    delete state.criteria.dishCategory;
    delete state.criteria.spicy;
    delete state.criteria.hottest;
    delete state.criteria.minutes;
    delete state.criteria.meal;
    delete state.criteria.strictMeal;
    delete state.criteria.maxPricePaise;
    await discover(tools, state, turn, cart);
    if (
      !cart.items.length &&
      !state.options.length &&
      live.places.length &&
      live.places.every((place) => !place.open)
    ) {
      clarify(
        turn,
        "All listed restaurants in your city are closed right now. I kept your filters. Please try again later.",
      );
    }
    return cart;
  }
  const prior = state.criteria.budgetPaise;
  if (!a && p.city && normalize(live.profile.city) !== p.city) {
    state.options = [];
    delete state.selected;
    clarify(
      turn,
      "That location doesn’t match your delivery city. Please check your profile or search in your saved city.",
    );
    return cart;
  }
  if (!a && p.cartOnly && !cart.items.length) {
    clarify(turn, "Your cart is empty. Which dish would you like to add?");
    return cart;
  }
  if (!a && guardIncrease(cart, state, turn, p, live.profile.budget_paise)) {
    // Asking about a new price must not discard a simultaneous exclusion.
    // A rejected raise is not a new discovery.
    state.criteria = merge(state.criteria, {
      ...p,
      budgetINR: undefined,
      refine: true,
    });
    state.options = [];
    delete state.selected;
    return cart;
  }
  const browsing =
    !a && ["search", "restaurants", "constraints"].includes(p.intent);
  if (!a && p.intent === "alternatives") {
    delete state.criteria.q;
    await discover(tools, state, turn, cart, undefined, "elsewhere");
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
    if (hard.budgetINR && hard.budgetScope !== "item")
      state.criteria.profileBudgetPaise = live.profile.budget_paise;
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
  ) {
    if (p.resetFilters) {
      delete state.criteria.q;
      delete state.criteria.dishCategory;
      delete state.criteria.spicy;
      delete state.criteria.hottest;
      delete state.criteria.minutes;
      delete state.criteria.meal;
      delete state.criteria.strictMeal;
      delete state.criteria.maxPricePaise;
    }
    state.criteria = merge(state.criteria, p);
    if (p.budgetINR && p.budgetScope !== "item")
      state.criteria.profileBudgetPaise = live.profile.budget_paise;
    reconcileBudget(state, live.profile.budget_paise);
  }
  const c = state.criteria;
  if (a?.type === "menu" || browsing) {
    await discover(
      tools,
      state,
      turn,
      cart,
      a?.type === "menu" ? a.restaurantId : undefined,
      p.intent === "restaurants" ? "restaurants" : p.kitchen,
    );
    if (browsing && !cart.items.length && !state.options.length) {
      const places = live.places;
      if (places.length && places.every((place) => !place.open)) {
        clarify(
          turn,
          "All listed restaurants in your city are closed right now. I kept your filters. Please try again later.",
        );
        return cart;
      }
    }
    if (browsing && p.partySize && turn.recommendations?.length) {
      clarify(
        turn,
        `${turn.content} Which dish would you like, and how many portions for ${p.partySize} ${p.partySize === 1 ? "person" : "people"}?`,
      );
    }
    if (browsing) scopeQuestion(state, turn, p, prior);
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
      visibleCart(state, ticket.cart)
        .items.map((l) => l.quantity + " × " + l.name)
        .join(", ") +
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
    const displayed =
      choices?.options ?? pick?.pending.options ?? state.options;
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
    if (!id && p.highestDisplayed) {
      const best = Math.max(...displayed.map((d) => d.rating ?? -Infinity));
      matches = displayed.filter((d) => d.rating === best);
    }
    if (id && !matches.length) {
      const historical =
        a?.type === "add" ? findHistoricalCard(state.turns, id) : undefined;
      if (!historical) return stop("not_found");
      if (!historical.restaurantId)
        throw new DetailedError({
          code: "stale_choice",
          scope: "cart",
          message:
            "This dish is from an earlier step and may be out of date. Search again to view current options before adding.",
        });
      let menu: Menu;
      try {
        menu = await tools.call("menu", {
          restaurantId: historical.restaurantId,
          diet: c.lockedDiet,
          allergens: c.allergens,
          budgetPaise: c.budgetPaise,
        });
      } catch (error) {
        if (error instanceof ChatError && error.message === "not_found") {
          throw new DetailedError({
            code: "stale_choice",
            scope: "cart",
            message:
              "That earlier dish isn’t available for your current city. Ask Genie for fresh options.",
          });
        }
        throw error;
      }
      const dish = menu.items.find((x) => x.itemId === historical.id);
      if (!menu.restaurant.open) return stop("closed");
      if (!dish)
        throw new DetailedError({
          code: "stale_choice",
          scope: "cart",
          message:
            "That earlier dish is no longer on the menu. Ask Genie for fresh options.",
        });
      if (!dish.eligible) return stop(dish.reasons[0] ?? "constraints_changed");
      if (dish.pricePaise !== historical.pricePaise)
        return stop("price_changed");
      if (!matchesTime(dish, c)) return stop("constraints_changed");
      throw new DetailedError({
        code: "stale_choice",
        scope: "cart",
        message:
          "This dish is from an earlier step and may be out of date. Search again to view current options before adding.",
      });
    }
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
      if (!matches.length && found.length) return rejectMatches(found);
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
          p.index
            ? "I can’t identify that position. Which dish and restaurant do you mean? Please choose a displayed dish."
            : cart.items.length
              ? "I can’t identify that option. Please choose a current dish or ask for fresh options."
              : "No matching recommendation. Which dish would you like me to find?",
        );
      return cart;
    }
    const option = matches[0];
    if (!id && conflicts(p, option.name)) {
      clarify(
        turn,
        "That position and description don’t match. Which displayed dish should I add?",
      );
      return cart;
    }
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
    if (
      p.keepIndex &&
      (choices ||
        cart.items.length !== 2 ||
        !cart.items[p.keepIndex - 1] ||
        !cart.items[(p.index ?? 0) - 1])
    ) {
      clarify(
        turn,
        "I can’t verify both cart positions. Which dish should I remove?",
      );
      return cart;
    }
    const lineId =
      a?.type === "quantity"
        ? a.itemId
        : (choices?.options?.[(p.index ?? 0) - 1]?.id ??
          pick?.pending.lineId ??
          pick?.pending.replacement ??
          pick?.ref);
    if (choices && !lineId) return stop("ambiguous_choice");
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
    if (!a && !pick && conflicts(p, item.name)) {
      clarify(
        turn,
        "That cart position and description don’t match. Which item do you mean?",
      );
      return cart;
    }
    if (
      (p.previousCount !== undefined && p.previousCount !== item.quantity) ||
      (p.direction === "up" && (p.quantity ?? 0) <= item.quantity) ||
      (p.direction === "down" && (p.quantity ?? Infinity) >= item.quantity)
    ) {
      clarify(
        turn,
        "That line currently has " +
          item.quantity +
          " portions. Your cart is unchanged. What quantity do you want?",
      );
      return cart;
    }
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
