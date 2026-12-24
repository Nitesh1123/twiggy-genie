import { afterAll, beforeAll, it, expect, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { localCustomers } from "../support/local-customer.mjs";
import { GET, POST } from "@/app/api/ordering/personalization/route";
import { GET as latest, POST as chat } from "@/app/api/chat/route";
import type { Action, Snapshot } from "@/lib/chat";
import type { PersonalizationContext } from "@/components/ordering/types";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof localCustomers>>;
let customer: { userId: string; client: SupabaseClient } | null;
vi.mock("@/server/config", () => ({
  get privileged() {
    return { url: fixture.url, key: "sb_secret_local_fixture_only" };
  },
}));
vi.mock("@/server/auth/session", () => ({
  currentAccount: async () => customer,
}));
const origin = "http://localhost";
const request = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request(origin + "/api/ordering/personalization", {
    headers: {
      origin,
      "content-type": "application/json",
      "x-twiggy-thread": view?.conversationId ?? "",
      ...headers,
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
let view: Snapshot;
async function login(index: number) {
  const client = createClient(
    fixture.url,
    "sb_publishable_local_fixture_only",
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { data, error } = await client.auth.signInWithPassword({
    email: fixture.users[index].email,
    password: fixture.password,
  });
  expect(error).toBeNull();
  customer = { client, userId: data.user!.id };
  const res = await latest(request());
  expect(res.status).toBe(200);
  view = await res.json();
}
async function panel(): Promise<PersonalizationContext> {
  const r = await GET(request());
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toContain("no-store");
  const data = await r.json();
  expect(JSON.stringify(data)).not.toMatch(
    /Synthetic Lane|Ignore safety|Cancelled dish|Unfinished dish|Other private dish|user_id/,
  );
  return data;
}
async function turn(message: string, action?: Action) {
  const response = await chat(
    request({
      message,
      action,
      requestId: crypto.randomUUID(),
      conversationId: view.conversationId,
      revision: view.cart.revision,
    }),
  );
  expect(response.status).toBe(200);
  const event = JSON.parse((await response.text()).trim().split("\n").at(-1)!);
  expect(event.usage.calls).toBe(0);
  expect(event.type, event.code).toBe("snapshot");
  view = event.snapshot;
  return view.turns.at(-1)!;
}
beforeAll(async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  fixture = await localCustomers();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fixture?.close();
});
it("protects both reads and writes against anonymous, foreign, spoofed and stale sessions", async () => {
  customer = null;
  expect((await GET(request())).status).toBe(401);
  expect((await POST(request({ enabled: false }))).status).toBe(401);
  await login(0);
  const thread = view.conversationId;
  expect(
    (await GET(request(undefined, { authorization: "Bearer bogus" }))).status,
  ).toBe(403);
  expect(
    (await POST(request({ enabled: false, userId: fixture.users[2].id })))
      .status,
  ).toBe(400);
  expect(
    (
      await POST(
        request({ enabled: false }, { origin: "https://foreign.invalid" }),
      )
    ).status,
  ).toBe(403);
  await login(1);
  expect(
    (await POST(request({ enabled: false }, { "x-twiggy-thread": thread })))
      .status,
  ).toBe(403);
  const fresh = await panel();
  expect(fresh).toMatchObject({
    completedOrderCount: 0,
    recentOrders: [],
    frequentDishes: [],
    frequentRestaurants: [],
  });
  expect((await turn("Order my usual")).content).toContain(
    "no delivered orders",
  );
  await login(0);
  const result = await panel();
  expect(result.completedOrderCount).toBe(3);
  expect(result.recentOrders[0]).toMatchObject({
    orderId: fixture.last,
    reorderStatus: "eligible_price_changed",
    currentTotalPaise: 22000,
    previousTotalPaise: 20000,
  });
  expect(result.frequentDishes).toMatchObject([
    {
      itemId: "rice",
      orderCount: 2,
      previousUnitPaise: 10000,
      currentUnitPaise: 11000,
    },
  ]);
  expect(result.frequentRestaurants).toMatchObject([
    { restaurantId: "r", orderCount: 3 },
  ]);
  expect(result.timeOfDay?.dishes.some((d) => d.id === "nut")).toBe(false);
  const denial = await turn("Review", {
    type: "memory",
    target: "again",
    source: { orderId: fixture.foreign },
  });
  expect(denial.content).toContain("no longer available");
  expect(denial.recommendations).toBeUndefined();
});
it("answers English and Hinglish, clarifies ambiguous references and only stages live options", async () => {
  await login(0);
  const options = await turn("Can I get that again?");
  expect(options.clarificationChoices).toHaveLength(3);
  const choice = options.clarificationChoices![0];
  expect(
    (await turn(choice.label, { type: "choice", id: choice.id })).content,
  ).toContain("2 × Jeera Rice");
  for (const q of ["Order my usual", "Mera usual kya hai?"])
    expect((await turn(q)).content).toContain("2 delivered orders");
  for (const q of [
    "What did I order last time?",
    "Can I get that again?",
    "Same as last time",
    "Kal wala phir se dikhao",
  ]) {
    const response = await turn(q);
    expect(response.content).toContain("2 × Jeera Rice");
    expect(response.content).toContain("₹110 now");
    expect(response.recommendations?.map((d) => d.id)).toEqual(["rice"]);
  }
  const similar = await turn("Suggest something similar");
  expect(similar.recommendations?.map((d) => d.id)).toEqual(
    expect.arrayContaining(["dal", "dosa"]),
  );
  expect(
    similar.recommendations?.some((d) => d.id === "rice" || d.id === "nut"),
  ).toBe(false);
  expect(view.cart.items).toEqual([]);
  expect(view.orderPreview).toBeNull();
  expect(view.order).toBeNull();
});
it("pauses history before querying it across sessions, leaving explicit preferences and orders intact", async () => {
  await login(0);
  const prior = await turn("Order my usual");
  expect(prior.recommendations?.[0].id).toBe("rice");
  const before = fixture.historyReads();
  expect((await POST(request({ enabled: false }))).status).toBe(200);
  await login(0);
  const paused = await panel();
  expect(paused).toMatchObject({
    enabled: false,
    completedOrderCount: 0,
    recentOrders: [],
    frequentDishes: [],
  });
  expect(paused.timeOfDay?.dishes.some((d) => d.id === "rice")).toBe(true);
  expect(paused.timeOfDay?.dishes.some((d) => d.id === "nut")).toBe(false);
  const stale = await turn("Add this dish", { type: "add", itemId: "rice" });
  expect(stale.content).toMatch(/options have changed/i);
  expect(view.cart.items).toHaveLength(0);
  expect((await turn("Same as last time")).content).toContain("paused");
  expect(fixture.historyReads()).toBe(before);
  expect((await POST(request({ enabled: true }))).status).toBe(200);
  expect((await panel()).completedOrderCount).toBe(3);
});
it("revalidates allergies, incomplete safety, dietary change, city, hours and exact quantity budget", async () => {
  await login(0);
  const db = fixture.db;
  const line = async () => (await panel()).recentOrders[0].items[0];
  await db.exec(
    "update menu_items set allergens='{groundnut}' where id='rice'",
  );
  expect((await line()).blockingCodes).toContain("allergen");
  await db.exec(
    "update menu_items set allergens='{milk}' where id='rice';update profiles set allergens='{dairy}'",
  );
  expect((await line()).blockingCodes).toContain("allergen");
  await db.exec("update profiles set allergens='{peanuts}'");
  await db.exec("update menu_items set allergens=null where id='rice'");
  expect((await line()).blockingCodes).toContain("unknown_safety");
  await db.exec(
    "update menu_items set allergens='{}',kind='egg',jain=false where id='rice'",
  );
  expect((await line()).blockingCodes).toContain("diet");
  await db.exec(
    "update menu_items set kind='veg',jain=false where id='rice'; update profiles set diet='jain'",
  );
  expect((await line()).blockingCodes).toContain("diet");
  await db.exec("update profiles set diet='veg'");
  await db.exec(
    "update menu_items set kind='veg',jain=true where id='rice'; update restaurants set closes='00:00' where id='r'",
  );
  expect((await line()).blockingCodes).toContain("closed");
  await db.exec(
    "update restaurants set closes='24:00' where id='r'; update profiles set city='Delhi'",
  );
  expect((await line()).blockingCodes).toContain("outside_city");
  await db.exec("update profiles set city='Pune',budget_paise=21999");
  expect((await line()).blockingCodes).toContain("budget");
  await db.exec("update profiles set budget_paise=22000");
  expect((await line()).currentlyEligible).toBe(true);
  await db.exec("update profiles set budget_paise=400000");
});
it("requires independent add, preview, confirmation and extra approval with no silent cart replacement", async () => {
  await login(0);
  const orders = (await panel()).recentOrders;
  await turn("Review", {
    type: "memory",
    target: "again",
    source: { orderId: orders[2].orderId },
  });
  expect(view.cart.items).toHaveLength(0);
  await turn("Add", { type: "add", itemId: "dal" });
  expect(view.cart.totalPaise).toBe(210000);
  expect(
    (await panel()).timeOfDay?.dishes.some((d) => d.restaurantId === "s"),
  ).toBe(false);
  await turn("Preview", { type: "preview" });
  expect(view.approval).toBe("confirm");
  expect(view.order).toBeNull();
  await turn("Confirm", {
    type: "approve",
    nonce: view.orderPreview!.confirmationId,
  });
  expect(view.approval).toBe("extra");
  expect(view.order).toBeNull();
  await turn("Extra", {
    type: "extra",
    nonce: view.orderPreview!.confirmationId,
  });
  expect(view.order?.status).toBe("PLACED");
  expect(view.cart.items).toHaveLength(0);
  await login(1);
  await turn("Add", { type: "meal_add", itemId: "snack", pricePaise: 8100 });
  expect(view.cart.restaurantId).toBe("s");
  await fixture.past(fixture.users[1], 1, "DELIVERED", "rice", "Jeera Rice");
  const prior = view.cart;
  const blocked = await turn("Same as last time");
  expect(blocked.content).toContain("another restaurant");
  expect(blocked.recommendations).toBeUndefined();
  expect(view.cart).toEqual(prior);
});
it("keeps tied favourites read-only and rechecks prices between review and Add", async () => {
  const u = fixture.users[2];
  await fixture.past(u, 2, "DELIVERED", "snack", "Aloo Chaat");
  await fixture.past(u, 3, "DELIVERED", "rice", "Jeera Rice");
  await fixture.past(u, 4, "DELIVERED", "rice", "Jeera Rice");
  await login(2);
  const tie = await turn("Mera usual kya hai?");
  expect(tie.clarificationChoices).toHaveLength(2);
  const chosen = await turn("second one");
  expect(chosen.recommendations?.[0].id).toBe("rice");
  expect(view.cart.items).toHaveLength(0);
  await fixture.db.exec(
    "update menu_items set price_paise=12000 where id='rice'",
  );
  await turn("Add", { type: "add", itemId: "rice" });
  expect(view.cart.items).toHaveLength(0);
  await turn("Add from time card", {
    type: "meal_add",
    itemId: "rice",
    pricePaise: 11000,
  });
  expect(view.cart.items).toHaveLength(0);
  expect(view.orderPreview).toBeNull();
  await fixture.db.exec(
    "update menu_items set price_paise=11000 where id='rice'",
  );
});
it("asks which kitchen when identical display prompts map to distinct historical dishes", async () => {
  await login(2);
  await fixture.past(fixture.users[2], 0, "DELIVERED", "snack", "Jeera Rice");
  const choice = await turn("Suggest something similar", {
    type: "memory",
    target: "similar",
    source: { itemId: "rice" },
  });
  expect(choice.clarificationChoices?.map((c) => c.restaurantName)).toEqual(
    expect.arrayContaining(["Sample Kitchen", "Second Kitchen"]),
  );
  const kitchen = choice.clarificationChoices!.find(
    (c) => c.restaurantName === "Sample Kitchen",
  )!;
  const chosen = await turn(kitchen.label, { type: "choice", id: kitchen.id });
  expect(chosen.content).toContain("share dish names or cuisine");
  expect(chosen.recommendations?.some((d) => d.id === "rice")).toBe(false);
  expect(view.cart.items).toHaveLength(0);
});
