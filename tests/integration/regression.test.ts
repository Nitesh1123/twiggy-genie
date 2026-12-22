import { existsSync } from "node:fs";
import { vi, it, expect, beforeAll, describe, afterAll } from "vitest";
import { setup, identity } from "../support/commerce";
import { GET, POST } from "@/app/api/chat/route";
import { catalog, root } from "../../scripts/official";
import type { ChatEvent, Snapshot, Message } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
describe.skipIf(!existsSync(root))(
  "manual Mumbai regressions • real SDK and private catalog",
  () => {
    const db = setup(false, true);
    beforeAll(async () => {
      vi.stubEnv("TWIGGY_AI_ENABLED", "false");
      const d = catalog();
      await db.query("select seed_official_catalog($1,$2)", [
        JSON.stringify(d.restaurants),
        JSON.stringify(d.dishes),
      ]);
      await db.exec("set test.venue_instant='2026-12-21 18:55:00+00'");
    });
    afterAll(() => vi.unstubAllEnvs());
    async function profile(budget = 300) {
      const { uid, authorization } = await identity(budget);
      await db.query(
        "update profiles set city='Mumbai',allergens=$1 where user_id=$2",
        [budget === 300 ? [] : ["peanuts"], uid],
      );
      const req = (body?: unknown) =>
        new Request("http://localhost/api/chat", {
          method: body ? "POST" : "GET",
          headers: { authorization, "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      const read = async () => (await (await GET(req())).json()) as Snapshot;
      async function send(message: string, action?: Message["action"]) {
        const r = await POST(
          req({ requestId: crypto.randomUUID(), message, action }),
        );
        const events: ChatEvent[] = (await r.text())
          .trim()
          .split("\n")
          .map((x) => JSON.parse(x));
        const end = events.at(-1)!;
        if (end.type !== "snapshot")
          throw Error(end.type === "error" ? end.code : "missing response");
        expect(events.some((x) => x.type === "text_delta")).toBe(true);
        expect(end.usage.calls).toBe(0);
        const reply = end.snapshot.turns.at(-1)!;
        expect(reply.content.trim()).toBeTruthy();
        return { ...end, reply, cart: end.snapshot.cart };
      }
      return { send, read };
    }
    it("completes the four Hinglish requests with no scripted intervention", async () => {
      const { send } = await profile(5000);
      const start = await send(
        "Kuch accha spicy veg suggest karo, peanuts nahi hone chahiye",
      );
      const options = start.reply.recommendations;
      expect(options?.length).toBeGreaterThan(1);
      expect(
        options?.every(
          (d) => Number(d.spiceLevel) >= 4 && !d.allergens?.includes("peanut"),
        ),
      ).toBe(true);
      const selected = await send("Jo sabse sasta hai woh add kar do");
      expect(selected.cart.items[0]?.itemId).toBe("D1228");
      expect(selected.cart.totalPaise).toBe(13600);
      await send("Do kar do");
      const cart = await send("Cart mein ab kya hai?");
      expect(cart.cart.totalPaise).toBe(27200);
      expect(cart.reply.content).toContain("₹272");
    });
    it("asks before choosing among tied cheapest recommendations", async () => {
      const { send } = await profile();
      await send("Suggest something spicy and vegetarian under ₹300");
      const pick = await send("Add the cheapest one");
      expect(pick.reply.clarificationChoices?.map((x) => x.pricePaise)).toEqual(
        [13600, 13600],
      );
      expect(pick.cart.items).toHaveLength(0);
      expect((await send("The second one")).cart.items[0]?.itemId).toBe(
        "D1235",
      );
    });
    const prompt = "Suggest something spicy and vegetarian under ₹300";
    async function two() {
      const a = await profile();
      await a.send("show menu", { type: "menu", restaurantId: "R050" });
      await a.send("Add the regular Pani Puri");
      if (!(await a.read()).cart.items.length)
        await a.send("Add this dish", { type: "add", itemId: "D1228" });
      await a.send("Make it two");
      return a;
    }
    it("checks all four same-price variants and ranks only hot dishes", async () => {
      const data = catalog();
      expect(
        data.dishes
          .filter(
            (x) => x.restaurant_id === "R050" && x.name.startsWith("Pani Puri"),
          )
          .map((x) => [x.id, x.name, x.price_paise, x.spice_level]),
      ).toEqual([
        ["D1227", "Pani Puri", 13600, 2],
        ["D1228", "Pani Puri", 13600, 4],
        ["D1238", "Pani Puri (Special)", 13600, 3],
        ["D1244", "Pani Puri (Large)", 13600, 3],
      ]);
      const a = await profile();
      await a.send("cheapest");
      const { reply } = await a.send(prompt);
      expect(reply.recommendations?.map((d) => d.spiceLevel)).toEqual(
        expect.arrayContaining([4]),
      );
      expect(
        reply.recommendations?.every((d) => Number(d.spiceLevel) >= 4),
      ).toBe(true);
    });
    it("resolves regular by spice and carries ID through cart and explicit quantity", async () => {
      const { send } = await profile();
      await send(prompt);
      expect(
        (await send("Add the regular Pani Puri")).cart.items[0]?.itemId,
      ).toBe("D1228");
      expect((await send("Make it two")).cart.remainingBudgetPaise).toBe(2800);
      const view = await send("Show me my cart");
      expect(view.reply.content).toContain("₹272");
      expect(view.usage.tools).not.toContain("search_restaurants");
      for (const m of [
        "Actually make it three",
        "Make Pani Puri quantity 3",
        "Ek aur add karo",
      ])
        expect((await send(m)).reply.content).toContain("₹108");
    });
    it("distinguishes regular variants by spice and resolves the displayed ordinal", async () => {
      const { send } = await profile();
      await send("Show Pani Puri at Spice Point 50");
      const c = await send("Add the regular Pani Puri");
      expect(c.reply.content).toMatch(/spice/i);
      const choices = c.reply.clarificationChoices!;
      expect(choices.map((x) => x.spiceLevel).sort()).toEqual([2, 4]);
      expect((await send("The second one")).cart.items[0].itemId).toBe(
        choices[1].spiceLevel === 4 ? "D1228" : "D1227",
      );
    });
    it("returns a persistent authoritative rejection for the cart plus control", async () => {
      const a = await two();
      const before = await a.read();
      expect(before.cart.totalPaise).toBe(27200);
      const result = await a.send("Update quantity", {
        type: "quantity",
        itemId: "D1228",
        quantity: 3,
      });
      expect(result.rejection).toMatchObject({
        code: "budget",
        currentTotalPaise: 27200,
        budgetPaise: 30000,
        attemptedTotalPaise: 40800,
        overBudgetPaise: 10800,
      });
      expect(result.reply.content).toMatch(/₹408.*₹108.*₹300.*2/);
      expect((await a.read()).turns.at(-1)?.content).toBe(result.reply.content);
      expect(result.cart).toEqual(before.cart);
    });
    it.each(["Where is my food?", "Cancel my order"])(
      "answers %s after preview without altering cart",
      async (m) => {
        const { send } = await profile(5000);
        await send("cheapest");
        await send("Add it");
        await send("Make it two");
        const preview = await send("checkout");
        expect(preview.snapshot.approval).toBe("confirm");
        const r = await send(m);
        expect(r.reply.content).toMatch(/no active order/i);
        expect(r.cart).toEqual(preview.cart);
        expect(r.snapshot.order).toBeNull();
        expect(r.usage.tools).not.toContain("cancel_order");
      },
    );
    it("restores the gentle cart → spicy discovery → checkout sequence", async () => {
      const { send } = await profile(5000);
      await send("Show mild dishes");
      await send("Add the first item");
      const s = await send("Suggest something spicy");
      expect(s.reply.content).toMatch(/cart.*\?/i);
      const r = await send("checkout");
      expect(r.cart).toEqual(s.cart);
      expect(r.snapshot.approval).toBe("confirm");
    });
  },
);
