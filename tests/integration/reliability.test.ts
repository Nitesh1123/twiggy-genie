import { vi, it, expect, afterEach } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { setup, identity } from "../support/commerce";
import { POST } from "@/app/api/chat/route";
import type { ChatEvent, Snapshot } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
const db = setup();
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
async function customer(budget = 700) {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  const { authorization } = await identity(budget);
  let view: Snapshot | undefined;
  return async (message: string) => {
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { authorization, "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          requestId: crypto.randomUUID(),
          conversationId: view?.conversationId,
          revision: view?.cart.revision,
        }),
      }),
    );
    const end: ChatEvent = JSON.parse(
      (await response.text()).trim().split("\n").at(-1)!,
    );
    if (end.type === "error") throw Error(end.code);
    if (end.type !== "snapshot") throw Error("expected snapshot");
    view = end.snapshot;
    return {
      cart: view.cart,
      usage: end.usage,
      choice: end.usage.clarification,
      code: end.rejection?.code,
      items: view.cartItems,
      approval: view.approval,
      answer: view.turns.at(-1),
    };
  };
}
it("exposes degraded discovery without repeating inference or executing an edit", async () => {
  const send = await customer();
  vi.stubEnv("TWIGGY_AI_ENABLED", "true");
  vi.stubEnv("TWIGGY_AI_DAILY_CALLS", "30");
  vi.stubEnv("GEMINI_API_KEY", "x".repeat(40));
  const original = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://generativelanguage.googleapis.com/"))
      return original(url, init);
    attempts++;
    if (attempts === 1) throw new DOMException("synthetic", "TimeoutError");
    return new Response(null, { status: 503 });
  };
  try {
    const result = await send(
      "I'm looking for vegetarian dinner options tonight",
    );
    expect(result.answer?.content).toContain("local filters");
    expect(result.answer?.recommendations?.length).toBeGreaterThan(0);
    expect(result.usage).toMatchObject({
      route: "fallback",
      providerFailure: "timeout",
      calls: 1,
      tools: ["view_cart", "search_restaurants"],
    });
    await expect(send("Add the first item")).rejects.toThrow("ai_unavailable");
    const named = await send("Find vegetarian rice");
    expect(named.usage).toMatchObject({
      resolution: "automatic_fallback",
      providerFailure: "unavailable",
      calls: 1,
    });
    expect(named.answer?.recommendations?.map((d) => d.id)).toEqual(["rice"]);
    const venues = await send("Find open restaurants in Pune");
    expect(venues.usage).toMatchObject({
      providerFailure: "unavailable",
      resolvedIntent: "restaurants",
    });
    expect(venues.answer?.restaurants?.map((r) => r.restaurantId)).toEqual([
      "r",
    ]);
    expect((await send("Where is my order?")).usage.calls).toBe(0);
    expect((await send("Show me my cart")).cart.items).toHaveLength(0);
    expect(attempts).toBe(4);
  } finally {
    globalThis.fetch = original;
  }
});
it("distinguishes absolute, relative, partial and full edits against the same revisioned line", async () => {
  const send = await customer();
  await send("show rice");
  const spy = vi.spyOn(Client.prototype, "callTool");
  const step = async (msg: string, quantity: number, changed = true) => {
    spy.mockClear();
    const r = await send(msg);
    expect(r.cart.items[0]?.quantity ?? 0, msg).toBe(quantity);
    expect(r.cart.totalPaise).toBe(quantity * 10000);
    const calls = spy.mock.calls.map(([x]) => x.name);
    expect(calls.filter((x) => x === "add_to_cart")).toHaveLength(
      changed ? 1 : 0,
    );
    expect(calls).toEqual(r.usage.tools);
    expect(calls.filter((x) => x === "get_menu")).toHaveLength(1);
    return r;
  };
  await step("pehla wala add kar do", 1);
  await step("Add two more", 3);
  await step("Do aur daal do", 5);
  await step("Reduce that by two", 3);
  await step("Bas do hi chahiye", 2);
  expect((await step("make it two or three", 2, false)).choice).toBe(true);
  await step("Can I afford two more?", 2, false);
  expect((await step("Increase it by six", 2)).code).toBe("budget");
  expect((await step("decrease it by three", 2, false)).code).toBe(
    "quantity_limit",
  );
  await step("Ek kam kar do", 1);
  await step("make that three", 3);
  await step("remove the whole line", 0);
});
it("does not carry display data between customers or use it to validate a later preview", async () => {
  const first = await customer(),
    second = await customer();
  await first("show rice");
  const added = await first("add the first one");
  expect(added.usage.tools).toEqual(["view_cart", "get_menu", "add_to_cart"]);
  expect(added.items[0]).toMatchObject({ kind: "veg", name: "Sample Rice" });
  expect((await second("What's in my cart?")).items).toHaveLength(0);
  const before = await first("checkout");
  expect(before.approval).toBe("confirm");
  expect(before.usage.tools).toEqual([
    "view_cart",
    "get_menu",
    "preview_order",
  ]);
  await db.exec("update menu_items set allergens='{peanuts}' where id='rice'");
  try {
    const denied = await first("checkout");
    expect(denied.approval).toBe("none");
    expect(denied.usage.tools).not.toContain("preview_order");
    expect(denied.items[0].allergensNote).toMatch(/peanut/);
  } finally {
    await db.exec("update menu_items set allergens='{}' where id='rice'");
  }
});
it("keeps invalid outputs closed, permits only transient read fallback, and separates application faults", async () => {
  const { authorization } = await identity(500);
  vi.stubEnv("TWIGGY_AI_ENABLED", "true");
  vi.stubEnv("TWIGGY_AI_DAILY_CALLS", "30");
  vi.stubEnv("GEMINI_KEY_SLOT", "1");
  vi.stubEnv("GEMINI_API_KEY", "synthetic-" + "x".repeat(35));
  const original = globalThis.fetch;
  const marker = "undisclosed@example.invalid";
  const responses = [
    Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { text: JSON.stringify({ intent: "search", [marker]: true }) },
            ],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 100, totalTokenCount: 120 },
    }),
    new Response(null, { status: 503 }),
    new Response(null, { status: 503 }),
    Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { text: JSON.stringify({ intent: "search", diet: "veg" }) },
            ],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 100, totalTokenCount: 120 },
    }),
  ];
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://generativelanguage.googleapis.com/"))
      return responses[calls++];
    if (!String(url).startsWith("http://localhost:54321/rest/v1/"))
      throw Error("Unexpected egress");
    return original(url, init);
  };
  async function send(message: string) {
    const r = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify({ message, requestId: crypto.randomUUID() }),
      }),
    );
    const body = await r.text();
    expect(body).not.toContain(marker);
    expect(body).not.toContain(authorization);
    return JSON.parse(body.trim().split("\n").at(-1)!);
  }
  try {
    const search = "Show vegetarian food";
    const invalid = await send(search);
    expect(invalid).toMatchObject({
      type: "error",
      code: "ai_unavailable",
      usage: {
        route: "provider_error",
        calls: 1,
        tools: [],
        providerFailure: "invalid_output",
        outputDiagnostic: {
          stage: "schema",
          issues: [{ path: "$", code: "unrecognized_keys" }],
        },
      },
    });
    const a = await send(search),
      b = await send(search);
    for (const result of [a, b]) {
      expect(result).toMatchObject({
        type: "snapshot",
        usage: {
          route: "fallback",
          calls: 1,
          providerFailure: "unavailable",
          tools: ["view_cart", "search_restaurants"],
        },
      });
      expect(result.snapshot.cart.items).toHaveLength(0);
    }
    const ids = (result: Snapshot) =>
      result.turns.at(-1)?.recommendations?.map((d) => d.id);
    expect(ids(a.snapshot)?.length).toBeGreaterThan(0);
    expect(ids(a.snapshot)).toEqual(ids(b.snapshot));
    vi.spyOn(Client.prototype, "callTool").mockRejectedValueOnce(Error(marker));
    const fault = await send(search);
    expect(fault).toMatchObject({
      type: "error",
      usage: { calls: 1, applicationFailure: "commerce" },
    });
    expect(fault.usage.providerFailure).toBeUndefined();
    expect(fault.usage.outputDiagnostic).toBeUndefined();
    expect(calls).toBe(4);
  } finally {
    globalThis.fetch = original;
  }
});
