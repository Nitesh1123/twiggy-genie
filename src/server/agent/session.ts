import "server-only";
import { allowedOrigin } from "@/server/commerce/http";
import { currentAccount } from "@/server/auth/session";
import { resolvePrincipal } from "@/server/auth/principal";
import { rpc } from "@/server/commerce/store";
import { ChatError } from "./mcp";
import type { Cart, Preview, Order } from "@/lib/commerce";
import type { ChatTurn, DishRecommendation } from "@/components/ordering/types";
import type { Message, MemoryAction } from "@/lib/chat";

export type Criteria = Cart["constraints"] & {
  profileBudgetPaise?: number;
  lockedDiet?: Cart["constraints"]["diet"];
  dishCategory?: "meat" | "egg" | "veg" | "jain";
  meal?: import("@/components/ordering/types").MealPeriod;
  strictMeal?: boolean;
  maxPricePaise?: number;
  quickAndCheap?: boolean;
  minutes?: number;
  spicy?: boolean;
  hottest?: boolean;
  sort?: "cheap" | "fast";
  q?: string;
};
import type { Plan } from "./planner";
export type Choice = { id: string; ref: string; spiceLevel?: number | null };
export type State = {
  memoryRef?: {
    source: NonNullable<MemoryAction["source"]>;
    until: number;
    revision: number;
  };
  lastLine?: string;
  cartRevision?: number;
  cartOrder?: string[];
  cartRestaurantId?: string | null;
  optionsUntil?: number;
  clarification?: {
    spending?: { prior?: number; mode: "scope" | "raise" };
    memory?: "itemId" | "orderId" | "similar";
    until?: number;
    lineId?: string;
    choices: Choice[];
    plan: Plan;
    revision: number;
    options?: DishRecommendation[];
    replacement?: string;
  };
  venues?: Record<string, string>;
  turns: ChatTurn[];
  criteria: Criteria;
  options: DishRecommendation[];
  pending?: {
    ticket: Preview;
    nonce: string;
    phase: "confirm" | "extra";
    restaurant: string;
  };
  order?: Order;
  restaurant?: string;
  selected?: string;
};
export const headers = {
  "Cache-Control": "private, no-store, no-transform",
  "X-Accel-Buffering": "no",
};
export async function principal(request: Request) {
  if (!allowedOrigin(request)) throw new ChatError("forbidden");
  const authorization = request.headers.get("authorization");
  const user =
    authorization !== null
      ? await resolvePrincipal({ via: "bearer", authorization })
      : await currentAccount();
  if (!user) throw new ChatError("unauthorized");
  return user.userId;
}
// Only server-generated records are writable. The private schema is never exposed via PostgREST.
export async function session(
  uid: string,
  cmd: "begin" | "read" | "meter" | "finish",
  input?: Message,
  payload: object = {},
) {
  const data = (await rpc("commerce_chat", {
    uid,
    cmd,
    rid: input?.requestId ?? null,
    thread: input?.conversationId ?? null,
    payload,
  })) as { id: string; state: Partial<State>; failure?: string };
  if (data.failure) throw new ChatError(data.failure);
  const state: State = { turns: [], criteria: {}, options: [], ...data.state };
  return { id: data.id, state };
}
export function errorResponse(e: unknown) {
  const code = e instanceof ChatError ? e.message : "unavailable";
  const statuses: Record<string, number> = {
    unauthorized: 401,
    forbidden: 403,
    not_found: 404,
    profile_required: 409,
    busy: 409,
    duplicate: 409,
    rate_limit: 429,
    invalid_input: 400,
  };
  return Response.json(
    { error: { code } },
    { headers, status: statuses[code] ?? 503 },
  );
}
