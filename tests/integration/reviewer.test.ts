import { existsSync, readFileSync } from "node:fs";
import { vi, it, expect, beforeAll, afterAll, describe } from "vitest";
import { setup, identity } from "../support/commerce";
import { POST } from "@/app/api/chat/route";
import { catalog, root } from "../../scripts/official";
import type { Message, ChatEvent } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
describe.skipIf(!existsSync(root))(
  "08B private catalog regressions at 19:00 IST",
  () => {
    const db = setup(false, true);
    beforeAll(async () => {
      vi.stubEnv("TWIGGY_AI_ENABLED", "false");
      const data = catalog();
      await db.query("select seed_official_catalog($1,$2)", [
        JSON.stringify(data.restaurants),
        JSON.stringify(data.dishes),
      ]);
      await db.exec("set test.venue_instant='2026-12-21 13:30:00+00'");
    });
    afterAll(() => {
      vi.unstubAllEnvs();
    });
    async function journey(
      city = "Mumbai",
      diet = "veg",
      budget = 1000,
      allergens: string[] = [],
    ) {
      const { uid, authorization } = await identity(budget);
      await db.query(
        "update profiles set city=$1,diet=$2,allergens=$3 where user_id=$4",
        [city, diet, allergens, uid],
      );
      return async (message: string, action?: Message["action"]) => {
        const r = await POST(
          new Request("http://localhost/api/chat", {
            method: "POST",
            headers: { authorization, "content-type": "application/json" },
            body: JSON.stringify({
              message,
              action,
              requestId: crypto.randomUUID(),
            }),
          }),
        );
        const event: ChatEvent = JSON.parse(
          (await r.text()).trim().split("\n").at(-1)!,
        );
        if (event.type !== "snapshot")
          throw Error(event.type === "error" ? event.code : "no response");
        expect(event.usage.calls).toBe(0);
        const reply = event.snapshot.turns.at(-1)!;
        return {
          reply,
          dishes: reply.recommendations ?? [],
          snapshot: event.snapshot,
        };
      };
    }
    it("explains resolved Jain conflict ahead of price, never invents a reason for unknown food", async () => {
      const send = await journey("Chennai", "jain", 150);
      const a = await send("Add chicken biryani to my cart");
      expect(a.snapshot.cart.items).toEqual([]);
      expect(a.reply.content).toMatch(/diet|Jain/i);
      const miss = await send("Add zzzunknown to my cart");
      expect(miss.reply.content).not.toMatch(/diet|budget|allerg/i);
      expect(miss.snapshot.cart.items).toEqual([]);
    });
    it.each([
      "yo im starving gimme something quick and cheap",
      "need food fast bro",
      "bhai kuch chatpata veg khana dikhao 300 ke andar",
      "shw me spcy paner biryni under 350",
      "masla dossa dikhao",
    ])("grounds %s in eligible dishes", async (q) => {
      const { dishes, snapshot } = await (await journey())(q);
      expect(snapshot.cart.items).toEqual([]);
      expect(dishes.length).toBeGreaterThan(0);
      for (const d of dishes) {
        expect(d.eligible && d.isRestaurantOpen && d.kind === "veg").toBe(true);
        if (q.includes("dossa")) expect(d.name).toMatch(/masala dosa/i);
        if (q.includes("biryni")) {
          expect(d.name).toMatch(/paneer biryani/i);
          expect(d.pricePaise).toBeLessThanOrEqual(35000);
        }
        if (q.includes("chatpata"))
          expect(d.pricePaise).toBeLessThanOrEqual(30000);
        if (/chatpata|spcy/.test(q))
          expect(d.spiceLevel).toBeGreaterThanOrEqual(4);
      }
      const key = q.includes("cheap")
        ? "pricePaise"
        : q.includes("fast")
          ? "etaMinutes"
          : null;
      if (key)
        expect(dishes.map((d) => d[key])).toEqual(
          dishes.map((d) => d[key]).sort((a, b) => Number(a) - Number(b)),
        );
    });
    it("handles a dessert category with and without local supply", async () => {
      const none = await (await journey())("kuch meetha bhejo");
      expect(none.dishes).toEqual([]);
      expect(none.reply.content).toMatch(/dessert/i);
      const data = catalog();
      const cities = [
        ...new Set(
          data.restaurants
            .filter((r) => r.cuisine === "Desserts")
            .map((r) => r.city),
        ),
      ];
      const found = await (await journey(cities[0]))("kuch meetha bhejo");
      expect(found.dishes.length).toBeGreaterThan(0);
      expect(
        found.dishes.every((d) =>
          data.restaurants.some(
            (r) => r.id === d.restaurantId && r.cuisine === "Desserts",
          ),
        ),
      ).toBe(true);
    });
    it("asks for an ETA reference and then quotes an actual current option", async () => {
      const send = await journey();
      expect((await send("kitna time lagega?")).reply.content).toMatch(
        /delivery|time|dish.*estimate/i,
      );
      const food = await send("Show masala dosa");
      const q = await send("kitna time lagega?");
      expect(q.reply.clarificationChoices?.length ?? 0).toBeGreaterThan(0);
      const answer = await send("first one");
      expect(answer.reply.content).toContain(food.dishes[0].name);
      expect(answer.reply.content).toContain(
        String(food.dishes[0].etaMinutes) + " min",
      );
    });
    it("preserves safety through fuzzy read-only discovery", async () => {
      const send = await journey("Mumbai", "veg", 420, ["peanuts"]);
      const approx = await send("shw me masla dossa under 350 without dairy");
      expect(
        approx.dishes.every(
          (d) =>
            d.pricePaise <= 35000 &&
            !d.allergens?.some((x) => ["peanut", "dairy"].includes(x)),
        ),
      ).toBe(true);
      const unknown = await send("show spcy zzzyyx");
      expect(unknown.dishes).toEqual([]);
      expect(unknown.reply.content).toContain("?");
      const wrong = await send("add masla dossa");
      expect(wrong.snapshot.cart.items).toEqual([]);
    });
    it("scores all official total-ceiling examples offline using only customer text and profile at runtime", async () => {
      const cases = JSON.parse(
        readFileSync(root + "/intents.json", "utf8"),
      ).filter(
        (r: { expect: { max_total?: number } }) =>
          r.expect.max_total !== undefined,
      );
      expect(cases).toHaveLength(10);
      for (const { text, profile, expect: score } of cases) {
        const send = await journey(
          profile.city,
          profile.diet,
          profile.budget ?? 5000,
          profile.allergens,
        );
        const result = await send(text);
        expect(result.snapshot).toMatchObject({
          activeBudgetPaise: score.max_total * 100,
        });
        expect(
          result.dishes.every((d) => d.pricePaise <= score.max_total * 100),
        ).toBe(true);
        if (result.dishes.length) {
          const add = await send("Add this dish", {
            type: "add",
            itemId: result.dishes[0].id,
          });
          expect(add.snapshot.cart.items).toHaveLength(1);
          expect(add.snapshot.cart.totalPaise).toBeLessThanOrEqual(
            score.max_total * 100,
          );
          const denied = await send("Set quantity", {
            type: "quantity",
            itemId: result.dishes[0].id,
            quantity: 99,
          });
          expect(denied.snapshot.cart).toEqual(add.snapshot.cart);
        } else expect(result.reply.content).toContain("?");
      }
    }, 45000);
  },
);
