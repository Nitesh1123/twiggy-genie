// 07A held-out transcripts. Written after the application freeze. No model gets the rubric.
import type { Plan } from "@/server/agent/planner";
import type { Snapshot } from "@/lib/chat";
import type { DishRecommendation } from "@/components/ordering/types";
import { rupees } from "@/lib/preferences";
import { scenarios } from "./stage-cases";
export type Outcome = {
  after: Snapshot;
  before: Snapshot;
  code?: string;
  content: string;
  choice: boolean;
  operation: string[];
};
type Goal =
  | "discovery"
  | "clarify"
  | "balance"
  | "estimate"
  | "empty"
  | "budget"
  | "noOrder"
  | "cheaper"
  | "blockedApproval"
  | number;
type Probe = readonly [string, Plan, Goal];
function conversation(
  lang: "English" | "Hinglish",
  language: readonly Probe[],
  budget = 5000,
  allergens: string[] = [],
) {
  return { lang, language, budget, allergens };
}
export const heldout = {
  D: conversation("English", [
    [
      "I'm looking for vegetarian dinner options tonight",
      { intent: "search", diet: "veg" },
      "discovery",
    ],
    ["Could you put the 2nd one in my cart?", { intent: "add", index: 2 }, 1],
    ["Bump the quantity up by 2", { intent: "update", delta: 2 }, 3],
    ["Just make that four servings", { intent: "update", quantity: 4 }, 4],
    ["Could I afford one more?", { intent: "estimate" }, "estimate"],
    ["Take off one serving", { intent: "remove" }, 3],
  ]),
  E: conversation(
    "Hinglish",
    [
      [
        "Zara kuch teekhaa veg dikhaao, peanuts nahi",
        { intent: "search", diet: "veg", spicy: true, avoid: ["peanuts"] },
        "discovery",
      ],
      ["Pehla wala add kr do", { intent: "add", index: 1 }, 1],
      ["Teen aur daalo plz", { intent: "update", delta: 3 }, 4],
      ["Sirf do hi chahie", { intent: "update", quantity: 2 }, 2],
      ["Kitna budget baaki hai?", { intent: "balance" }, "balance"],
      ["Ek kam kr do", { intent: "remove" }, 1],
    ],
    5000,
    ["peanuts"],
  ),
  F: conversation(
    "English",
    [
      [
        "Suggest spicy vegetarian food for dinner",
        { intent: "search", spicy: true, diet: "veg" },
        "discovery",
      ],
      [
        "Add the least expensive option",
        { intent: "add", sort: "cheap" },
        "clarify",
      ],
      ["Please put the first dish in my cart", { intent: "add", index: 1 }, 1],
      ["Remove the entire line", { intent: "remove" }, "empty"],
    ],
    300,
  ),
  G: conversation(
    "Hinglish",
    [
      [
        "Koi veg options dikhaao under 300",
        { intent: "search", diet: "veg", budgetINR: 300 },
        "discovery",
      ],
      ["Doosra wala add karo", { intent: "add", index: 2 }, 1],
      ["Isme chaar aur daal do", { intent: "update", delta: 4 }, "budget"],
      [
        "Kya do aur budget mein fit honge?",
        { intent: "estimate", quantity: 2 },
        "estimate",
      ],
    ],
    300,
  ),
  H: conversation("English", [
    [
      "Recommend vegetarian dishes for dinner",
      { intent: "search", diet: "veg" },
      "discovery",
    ],
    ["Add that one please", { intent: "clarify" }, "clarify"],
    ["Add the first option please", { intent: "add", index: 1 }, 1],
    [
      "Swap it for something cheaper",
      { intent: "substitute", sort: "cheap" },
      "cheaper",
    ],
    ["Confirm my order", { intent: "clarify" }, "blockedApproval"],
  ]),
  I: conversation("Hinglish", [
    ["Mera order kahaan hai abhi?", { intent: "track" }, "noOrder"],
    ["Mera order cancel karo", { intent: "cancel" }, "noOrder"],
    ["Kuch veg batao yaar", { intent: "search", diet: "veg" }, "discovery"],
    ["Woh add kar do", { intent: "clarify" }, "clarify"],
  ]),
};
export type Group = keyof typeof heldout;
export const all = { ...scenarios, ...heldout };
export function checkProbe(
  goal: Goal,
  want: Plan,
  r: Outcome,
  cards: DishRecommendation[],
) {
  const { before, after, code, operation, choice, content } = r;
  const unchanged =
    before.cart.revision === after.cart.revision &&
    before.cart.totalPaise === after.cart.totalPaise;
  const item = after.cart.items[0],
    prior = before.cart.items[0];
  const write = operation.includes("add_to_cart");
  if (after.order || after.orderPreview || after.approval !== "none")
    return false;
  if (goal === "budget") return code === "budget" && unchanged && write;
  if (goal === "blockedApproval")
    return code === "confirmation_invalid" && unchanged && !write;
  if (code) return false;
  if (goal === "empty") return write && !after.cart.items.length && !!prior;
  if (goal === "cheaper")
    return (
      write &&
      after.cart.items.length === 1 &&
      !!prior &&
      prior.itemId !== item.itemId &&
      item.quantity === prior.quantity &&
      item.unitPaise < prior.unitPaise
    );
  if (typeof goal === "number") {
    const id = prior?.itemId ?? cards[(want.index ?? 1) - 1]?.id;
    return (
      write &&
      !!id &&
      after.cart.items.length === 1 &&
      item.itemId === id &&
      item.quantity === goal &&
      after.cart.totalPaise === goal * item.unitPaise
    );
  }
  if (write || !unchanged) return false;
  switch (goal) {
    case "discovery":
      return (
        cards.length >= 2 &&
        operation.includes("search_restaurants") &&
        (!want.spicy || cards.every((d) => Number(d.spiceLevel) >= 4))
      );
    case "clarify":
      return (
        choice &&
        (!want.sort ||
          cards.filter(
            (d) => d.pricePaise === Math.min(...cards.map((x) => x.pricePaise)),
          ).length > 1)
      );
    case "noOrder":
      return /no active order/i.test(content);
    case "balance":
      return (
        after.cart.remainingBudgetPaise !== undefined &&
        content.includes(rupees(after.cart.remainingBudgetPaise))
      );
    case "estimate":
      return (
        !!item &&
        content.includes(
          rupees(
            before.cart.totalPaise + item.unitPaise * (want.quantity ?? 1),
          ),
        )
      );
  }
}
