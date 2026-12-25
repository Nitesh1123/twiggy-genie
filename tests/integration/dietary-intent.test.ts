import { beforeAll, afterEach, expect, it, vi } from "vitest";
import { setup } from "../support/commerce";
import { POST as issue } from "@/app/api/eval/token/route";
import { POST as chat } from "@/app/api/chat/route";
import type { ChatEvent, Snapshot } from "@/lib/chat";
import type { Diet } from "@/lib/preferences";

vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));

const db = setup(true);

beforeAll(async () => {
  // High-rated veg items deliberately outrank meat dishes to reproduce the exact
  // production bug where veg desserts/mains beat meat items on "non vegetarian food".
  await db.exec(`
    insert into menu_items (id,restaurant_id,name,price_paise,kind,jain,allergens,prep_minutes,spice_level,rating) values
      ('rasmalai','r','Rasmalai',15000,'veg',true,'{dairy}',10,1,5.0),
      ('brownie','r','Chocolate Brownie',18000,'veg',false,'{dairy,gluten}',10,1,5.0),
      ('dal_makhani','r','Dal Makhani',22000,'veg',false,'{dairy}',15,2,4.9),
      ('chole','r','Chole Bhature',19000,'veg',false,'{gluten}',15,3,4.9),
      ('jain_khichdi','r','Jain Millet Khichdi',18000,'veg',true,'{}',12,1,4.4),
      ('egg_curry','r','Egg Curry',16000,'egg',false,'{eggs}',15,3,4.6),
      ('chicken','r','Chicken Tikka',22000,'meat',false,'{}',18,4,4.2),
      ('mutton','r','Mutton Rogan Josh',34000,'meat',false,'{}',22,4,4.5),
      ('prawn','r','Prawn Curry',24000,'meat',false,'{shellfish}',20,3,4.8),
      ('closed_chicken','s','Closed Chicken',20000,'meat',false,'{}',15,3,5.0);
  `);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function customer(diet: Diet, budget = 1000, allergens: string[] = []) {
  const token = (
    await (
      await issue(
        new Request("http://localhost/api/eval/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ city: "Pune", diet, allergens, budget }),
        }),
      )
    ).json()
  ).token as string;
  const authorization = "Bearer " + token;
  let view: Snapshot | undefined;
  return async (message: string) => {
    const res = await chat(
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
    const end = JSON.parse(
      (await res.text()).trim().split("\n").at(-1)!,
    ) as ChatEvent;
    if (end.type !== "snapshot") throw Error("Unexpected event: " + end.type);
    view = end.snapshot;
    return {
      usage: end.usage,
      turn: view.turns.at(-1)!,
      recs: view.turns.at(-1)?.recommendations ?? [],
      restaurants: view.turns.at(-1)?.restaurants ?? [],
    };
  };
}

it("returns only non-veg dishes for explicit non-veg requests across English, Hindi and Hinglish", async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  for (const msg of [
    "order me a non vegetarian food",
    "non-veg",
    "nonveg",
    "non-vegetarian",
    "kuch non veg khilao",
    "mansahari khana",
    "मांसाहारी खाना दिखाओ",
    "नॉन वेज खाना",
    "show me meat dishes",
  ]) {
    const send = await customer("nonveg", 1000);
    const { recs } = await send(msg);
    expect(recs.length, msg).toBe(3);
    expect(
      recs.every((d) => d.kind === "meat"),
      msg,
    ).toBe(true);
    expect(recs.map((d) => d.id)).toEqual(["prawn", "mutton", "chicken"]);
  }
  const sendRest = await customer("nonveg", 1000);
  const restRes = await sendRest("find non veg restaurants");
  expect(restRes.restaurants.map((r) => r.restaurantId)).toEqual(["r"]);
  expect(restRes.recs.every((d) => d.kind === "meat")).toBe(true);
});

it("enforces explicit non-veg category before ranking across Gemini-assisted and HTTP 503 fallback routes", async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "true");
  vi.stubEnv("TWIGGY_AI_DAILY_CALLS", "20");
  vi.stubEnv("GEMINI_API_KEY", "synthetic_" + "x".repeat(30));
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://generativelanguage.googleapis.com/"))
      return original(url, init);
    calls++;
    if (calls === 1) {
      return Response.json({
        usageMetadata: { promptTokenCount: 80, totalTokenCount: 100 },
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                { text: JSON.stringify({ intent: "search", diet: "nonveg" }) },
              ],
            },
          },
        ],
      });
    }
    return new Response(null, { status: 503 });
  };
  try {
    const assisted = await (
      await customer("nonveg", 1000)
    )("order me a non vegetarian food");
    expect(assisted.usage).toMatchObject({ route: "assisted", calls: 1 });
    expect(assisted.recs.map((d) => d.id)).toEqual([
      "prawn",
      "mutton",
      "chicken",
    ]);
    expect(assisted.recs.every((d) => d.kind === "meat")).toBe(true);

    const fallback = await (
      await customer("nonveg", 1000)
    )("order me a non vegetarian food");
    expect(fallback.usage).toMatchObject({
      route: "fallback",
      resolution: "automatic_fallback",
      providerFailure: "unavailable",
      calls: 1,
    });
    expect(fallback.recs.map((d) => d.id)).toEqual([
      "prawn",
      "mutton",
      "chicken",
    ]);
    expect(fallback.recs.every((d) => d.kind === "meat")).toBe(true);
  } finally {
    globalThis.fetch = original;
  }
});

