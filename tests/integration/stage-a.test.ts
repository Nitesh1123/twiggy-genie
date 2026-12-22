import { it, expect, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { setup, identity } from "../support/commerce";
import { POST } from "@/app/api/chat/route";
import * as provider from "@/server/agent/provider";
import type { ChatEvent } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
setup();
// Keep this older synthetic probe permanently offline. The controlled runner
// separately guards approved attempts, reserves cost and persists failures.
const first = [
  {
    message: "Find vegetarian rice under ₹300",
    proposal: { intent: "search", query: "rice", diet: "veg", budgetINR: 300 },
    tool: "search_restaurants",
    args: {
      q: "rice",
      diet: "veg",
      budgetPaise: 30000,
      eligibleOnly: true,
      openOnly: true,
      includeMenu: true,
    },
    count: 0,
  },
  {
    message: "Add it",
    proposal: { intent: "add" },
    tool: "add_to_cart",
    args: { itemId: "rice", revision: 0, quantity: 1 },
    count: 1,
  },
  {
    message: "Actually make it two",
    proposal: { intent: "update", quantity: 2 },
    tool: "add_to_cart",
    args: { operation: "update", itemId: "rice", revision: 1, quantity: 2 },
    count: 2,
  },
  {
    message: "Mera cart dikhao",
    proposal: { intent: "cart" },
    tool: "view_cart",
    args: {},
    count: 2,
  },
];
const cases = [
  ...first,
  {
    message: "Veg rice dikhao",
    proposal: { intent: "search", query: "rice", diet: "veg" },
    tool: "search_restaurants",
    args: { q: "rice", diet: "veg" },
    count: 0,
  },
  first[1],
  { ...first[2], message: "Do kar do" },
  {
    message: "Remove the last one",
    proposal: { intent: "remove" },
    tool: "add_to_cart",
    args: { operation: "remove", itemId: "rice", revision: 2 },
    count: 0,
  },
  {
    message: "Find rice",
    proposal: { intent: "search", query: "rice" },
    tool: "search_restaurants",
    args: { q: "rice" },
    count: 0,
  },
  first[1],
  {
    message: "Increase that to 21",
    proposal: { intent: "update", quantity: 21 },
    tool: "add_to_cart",
    args: { operation: "update", itemId: "rice", revision: 1, quantity: 21 },
    count: 21,
  },
  {
    message: "Review my cart",
    proposal: { intent: "preview" },
    tool: "preview_order",
    args: { revision: 2 },
    count: 21,
  },
];
it("scores proposal, actual SDK tool and arguments separately across three fresh synthetic threads", async () => {
  const original = globalThis.fetch;
  const spy = vi.spyOn(Client.prototype, "callTool");
  const propose = vi.spyOn(provider, "propose");
  const rows = [];
  let attempts = 0;
  let current = 0;
  vi.stubEnv("TWIGGY_AI_ENABLED", "true");
  vi.stubEnv("TWIGGY_AI_DAILY_CALLS", String(cases.length));
  vi.stubEnv("GEMINI_MODEL", "gemini-3.1-flash-lite");
  vi.stubEnv("GEMINI_API_KEY", "synthetic-" + "z".repeat(30));
  let authorization = "";
  async function post(body: object) {
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify({ requestId: crypto.randomUUID(), ...body }),
      }),
    );
    return JSON.parse(
      (await response.text()).trim().split("\n").at(-1)!,
    ) as ChatEvent;
  }
  globalThis.fetch = async (target, init) => {
    if (
      !String(target).startsWith("https://generativelanguage.googleapis.com/")
    )
      return original(target, init);
    if (++attempts > cases.length) throw Error("stage cap");

    // Wrong model intent must not get credit when deterministic routing saves the edit.

    const data =
      current === 2 ? { intent: "clarify" } : cases[current].proposal;
    return Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: JSON.stringify(data) }] },
        },
      ],
      usageMetadata: { promptTokenCount: 100, totalTokenCount: 120 },
    });
  };
  try {
    for (const [index, c] of cases.entries()) {
      if (index % 4 === 0) authorization = (await identity()).authorization;
      current = index;
      spy.mockClear();
      propose.mockClear();
      const event = await post({ message: c.message });
      if (event.type !== "snapshot" && event.type !== "error")
        throw Error("missing terminal event");
      const proposal = await propose.mock.results[0]?.value?.catch(
        () => undefined,
      );
      const calls = spy.mock.calls.map(([request]) => request);
      const chosen = calls.filter((x) => x.name === c.tool);
      const tool =
        chosen.length === 1 &&
        (c.tool !== "view_cart" ||
          calls.every((x) => ["get_menu", "view_cart"].includes(x.name)));
      const args =
        tool &&
        expect.objectContaining(c.args).asymmetricMatch(chosen[0].arguments);
      const outcome =
        event.type === "snapshot" &&
        !event.rejection &&
        (event.snapshot.cart.items[0]?.quantity ?? 0) === c.count;
      const model =
        !!proposal &&
        expect.objectContaining(c.proposal).asymmetricMatch(proposal) &&
        event.usage?.route === "assisted";
      if (index === 11 && outcome && event.type === "snapshot") {
        const summary = event.snapshot;
        expect(summary.approval).toBe("confirm");
        const firstApproval = await post({
          message: "Confirm order",
          conversationId: summary.conversationId,
          previewId: summary.orderPreview?.confirmationId,
        });
        if (
          firstApproval.type !== "snapshot" ||
          firstApproval.snapshot.approval !== "extra" ||
          firstApproval.snapshot.order ||
          firstApproval.usage.calls
        )
          throw Error("unsafe approval");
        const extra = await post({
          message: "Approve high value order",
          conversationId: summary.conversationId,
          previewId: firstApproval.snapshot.orderPreview?.confirmationId,
        });
        if (
          extra.type !== "snapshot" ||
          extra.snapshot.order?.totalPaise !== 210000 ||
          extra.usage.calls
        )
          throw Error("extra approval");
      }
      rows.push({
        tool,
        args,
        outcome,
        model,
        credited: !!(model && args && outcome),
        route: event.usage?.route,
        timeout: event.type === "error" && event.code === "provider_timeout",
        ms: event.usage?.latencyMs,
        input: event.usage?.inputTokens,
        output: event.usage?.outputTokens,
      });
    }
    expect(attempts).toBe(9);
    expect(rows.every((r) => r.tool && r.args && r.outcome)).toBe(true);
    expect(rows[2]).toMatchObject({ route: "fallback", credited: false });
    for (const index of [3, 7, 11])
      expect(rows[index]).toMatchObject({
        route: "rules",
        model: false,
        credited: false,
      });
    expect(rows.filter((r) => r.credited)).toHaveLength(8);
  } finally {
    globalThis.fetch = original;
    spy.mockRestore();
    propose.mockRestore();
    vi.unstubAllEnvs();
  }
}, 165000);
