import "server-only";
import type { Message, Emit, Usage, RejectionDetail } from "@/lib/chat";
import type { Cart } from "@/lib/commerce";
import type { ChatTurn } from "@/components/ordering/types";
import { feedback, DetailedError } from "./feedback";
import { session, type State } from "./session";
import { ChatError, connect } from "./mcp";
import { respond, snapshot, visibleCart } from "./ordering";
import { cartAnswer } from "./questions";
import { agrees, explicit, plan } from "./planner";
import { hints, propose, redact } from "./provider";
import { read } from "@/server/commerce/store";
import { refreshMemoryOptions } from "../personalization/review";

const previewWords = new Set(
  "can you please show me the my a order cart basket review checkout check out preview summary".split(
    " ",
  ),
);

export async function latest(uid: string, signal: AbortSignal) {
  const { id, state } = await session(uid, "read");
  const tools = await connect(uid, signal, () => {});
  try {
    const cart = visibleCart(state, await tools.call("view", {}));
    if (state.order)
      state.order = await tools.call("track", { orderId: state.order.orderId });
    return await snapshot(uid, id, state, tools, cart);
  } finally {
    await tools.close();
  }
}
export async function runTurn(
  uid: string,
  input: Message,
  context: Awaited<ReturnType<typeof session>>,
  emit: Emit,
  signal: AbortSignal,
) {
  const start = Date.now();
  const usage: Usage = {
    model: "rules",
    calls: 0,
    tools: [],
    latencyMs: 0,
    clarification: false,
  };
  const { id, state } = context;
  const initialState: State = structuredClone(state);
  delete initialState.pending;
  const startOrderKey = state.order
    ? `${state.order.orderId}:${state.order.status}`
    : null;
  let startRevision: number | undefined;
  let latestCart: Cart | undefined;
  let finished = false;
  let phase: NonNullable<Usage["applicationFailure"]> = "planning";
  let tools: Awaited<ReturnType<typeof connect>> | undefined;
  try {
    const control = input.action || explicit(input.message);
    // These routes have authoritative local inputs. No inference is needed for a
    // cart read or a plain preview. Keep compound requests on the normal path.
    const local = control
      ? { intent: "clarify" as const }
      : plan(input.message);
    const plainPreview =
      local.intent === "preview" &&
      !local.diet &&
      !local.minutes &&
      !local.budgetINR &&
      !local.avoid?.length &&
      local.spicy === undefined &&
      input.message
        .toLowerCase()
        .replace(/[?.!]+$/, "")
        .split(/\s+/)
        .every((w) => previewWords.has(w));
    const redacted = redact(input.message);
    // Do not send pure-PII messages to unpaid inference or consume quota.
    const hasSafeText =
      redacted.replace(/\[private\]/g, "").replace(/[\s,.;:!?-]+/g, "").length >
      0;
    const enabled =
      process.env.TWIGGY_AI_ENABLED === "true" &&
      !control &&
      hasSafeText &&
      !(state.clarification?.memory && local.directSelection) &&
      ![
        "cart",
        "track",
        "placed",
        "payment",
        "balance",
        "estimate",
        "fastest",
        "eta",
        "constraints",
        "clear",
        "alternatives",
        "remove",
      ].includes(local.intent) &&
      !plainPreview;
    if (enabled) {
      const budget = process.env.TWIGGY_AI_DAILY_CALLS ?? "";
      if (!/^[1-9]\d{0,2}$/.test(budget) || Number(budget) > 100)
        throw new ChatError("rate_limit");
      await session(uid, "meter", input, {
        limit: Number(budget),
      });
    }
    let suggestion: Awaited<ReturnType<typeof propose>> | undefined;
    if (enabled) {
      try {
        suggestion = await propose(
          input.message,
          state.criteria,
          signal,
          usage,
          hints(state),
        );
      } catch (error) {
        // A transient inference failure can still serve a locally understood,
        // read-only discovery. No automatic retry, mutation or approval.
        if (
          signal.aborted ||
          !["timeout", "quota", "unavailable", "transport"].includes(
            usage.providerFailure ?? "",
          ) ||
          !["search", "restaurants"].includes(local.intent) ||
          control ||
          local.includeBalance ||
          state.pending ||
          state.clarification
        )
          throw error;
      }
    }
    const p = suggestion ? plan(input.message, suggestion) : local;
    usage.resolution = suggestion
      ? agrees(suggestion, p)
        ? "unchanged"
        : "overridden"
      : usage.providerFailure
        ? "automatic_fallback"
        : undefined;
    // Preserve the legacy route accepted by existing metering consumers.
    usage.route = control
      ? "control"
      : usage.resolution === "unchanged"
        ? "assisted"
        : usage.resolution
          ? "fallback"
          : "rules";
    usage.proposedIntent = suggestion?.intent;
    usage.resolvedIntent =
      typeof control === "string" ? control : (input.action?.type ?? p.intent);
    phase = "commerce";
    if (signal.aborted) throw new ChatError("interrupted");
    tools = await connect(uid, signal, emit);
    let cart = visibleCart(state, await tools.call("view", {}));
    startRevision = cart.revision;
    latestCart = cart;
    if (signal.aborted) throw new ChatError("interrupted");
    const turn: ChatTurn = {
      role: "assistant",
      id: crypto.randomUUID(),
      content: "",
      toolSteps: tools.steps,
    };
    let rejection: RejectionDetail | undefined;
    try {
      if (input.action?.type !== "memory" && state.memoryRef) {
        await refreshMemoryOptions(uid, state);
        if (!state.memoryRef && input.action?.type === "add")
          throw new ChatError("stale_choice");
      }
      const previousOptions = state.options;
      const previousMemory = state.memoryRef;
      cart = await respond(uid, input, state, tools, cart, turn, p);
      latestCart = cart;
      if (
        state.options !== previousOptions &&
        state.memoryRef === previousMemory
      )
        delete state.memoryRef;
      if (state.options !== previousOptions && state.options.length)
        state.optionsUntil = Date.now() + 5 * 60_000;
    } catch (error) {
      if (
        !(error instanceof ChatError) ||
        ![
          "budget",
          "empty_cart",
          "closed",
          "diet",
          "allergen",
          "constraints_changed",
          "unknown_safety",
          "quantity_limit",
          "too_late",
          "stale_choice",
          "ambiguous_choice",
          "mixed_restaurants",
          "price_changed",
        ].includes(error.message)
      )
        throw error;
      rejection =
        error instanceof DetailedError
          ? error.details
          : feedback(error.message);
      turn.content = rejection.message;
      turn.recoveryActions =
        rejection.code === "budget"
          ? [
              { id: "keep_cart", label: "Keep cart" },
              { id: "edit_budget", label: "Review budget" },
            ]
          : rejection.code === "stale_choice"
            ? [
                {
                  id: "fresh_search",
                  label: "Find fresh options",
                  prompt: "Show dishes that match my saved preferences",
                },
                { id: "refresh_cart", label: "Refresh cart" },
              ]
            : rejection.code === "closed"
              ? [
                  {
                    id: "fresh_search",
                    label: "Find open kitchens",
                    prompt: "Show open restaurants right now",
                  },
                  { id: "refresh_cart", label: "Refresh cart" },
                ]
              : ["diet", "allergen", "unknown_safety"].includes(rejection.code)
                ? [
                    {
                      id: "fresh_search",
                      label: "Find matching dishes",
                      prompt: "Show dishes that match my saved preferences",
                    },
                    { id: "edit_preferences", label: "Review preferences" },
                  ]
                : [{ id: "refresh_cart", label: "Refresh cart" }];
    }
    if (signal.aborted) throw new ChatError("interrupted");
    const live = await read(uid);
    if ("includeBalance" in p && p.includeBalance && p.intent !== "cart") {
      const primary = turn.content;
      cartAnswer(
        cart,
        { intent: "balance" },
        state,
        turn,
        undefined,
        live.profile.budget_paise,
      );
      turn.content = primary + " " + turn.content;
    }
    if (usage.providerFailure)
      turn.content = "AI is unavailable. I used local filters. " + turn.content;
    state.turns.push(
      { role: "user", content: redacted, id: input.requestId },
      turn,
    );
    state.turns = state.turns.slice(-24);
    const view = await snapshot(uid, id, state, tools, cart, live);
    usage.tools = tools.steps.map((s) => s.toolName);
    usage.latencyMs = Date.now() - start;
    usage.clarification = !!(
      turn.clarificationOptions || turn.clarificationChoices
    );
    if (signal.aborted) throw new ChatError("interrupted");
    phase = "persistence";
    await session(uid, "finish", input, state);
    finished = true;
    phase = "stream";
    for (const text of turn.content.match(/\S+\s*/g) ?? [])
      emit({ type: "text_delta", text });
    emit({
      type: "snapshot",
      rejection,
      snapshot: view,
      usage,
    });
  } catch (e) {
    if (!finished) {
      const mutated =
        tools?.steps.some((s) =>
          ["add_to_cart", "place_order", "cancel_order"].includes(s.toolName),
        ) ?? false;
      const cartChanged =
        startRevision !== undefined &&
        latestCart !== undefined &&
        latestCart.revision !== startRevision;
      const orderChanged =
        (state.order
          ? `${state.order.orderId}:${state.order.status}`
          : null) !== startOrderKey;
      const committed =
        mutated || cartChanged || orderChanged
          ? await read(uid).catch(() => null)
          : null;
      const committedRestaurant = committed?.lines.length
        ? (committed.dishes.find((d) => d.id === committed.lines[0].item_id)
            ?.restaurant_id ?? null)
        : null;
      const persisted: State = {
        ...initialState,
        ...(committed
          ? {
              cartRevision: committed.revision,
              cartOrder: committed.lines.map((l) => l.item_id),
              cartRestaurantId: committedRestaurant,
            }
          : cartChanged && latestCart
            ? {
                cartRevision: latestCart.revision,
                cartOrder: latestCart.items.map((l) => l.itemId),
                cartRestaurantId: latestCart.restaurantId,
              }
            : {}),
        ...(orderChanged
          ? {
              order: state.order,
              restaurant: state.restaurant,
              venues: state.venues,
            }
          : {}),
      };
      delete persisted.pending;
      await session(uid, "finish", input, persisted).catch(() => {});
    }
    usage.tools = tools?.steps.map((s) => s.toolName) ?? [];
    usage.latencyMs = Date.now() - start;
    const code = signal.aborted
      ? "interrupted"
      : e instanceof ChatError
        ? e.message
        : "unavailable";
    if (!usage.route && usage.providerFailure) usage.route = "provider_error";
    else if (!signal.aborted) usage.applicationFailure = phase;
    emit({ type: "error", usage, code, rejection: feedback(code) });
  } finally {
    await tools?.close();
  }
}