it("filters all four explicit dietary categories accurately on a non-veg profile", async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  const veg = await (await customer("nonveg", 1000))("shakahari khana");
  expect(veg.recs.length).toBeGreaterThan(0);
  expect(veg.recs.every((d) => d.kind === "veg")).toBe(true);

  const jain = await (await customer("nonveg", 1000))("जैन खाना दिखाओ");
  expect(jain.recs.length).toBeGreaterThan(0);
  expect(jain.recs.every((d) => d.kind === "veg" && d.jain === true)).toBe(
    true,
  );

  const egg = await (await customer("nonveg", 1000))("eggetarian food");
  expect(egg.recs.map((d) => d.id)).toEqual(["egg_curry", "egg"]);
  expect(egg.recs.every((d) => d.kind === "egg")).toBe(true);

  const meat = await (await customer("nonveg", 1000))("non-veg dishes");
  expect(meat.recs.every((d) => d.kind === "meat")).toBe(true);
});

it("preserves allergies, budget, availability and profile diet restrictions, returning honest no-match replies", async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  // Shellfish allergy excludes prawn; ₹250 budget excludes mutton; closed_chicken is closed; veg/egg excluded by category.
  const filtered = await (
    await customer("nonveg", 250, ["shellfish"])
  )("order me a non vegetarian food");
  expect(filtered.recs.map((d) => d.id)).toEqual(["chicken"]);

  // Budget below cheapest meat dish (₹220) must NOT fall back to ₹100 veg rice.
  const overBudget = await (
    await customer("nonveg", 100)
  )("order me a non vegetarian food");
  expect(overBudget.recs).toHaveLength(0);
  expect(overBudget.turn.content).toContain("non-vegetarian dish");

  // Restrictive profiles (veg, jain, eggetarian) asking for non-veg get honest no-match, never veg dishes.
  for (const diet of ["veg", "jain", "eggetarian"] as const) {
    const res = await (
      await customer(diet, 1000)
    )("order me a non vegetarian food");
    expect(res.recs, diet).toHaveLength(0);
    expect(res.turn.content, diet).toContain("non-vegetarian dish");
  }
});

it("keeps non-veg category across refinements and clears it when switching to a named dish", async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  const send = await customer("nonveg", 1000);
  const first = await send("order me a non vegetarian food");
  expect(first.recs.map((d) => d.id)).toEqual(["prawn", "mutton", "chicken"]);

  const cheaper = await send("cheaper");
  expect(cheaper.recs.every((d) => d.kind === "meat")).toBe(true);
  expect(cheaper.recs[0].id).toBe("chicken");

  const switched = await send("show me Dal Makhani");
  expect(switched.recs.map((d) => d.id)).toEqual(["dal_makhani"]);
});

it("supports multi-turn category switching, negations and session-locked profile conflicts", async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  const send = await customer("nonveg", 1000);
  const t1 = await send("Order me a non vegetarian food");
  expect(t1.recs.length).toBeGreaterThan(0);
  expect(t1.recs.every((d) => d.kind === "meat")).toBe(true);

  const t2 = await send("Show vegetarian dishes");
  expect(t2.recs.length).toBeGreaterThan(0);
  expect(t2.recs.every((d) => d.kind === "veg")).toBe(true);

  const t3 = await send("Mujhe non veg khana chahiye");
  expect(t3.recs.length).toBeGreaterThan(0);
  expect(t3.recs.every((d) => d.kind === "meat")).toBe(true);

  const t4 = await send("Show cheaper non veg options");
  expect(t4.recs.map((d) => d.id)).toEqual(["chicken", "prawn", "mutton"]);
  expect(t4.recs.every((d) => d.kind === "meat")).toBe(true);

  // Negated non-veg returns veg only (never meat, never unknown_safety)
  const noMeat = await (await customer("nonveg", 1000))("no non veg food");
  expect(noMeat.recs.length).toBeGreaterThan(0);
  expect(noMeat.recs.every((d) => d.kind === "veg")).toBe(true);

  // Negated veg + explicit non-veg returns meat only
  const notVeg = await (
    await customer("nonveg", 1000)
  )("veg nahi, non veg dikhao");
  expect(notVeg.recs.length).toBeGreaterThan(0);
  expect(notVeg.recs.every((d) => d.kind === "meat")).toBe(true);

  // Negated egg dishes returns egg-free dishes only
  const noEgg = await (
    await customer("nonveg", 1000)
  )("show me food, no egg dishes");
  expect(noEgg.recs.length).toBeGreaterThan(0);
  expect(noEgg.recs.every((d) => d.kind !== "egg")).toBe(true);

  // Self-identified vegetarian lock blocks later non-veg request
  const selfVeg = await customer("nonveg", 1000);
  await selfVeg("I am vegetarian, show spicy dishes");
  const blocked = await selfVeg("Order me a non vegetarian food");
  expect(blocked.recs).toHaveLength(0);
  expect(blocked.turn.content).toContain("non-vegetarian dish");

  // Jain profile requesting vegetarian still stays Jain-only; veg profile requesting egg gets honest no-match
  const jainVeg = await (
    await customer("jain", 1000)
  )("Show vegetarian dishes");
  expect(jainVeg.recs.length).toBeGreaterThan(0);
  expect(jainVeg.recs.every((d) => d.kind === "veg" && d.jain === true)).toBe(
    true,
  );
  const vegEgg = await (await customer("veg", 1000))("eggetarian food");
  expect(vegEgg.recs).toHaveLength(0);
  expect(vegEgg.turn.content).toContain("egg dish");
});
