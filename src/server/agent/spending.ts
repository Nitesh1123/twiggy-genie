import { paise, rupees } from "@/lib/preferences";
import type { Cart } from "@/lib/commerce";
import type { ChatTurn } from "@/components/ordering/types";
import type { State } from "./session";
import type { Plan } from "./planner";
import { ask } from "./references";
import { clarify } from "./discovery";

function cartLimit(cart: Cart) {
  // Remaining allowance is clamped at zero when the saved profile is exceeded.
  return cart.remainingBudgetPaise === undefined ||
    cart.warnings.includes("budget")
    ? undefined
    : cart.totalPaise + cart.remainingBudgetPaise;
}
function activeChatBudget(state: State, profileBudgetPaise?: number) {
  const chat = state.criteria.budgetPaise;
  if (chat === undefined) return undefined;
  // A conversational limit created under an earlier saved profile budget is stale.
  if (
    profileBudgetPaise !== undefined &&
    state.criteria.profileBudgetPaise !== undefined &&
    state.criteria.profileBudgetPaise !== profileBudgetPaise
  )
    return undefined;
  return chat;
}
export function reconcileBudget(state: State, profileBudgetPaise?: number) {
  if (profileBudgetPaise === undefined) return;
  if (state.criteria.budgetPaise !== undefined) {
    const stale =
      state.criteria.profileBudgetPaise !== undefined &&
      state.criteria.profileBudgetPaise !== profileBudgetPaise;
    if (stale) {
      delete state.criteria.budgetPaise;
      delete state.criteria.profileBudgetPaise;
      delete state.criteria.maxPricePaise;
    } else if (state.criteria.budgetPaise >= profileBudgetPaise) {
      delete state.criteria.budgetPaise;
      delete state.criteria.profileBudgetPaise;
    }
  }
  if (
    state.criteria.maxPricePaise !== undefined &&
    state.criteria.maxPricePaise > profileBudgetPaise
  )
    delete state.criteria.maxPricePaise;
}
export function allowance(
  cart: Cart,
  state: State,
  profileBudgetPaise?: number,
) {
  const profileCap = profileBudgetPaise ?? cartLimit(cart);
  const chatBudget = activeChatBudget(state, profileBudgetPaise);
  const limit = Math.min(
    profileCap ?? Infinity,
    cart.constraints.budgetPaise ?? Infinity,
    chatBudget ?? Infinity,
  );
  return {
    activeBudgetPaise: Number.isFinite(limit) ? limit : undefined,
    remainingAllowancePaise: Number.isFinite(limit)
      ? limit - cart.totalPaise
      : undefined,
    itemLimitPaise:
      state.criteria.maxPricePaise !== undefined &&
      (profileBudgetPaise === undefined ||
        state.criteria.maxPricePaise <= profileBudgetPaise)
        ? state.criteria.maxPricePaise
        : undefined,
  };
}

// The persisted cart and saved profile are hard caps. Only a lower conversational
// limit can be relaxed here, and only through a fresh, revision-bound choice.
export function guardIncrease(
  cart: Cart,
  state: State,
  turn: ChatTurn,
  p: Plan,
  profileBudgetPaise?: number,
) {
  if (!p.budgetINR) return false;
  const requested = paise(p.budgetINR);
  if (p.budgetScope === "item") {
    const limit = state.criteria.maxPricePaise;
    if (limit === undefined || requested <= limit) return false;
    clarify(
      turn,
      "I kept your per-dish limit of " +
        rupees(limit) +
        ". Would you like options within that limit?",
    );
    return true;
  }
  const active = allowance(cart, state, profileBudgetPaise).activeBudgetPaise;
  if (active === undefined || requested <= active) return false;
  const cap =
    cart.items.length && cart.constraints.budgetPaise !== undefined
      ? Math.min(
          profileBudgetPaise ?? cartLimit(cart) ?? Infinity,
          cart.constraints.budgetPaise,
        )
      : (profileBudgetPaise ?? cartLimit(cart));
  if (cap === undefined || requested > cap || p.intent !== "constraints") {
    clarify(
      turn,
      "I kept your " +
        rupees(active) +
        " order limit. " +
        (cap === undefined || requested > cap
          ? "Would you like options within your current cart and profile limits?"
          : "Did you mean a price per dish, or do you want to change your total budget?"),
    );
  } else {
    ask(
      state,
      turn,
      p,
      "Raise your order limit from " +
        rupees(active) +
        " to " +
        rupees(requested) +
        "?",
      [
        { ref: "stay", label: "Keep " + rupees(active) },
        { ref: "raise", label: "Raise to " + rupees(requested) },
      ],
    );
    state.clarification!.spending = { mode: "raise" };
  }
  return true;
}
export function scopeQuestion(
  state: State,
  turn: ChatTurn,
  p: Plan,
  prior?: number,
) {
  if (!p.budgetINR) return;
  const amount = rupees(paise(p.budgetINR));
  if (p.budgetScope === "item") {
    turn.content =
      "Showing options up to " +
      amount +
      " each within your order limit. " +
      turn.content;
  } else if (p.budgetScope === "ambiguous") {
    ask(
      state,
      turn,
      p,
      "I’m using " +
        amount +
        " for the whole order for now. Did you mean the total or each dish?",
      [
        { ref: "total", label: amount + " total" },
        { ref: "each", label: amount + " each" },
      ],
    );
    state.clarification!.spending = { mode: "scope", prior };
  } else if (p.intent === "constraints") {
    turn.content = "Order limit set to " + amount + ". " + turn.content;
  }
}
