import type { RejectionDetail } from "@/lib/chat";
import type { Cart } from "@/lib/commerce";
import { rupees } from "@/lib/preferences";
import { ChatError } from "./mcp";

const copy: Record<string, string> = {
  empty_cart: "Your cart is empty. Add a dish before checkout.",
  not_found:
    "I can’t find that item or order. Refresh to check what’s available.",
  diet: "That dish conflicts with your diet. Try a different dish.",
  allergen:
    "That dish contains an ingredient you avoid. Please choose another dish.",
  unknown_safety: "I can’t verify the ingredients. Please choose another dish.",
  closed:
    "This restaurant is closed. You can keep your cart or remove a whole item. Quantity changes and checkout are unavailable. Ask for options from other open restaurants.",
  constraints_changed:
    "A cart item conflicts with your current filters or delivery limit. Review the cart and choose a suitable replacement before checkout.",
  stale_choice: "Those options have changed. Please ask for fresh choices.",
  ambiguous_choice:
    "I couldn’t identify a single option. Please select one of the listed choices.",
  quantity_limit:
    "Choose a whole quantity from 1 to 99. Use Remove to delete a dish.",
  confirmation_expired:
    "That preview has expired. Review your cart to get a new total before confirming.",
  confirmation_invalid:
    "I can’t use that approval. Check your orders and request a fresh preview if needed.",
  stale_cart:
    "Your cart has changed. Refresh and check the latest quantities before continuing.",
  provider_timeout: "The assistant timed out. Try your message again.",
  ai_unavailable:
    "The assistant is unavailable. Please try your message again later.",
  rate_limit:
    "Genie’s AI request limit has been reached. Wait a moment and try again, or review your cart directly.",
  interrupted:
    "The stream stopped. Check the cart and order before sending another message.",
  unavailable:
    "I couldn’t verify the result. Refresh your cart and order status before trying again.",
  budget:
    "That change exceeds your budget. Try a smaller quantity or a different dish.",
  too_late: "Preparation has started. This order can no longer be cancelled.",
  mixed_restaurants:
    "Your cart contains dishes from another restaurant. Review it before switching.",
  price_changed:
    "The price has changed. Refresh the cart and review the latest total.",
};
export function feedback(code: string): RejectionDetail {
  const scope = code.startsWith("confirmation")
    ? "checkout"
    : code === "too_late"
      ? "order"
      : [
            "provider_timeout",
            "ai_unavailable",
            "rate_limit",
            "unavailable",
            "interrupted",
          ].includes(code)
        ? "workspace"
        : "cart";
  return { code, message: copy[code] ?? copy.unavailable, scope };
}
export class DetailedError extends ChatError {
  constructor(public details: RejectionDetail) {
    super(details.code);
  }
}
// Several kitchens can list the same name. Only claim shared, verified failures.
export function rejectMatches(found: { exclusions: string[] }[]): never {
  const reasons = [
    ["diet", "This dish conflicts with your diet."],
    ["allergen", "It lists an allergen you avoid."],
    ["unknown_safety", "I can’t verify the ingredients."],
    ["closed", "The restaurant is closed."],
    ["budget", "The price exceeds your budget."],
  ].filter(
    ([code]) => found.length && found.every((d) => d.exclusions.includes(code)),
  );
  if (!reasons.length) throw new ChatError("constraints_changed");
  throw new DetailedError({
    code: reasons[0][0],
    scope: "cart",
    message:
      reasons.map(([, line]) => line).join(" ") +
      " Your cart is unchanged. Please choose a different dish.",
  });
}
// Enrich only an actual MCP denial. Never authorise a change from the local projection.
export async function pricedChange(
  cart: Cart,
  attemptedTotalPaise: number,
  requestedLimit: number | undefined,
  apply: () => Promise<Cart>,
) {
  try {
    return await apply();
  } catch (error) {
    if (
      !(error instanceof ChatError) ||
      error.message !== "budget" ||
      cart.warnings.includes("budget") ||
      cart.remainingBudgetPaise === undefined
    )
      throw error;
    const budgetPaise = Math.min(
      cart.totalPaise + cart.remainingBudgetPaise,
      requestedLimit ?? Infinity,
    );
    const overBudgetPaise = attemptedTotalPaise - budgetPaise;
    if (overBudgetPaise <= 0) throw error;
    const kept = cart.items.length
      ? "I’ve kept " +
        cart.items.map((l) => l.quantity + " × " + l.name).join(", ") +
        " in your cart."
      : "Your cart is still empty.";
    throw new DetailedError({
      code: "budget",
      scope: "cart",
      attemptedTotalPaise,
      budgetPaise,
      overBudgetPaise,
      currentTotalPaise: cart.totalPaise,
      message:
        "That would cost " +
        rupees(attemptedTotalPaise) +
        ", which is " +
        rupees(overBudgetPaise) +
        " over your " +
        rupees(budgetPaise) +
        " budget. " +
        kept +
        " Try a smaller quantity or another dish.",
    });
  }
}
