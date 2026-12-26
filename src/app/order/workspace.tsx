"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { starters } from "@/lib/starters";
import { buildFindSimilarPrompt } from "@/components/ordering/memory";
import { usePersonalization } from "./use-personalization";
import { ConversationMenu } from "./conversation-menu";
import { ConversationalShell } from "@/components/ordering/conversational-shell";
import {
  adaptCart,
  adaptOrderTracking,
  adaptWorkspaceFailure,
} from "@/components/ordering/adapters";
import type {
  ActivePreferenceSummary,
  ChatTurn,
  TrackingConnectionState,
  WorkspaceBanner,
} from "@/components/ordering/types";
import { signOut } from "@/features/auth/actions";
import { reevaluateRecommendation } from "@/lib/eligibility";
import { outputs } from "@/lib/commerce";
import type {
  Snapshot,
  Action,
  ChatEvent,
  Message,
  RejectionDetail,
  HistoryCommand,
} from "@/lib/chat";

function problem(code: string): WorkspaceBanner {
  const messages: Record<string, string> = {
    duplicate: "Already submitted. Refresh to check the latest state.",
    interrupted:
      "The stream stopped. Check your latest order and quantities before sending another message.",
    busy: "Your previous request is still processing. Refresh in a moment.",
    not_found:
      "This chat changed in another tab. Check your current chat before continuing.",
    rate_limit: "Genie’s request limit has been reached. Try again later.",
    constraints_changed:
      "This item no longer fits your current filters. Try a fresh search.",
  };
  if (messages[code])
    return {
      kind: "warning",
      code,
      scope: code === "constraints_changed" ? "cart" : "workspace",
      title: "Check your latest order",
      message: messages[code],
      canRetry: true,
    };
  return adaptWorkspaceFailure({
    error: {
      code: ["ai_unavailable", "provider_timeout"].includes(code)
        ? "unavailable"
        : code,
    },
  });
}
export function Workspace({
  scope,
  preferences,
}: {
  scope: string;
  preferences: ActivePreferenceSummary;
}) {
  const router = useRouter();
  const [access, setAccess] = useState<"checking" | "ready" | "failed">(
    "checking",
  );
  const [view, setView] = useState<Snapshot>();
  const [changing, setChanging] = useState(false);
  const active = useRef<string | undefined>(undefined);
  const [draft, setDraft] = useState<ChatTurn[]>([]);
  const [failures, setFailures] = useState<
    { thread: string; after?: string; user: ChatTurn; reply: ChatTurn }[]
  >([]);
  const [banner, setBanner] = useState<WorkspaceBanner | null>(null);
  const { personalization, toggle, saving } = usePersonalization(
    view,
    setBanner,
  );
  const [connection, setConnection] =
    useState<TrackingConnectionState>("reconnecting");
  const controller = useRef<AbortController | null>(null);
  const sync = useRef<AbortController | null>(null);
  const last = useRef<string | null>(null);
  const stopped = useRef(false);
  const resetChat = useCallback(() => {
    active.current = undefined;
    last.current = null;
    setView(undefined);
    setBanner(null);
    setFailures([]);
    setDraft([]);
    setConnection("reconnecting");
  }, []);
  const load = useCallback(async (): Promise<Snapshot | undefined> => {
    // Even during a stream, check the session on return to this tab. Only
    // the active write may supply its resulting snapshot.
    const writing = !!controller.current;
    sync.current?.abort();
    const abort = new AbortController();
    sync.current = abort;
    try {
      const r = await fetch("/api/chat", {
        cache: "no-store",
        headers: { "x-twiggy-workspace": scope },
        signal: abort.signal,
      });
      if (abort.signal.aborted) return undefined;
      if (r.status === 401 || r.status === 412) {
        controller.current?.abort();
        resetChat();
        setAccess("checking");
        // Discard the old profile and router cache together with the chat.
        window.location.reload();
        return undefined;
      }
      const data = await r.json();
      if (abort.signal.aborted) return undefined;
      if (!r.ok) {
        setAccess("failed");
        return undefined;
      }
      setAccess("ready");
      if (writing) return undefined;
      if (active.current && active.current !== data.conversationId) resetChat();
      active.current = data.conversationId;
      setView(data);
      return data as Snapshot;
    } catch {
      if (!abort.signal.aborted) setAccess("failed");
      return undefined;
    }
  }, [resetChat, scope]);
  async function changeChat(command: HistoryCommand) {
    if (!view || controller.current || changing || saving || draft.length)
      return;
    sync.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setChanging(true);
    setBanner(null);
    try {
      const response = await fetch("/api/chat/history", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-twiggy-thread": view.conversationId,
        },
        body: JSON.stringify(command),
        signal: abort.signal,
      });
      const result = await response.json();
      if (abort.signal.aborted) return;
      if (!response.ok) throw Error(result.error?.code ?? "interrupted");
      if (result.id !== view.conversationId) resetChat();
      controller.current = null;
      await load();
    } catch (error) {
      if (abort.signal.aborted) return;
      // The write may have committed even if its response was lost.
      controller.current = null;
      resetChat();
      await load();
      setBanner(
        problem(error instanceof Error ? error.message : "interrupted"),
      );
    } finally {
      if (controller.current === abort) controller.current = null;
      setChanging(false);
    }
  }
  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      if (!mounted) return;
      setAccess("checking");
      void load();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const visibility = () => {
      if (!document.hidden && !document.hasFocus()) refresh();
    };
    queueMicrotask(refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      mounted = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", visibility);
      controller.current?.abort();
      sync.current?.abort();
    };
  }, [load]);
  const orderId = view?.order?.orderId;
  const done = ["CANCELLED", "DELIVERED"].includes(view?.order?.status ?? "");
  useEffect(() => {
    if (!orderId || done) return;
    const events = new EventSource("/api/orders/" + orderId + "/events");
    events.addEventListener("order", (e) => {
      const r = outputs.track.safeParse(JSON.parse(e.data));
      if (!r.success || r.data.orderId !== orderId) return;
      setView((prev) =>
        prev?.order?.orderId === orderId &&
        !["CANCELLED", "DELIVERED"].includes(prev.order.status)
          ? { ...prev, order: r.data }
          : prev,
      );
      setConnection("live");
      if (["CANCELLED", "DELIVERED"].includes(r.data.status)) events.close();
    });
    events.onerror = () => {
      setConnection(events.readyState === 2 ? "error" : "reconnecting");
    };
    return () => events.close();
  }, [orderId, done]);

  async function send(message: string, action?: Action) {
    if (controller.current || changing || !view || draft.length || saving)
      return;
    sync.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBanner(null);
    const input: Message = {
      message,
      action,
      requestId: crypto.randomUUID(),
      conversationId: view.conversationId,
      revision: view.cart.revision,
      previewId: view.orderPreview?.confirmationId,
    };
    const user: ChatTurn = {
      id: input.requestId,
      role: "user",
      content: message,
    };
    const pending: ChatTurn = {
      id: input.requestId + "-response",
      role: "assistant",
      streaming: true,
      content: "",
      toolSteps: [],
    };
    setDraft([user, { ...pending }]);
    last.current = null;
    let rejection: RejectionDetail | undefined;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: abort.signal,
      });
      if (!res.ok) throw Error((await res.json()).error.code);
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "",
        complete = false;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const lines = (buffer + chunk.value).split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          const event = JSON.parse(line) as ChatEvent;
          switch (event.type) {
            case "tool_step":
              pending.toolSteps = [
                ...pending.toolSteps!.filter((s) => s.id !== event.step.id),
                event.step,
              ];
              break;
            case "text_delta":
              pending.content += event.text;
              break;
            case "snapshot":
              setView(event.snapshot);
              if (event.rejection)
                setBanner(adaptWorkspaceFailure({ error: event.rejection }));
              complete = true;
              break;
            case "error":
              rejection = event.rejection;
              throw Error(event.code);
          }
        }
        if (!complete) setDraft([user, { ...pending }]);
      }
      if (!complete) throw Error("interrupted");
    } catch (e) {
      const userStopped = stopped.current;
      stopped.current = false;
      if (userStopped) {
        controller.current = null;
        const synced = await load();
        const persisted = Boolean(
          synced?.turns.some((t) => t.id === input.requestId),
        );
        setBanner({
          kind: "warning",
          code: "stopped",
          scope: "workspace",
          title: persisted ? "Response already finished" : "Response stopped",
          message: persisted
            ? "Your reply finished on the server just before Stop arrived. Latest messages and cart are shown."
            : "Stopped before saving a reply. Your chat and cart are synced with the server.",
          actions: [{ id: "dismiss", label: "Dismiss" }],
        });
        return;
      }
      const code =
        e instanceof Error && /^[a-z_]+$/.test(e.message)
          ? e.message
          : "interrupted";
      if (!action && ["provider_timeout", "ai_unavailable"].includes(code))
        last.current = message;
      const notice = rejection
        ? adaptWorkspaceFailure({ error: rejection })
        : problem(code);
      if (code === "unauthorized") {
        setView(undefined);
        setFailures([]);
      } else
        setFailures((prev) => [
          ...prev.slice(-5),
          {
            thread: view.conversationId,
            after: view.turns.at(-1)?.id,
            user,
            reply: {
              id: pending.id,
              role: "assistant",
              content: notice.message,
            },
          },
        ]);
      setBanner(notice);
      controller.current = null;
      await load();
    } finally {
      stopped.current = false;
      controller.current = null;
      setDraft([]);
    }
  }
  const order = view?.order;
  const cart =
    view &&
    adaptCart(view.cart, {
      restaurantName: view.cartRestaurantName,
      itemMeta: Object.fromEntries(view.cartItems.map((i) => [i.itemId, i])),
    });
  const preview = view?.orderPreview;
  const profileBudgetPaise = Math.round(preferences.budgetRupees * 100);
  const ceiling = Math.min(
    view?.activeBudgetPaise ?? Infinity,
    profileBudgetPaise,
  );
  const turns: ChatTurn[] = (view?.turns ?? []).map((t) => ({
    ...t,
    recommendations: t.recommendations?.map((d) => ({
      ...reevaluateRecommendation(
        d,
        {
          diet: preferences.diet,
          allergens: preferences.allergens,
          budgetPaise: ceiling,
        },
        view?.remainingAllowancePaise,
      ),
      inCartQuantity: cart?.items.find((i) => i.itemId === d.id)?.quantity ?? 0,
    })),
  }));
  // A failed transport may still have committed. Prefer the persisted pair by request ID.
  for (const failed of [...failures].reverse()) {
    if (
      failed.thread !== view?.conversationId ||
      turns.some((t) => t.id === failed.user.id)
    )
      continue;
    const at = failed.after
      ? turns.findIndex((t) => t.id === failed.after) + 1
      : 0;
    if (at || !failed.after) turns.splice(at, 0, failed.user, failed.reply);
  }
  if (order && view?.tracking)
    turns.push({
      id: order.orderId,
      role: "assistant",
      content: "Your latest order",
      orderTracking: adaptOrderTracking(order, {
        restaurantName: view.tracking.restaurantName,
        connectionState: done ? undefined : connection,
      }),
    });
  const busy = !!draft.length;
  const chips = starters(
    preferences,
    ceiling,
    Boolean(personalization?.enabled && personalization.completedOrderCount),
  );
  const showDraft = busy && !turns.some((turn) => turn.id === draft[0].id);
  const change = (itemId: string, quantity: number) =>
    void send(quantity ? "Set quantity to " + quantity : "Remove this item", {
      type: "quantity",
      itemId,
      quantity,
    });
  const refresh = () => {
    setBanner(null);
    void load();
  };
  const retry = () => (last.current ? void send(last.current) : refresh());
  const shell = (
    <ConversationalShell
      key={view?.conversationId ?? "loading"}
      headerActions={
        <ConversationMenu
          active={view?.conversationId}
          disabled={!view || busy || changing || saving}
          change={changeChat}
          onExpired={() => {
            resetChat();
            void load();
          }}
        />
      }
      personalization={personalization}
      onTogglePersonalization={(enabled) => void toggle(enabled)}
      onReviewReorder={(order) =>
        void send("Review this delivery", {
          type: "memory",
          target: "again",
          source: { orderId: order.orderId },
        })
      }
      onReviewFrequentDish={(dish) =>
        void send("Review this dish", {
          type: "memory",
          target: "again",
          source: { itemId: dish.itemId },
        })
      }
      onFindSimilar={(prompt) => {
        // Resolve the component's display prompt locally. Never execute catalog text.
        const order = personalization?.recentOrders.find(
          (o) =>
            buildFindSimilarPrompt({ ...o, dishName: o.items[0]?.dishName }) ===
            prompt,
        );
        const dish = personalization?.frequentDishes.find(
          (d) => buildFindSimilarPrompt(d) === prompt,
        );
        const source = order
          ? { orderId: order.orderId }
          : dish
            ? { itemId: dish.itemId }
            : undefined;
        void send(
          source ? "Suggest something similar" : "Show open meal options",
          { type: "memory", target: source ? "similar" : "meal", source },
        );
      }}
      preferences={preferences}
      budgetScope={{
        profileBudgetPaise,
        conversationLimitPaise: ceiling < profileBudgetPaise ? ceiling : null,
        itemLimitPaise: view?.itemLimitPaise ?? null,
        remainingAllowancePaise: view?.remainingAllowancePaise,
        limitSourceLabel: "Order limit",
      }}
      account
      signOutAction={signOut}
      headerNav={[
        { label: "Order", href: "/order", active: true },
        { label: "Preferences", href: "/profile" },
      ]}
      turns={showDraft ? [...turns, ...draft] : turns}
      cartItems={cart?.items ?? []}
      cartTotalPaise={cart?.totalPaise ?? 0}
      cartRevision={cart?.revision}
      cartRestaurantName={cart?.restaurantName}
      cartWarnings={cart?.warnings}
      cartRestaurantOpen={
        view?.cart.warnings.includes("closed") ? false : undefined
      }
      placedOrder={
        order && !done && view?.tracking && cart?.items.length === 0
          ? {
              orderId: order.orderId,
              restaurantName: view.tracking.restaurantName,
              totalPaise: order.totalPaise,
              itemCount: order.items.reduce((n, item) => n + item.quantity, 0),
            }
          : null
      }
      delivery={{ city: preferences.city, address: preferences.address }}
      banner={banner}
      orderPreview={
        preview
          ? {
              ...preview,
              budgetPaise: ceiling,
              approvalPhase: view?.approval === "extra" ? "extra" : "confirm",
            }
          : null
      }
      busy={busy}
      composerDisabled={
        !view || changing || saving || banner?.kind === "session_expired"
      }
      streaming={busy}
      awaitingReply={!view && !banner}
      suggestions={chips}
      onEditPreferences={() => router.push("/profile")}
      onSendMessage={(text) => {
        const idx = chips.indexOf(text);
        if (idx === 0 || idx === 1)
          void send(idx === 0 ? "Show dishes matching my profile" : text, {
            type: "starter",
            sort: idx === 0 ? "rated" : "cheap",
          });
        else void send(text);
      }}
      onStopStream={() => {
        stopped.current = true;
        controller.current?.abort();
      }}
      onRetryBanner={retry}
      onRetryTurn={retry}
      onAddDish={(itemId, source) => {
        const meal =
          source === "meal"
            ? personalization?.timeOfDay?.dishes.find((d) => d.id === itemId)
            : undefined;
        void send(
          "Add this dish",
          meal
            ? { type: "meal_add", itemId, pricePaise: meal.pricePaise }
            : { type: "add", itemId },
        );
      }}
      onCartQuantityChange={change}
      onDishQuantityChange={change}
      onSelectRestaurant={(restaurantId) =>
        void send("Show this menu", { type: "menu", restaurantId })
      }
      onSelectClarification={(text) => void send(text)}
      onSelectClarificationChoice={(choice) =>
        void send(choice.label, { type: "choice", id: choice.id })
      }
      onRefreshCart={refresh}
      onDismissCartError={() => setBanner(null)}
      onRequestPreview={() => void send("Review my cart", { type: "preview" })}
      onCancelPreview={() => void send("Dismiss preview", { type: "dismiss" })}
      onSubstituteItem={(itemId) =>
        void send("Show replacements", { type: "alternatives", itemId })
      }
      onConfirmOrder={(nonce, checked) => {
        if (view?.approval === "extra" && !checked) return;
        const extra = view?.approval === "extra";
        void send(extra ? "Approve high value order" : "Confirm order", {
          type: extra ? "extra" : "approve",
          nonce,
        });
      }}
      onRefreshOrder={refresh}
      onTrackOrder={refresh}
      onCancelOrder={(id) =>
        void send("Cancel my order", { type: "cancel", orderId: id })
      }
    />
  );
  return (
    <>
      {access === "checking" && (
        <p className="wrap py-6" role="status">
          Checking your account…
        </p>
      )}
      {access === "failed" && (
        <div className="wrap py-6" role="alert">
          Could not verify your account.{" "}
          <button className="min-h-11 underline" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      <div className={access === "ready" ? "contents" : "hidden"}>{shell}</div>
    </>
  );
}
