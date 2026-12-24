import { z } from "zod";
import type { Cart, Order } from "./commerce";
import type {
  CartItem,
  ChatTurn,
  OrderPreviewSummary,
  OrderTrackingData,
  ToolTraceStep,
} from "@/components/ordering/types";

const id = z.string().trim().min(1).max(200);
const action = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("starter"),
    sort: z.enum(["rated", "cheap"]),
  }),
  z.strictObject({
    type: z.literal("memory"),
    target: z.enum(["last", "usual", "again", "yesterday", "similar", "meal"]),
    source: z
      .union([
        z.strictObject({ orderId: z.uuid() }),
        z.strictObject({ itemId: id }),
      ])
      .optional(),
  }),
  z.strictObject({
    type: z.literal("meal_add"),
    itemId: id,
    pricePaise: z.int().positive(),
  }),
  z.strictObject({ type: z.literal("choice"), id: z.uuid() }),
  z.strictObject({ type: z.literal("menu"), restaurantId: id }),
  z.strictObject({ type: z.literal("add"), itemId: id }),
  z.strictObject({
    type: z.literal("quantity"),
    itemId: id,
    quantity: z.int().min(0).max(99),
  }),
  z.strictObject({ type: z.literal("preview") }),
  z.strictObject({ type: z.literal("dismiss") }),
  z.strictObject({ type: z.literal("alternatives"), itemId: id }),
  z.strictObject({ type: z.literal("approve"), nonce: z.uuid() }),
  z.strictObject({ type: z.literal("extra"), nonce: z.uuid() }),
  z.strictObject({ type: z.literal("cancel"), orderId: z.uuid() }),
]);
export const chatInput = z.strictObject({
  requestId: z.uuid(),
  conversationId: z.uuid().optional(),
  message: z.string().trim().min(1).max(600),
  action: action.optional(),
  previewId: z.uuid().optional(),
  revision: z.int().nonnegative().optional(),
});
export type Message = z.infer<typeof chatInput>;
export type Action = z.infer<typeof action>;
export type MemoryAction = Extract<Action, { type: "memory" }>;
export type Snapshot = {
  activeBudgetPaise?: number;
  remainingAllowancePaise?: number;
  itemLimitPaise?: number;
  conversationId: string;
  turns: ChatTurn[];
  cart: Cart;
  cartItems: CartItem[];
  cartRestaurantName?: string;
  orderPreview: OrderPreviewSummary | null;
  approval: "none" | "confirm" | "extra";
  order: Order | null;
  tracking: OrderTrackingData | null;
};
export type Usage = {
  model: string;
  route?: "rules" | "control" | "assisted" | "fallback" | "provider_error";
  proposedIntent?: string;
  resolvedIntent?: string;
  providerFailure?:
    | "timeout"
    | "cancelled"
    | "unavailable"
    | "quota"
    | "request"
    | "transport"
    | "invalid_output";
  calls: number;
  inputTokens?: number;
  outputTokens?: number;
  estimatedUSD?: number;
  tools: string[];
  latencyMs: number;
  clarification: boolean;
};
export type RejectionDetail = {
  code: string;
  message: string;
  scope: "workspace" | "cart" | "checkout" | "order";
  currentTotalPaise?: number;
  attemptedTotalPaise?: number;
  budgetPaise?: number;
  overBudgetPaise?: number;
};
export type ChatEvent =
  | { type: "text_delta"; text: string }
  | { type: "tool_step"; step: ToolTraceStep }
  | {
      type: "snapshot";
      snapshot: Snapshot;
      usage: Usage;
      rejection?: RejectionDetail;
    }
  | { type: "error"; code: string; usage?: Usage; rejection?: RejectionDetail };
export type Emit = (event: ChatEvent) => void;
