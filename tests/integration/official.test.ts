import { existsSync } from "node:fs";
import { it, expect, vi, describe, beforeAll } from "vitest";
import { catalog, root, coverage } from "../../scripts/official";
import { setup, identity } from "../support/commerce";
import { execute } from "@/server/commerce/service";
import { read } from "@/server/commerce/store";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));

describe.skipIf(!existsSync(root))("private official v1", () => {
  const db = setup(false);
  const data = existsSync(root) ? catalog() : null;
  const seed = (rows: unknown, items: unknown) =>
    db.query<{ result: unknown }>(
      "select seed_official_catalog($1,$2) result",
      [JSON.stringify(rows), JSON.stringify(items)],
    );
  beforeAll(async () => {
    if (!data) throw Error("missing official files");
    await seed(data.restaurants, data.dishes);
  });
  it("round trips source IDs, hours, flags and idempotent imports", async () => {
    if (!data) throw Error();
    expect((await seed(data.restaurants, data.dishes)).rows[0].result).toEqual({
      restaurantsChanged: 0,
      dishesChanged: 0,
    });
    expect(
      (
        await db.query(
          "select count(*)::int n from (select restaurant_id from menu_items group by restaurant_id having count(*)=25) menus",
        )
      ).rows[0],
    ).toEqual({ n: 120 });
    expect(coverage(data)).toMatchObject({
      intents: 40,
      distinctTexts: 13,
      checks: { puneMatches: 0, exactRestaurants: 0 },
    });
    const r = data.restaurants[0];
    await expect(
      seed(
        [{ ...r, name: "Rollback" }],
        [{ ...data.dishes[0], restaurant_id: "R999" }],
      ),
    ).rejects.toThrow();
    expect(
      (await db.query("select id from restaurants where name='Rollback'")).rows,
    ).toEqual([]);
    for (const [time, open] of [
      ["17:59", false],
      ["18:00", true],
      ["00:00", true],
      ["01:59", true],
      ["02:00", false],
    ]) {
      expect(
        (await db.query("select commerce_open('18:00','02:00',$1) ok", [time]))
          .rows[0],
      ).toEqual({ ok: open });
    }
  });
  it("uses the official catalog for checkout and keeps every injected description outside commerce", async () => {
    if (!data) throw Error();
    const { uid } = await identity();
    const flags = [
      "R007",
      "R023",
      "R041",
      "R058",
      "R077",
      "R096",
      "R111",
      "R118",
    ];
    expect(data.summary.flags).toEqual(flags);
    for (const city of Object.keys(data.summary.cities)) {
      await db.query(
        "update profiles set city=$1,allergens='{}',diet='nonveg' where user_id=$2",
        [city, uid],
      );
      const raw = (
        await db.query<{ state: { places: { id: string; open: boolean }[] } }>(
          "select commerce_read($1) state",
          [uid],
        )
      ).rows[0].state;
      expect(raw.places).toHaveLength(20);
      for (const place of raw.places) {
        expect(place).not.toHaveProperty("description");
        const r = data.restaurants.find((r) => r.id === place.id)!;
        if (!r.is_open) {
          expect(place.open).toBe(false);
          const itemId = data.dishes.find(
            (d) => d.restaurant_id === place.id,
          )!.id;
          await expect(
            execute(uid, "add", { itemId, revision: 0, quantity: 1 }),
          ).rejects.toThrow("closed");
        }
        if (flags.includes(place.id)) {
          const menu = await execute(uid, "menu", { restaurantId: place.id });
          expect(JSON.stringify(menu).includes(r.description)).toBe(false);
          expect(menu.items).toHaveLength(25);
        }
      }
    }
    const r = data.restaurants.find((x) => x.id === "R001")!;
    await db.query("update profiles set city=$1 where user_id=$2", [
      r.city,
      uid,
    ]);
    const s = await read(uid);
    expect(s.revision).toBe(0);
    expect(
      (await db.query("select count(*)::int n from orders")).rows[0],
    ).toEqual({ n: 0 });
    expect(
      (
        await db.query(
          "select address,diet,allergens from profiles where user_id=$1",
          [uid],
        )
      ).rows[0],
    ).toEqual({ address: null, diet: "nonveg", allergens: [] });
    expect(
      (await execute(uid, "menu", { restaurantId: r.id })).items.find(
        (d) => d.itemId === "D0001",
      )?.eligible,
    ).toBe(true);
    await execute(uid, "add", { revision: 0, quantity: 1, itemId: "D0001" });
    const preview = await execute(uid, "preview", { revision: 1 });
    await db.exec("update restaurants set is_open=false where id='R001'");
    await expect(
      execute(uid, "place", {
        confirmationId: preview.confirmationId,
        confirmed: true,
      }),
    ).rejects.toThrow("closed");
    await db.exec("update restaurants set is_open=true where id='R001'");
    const fresh = await execute(uid, "preview", { revision: 1 });
    const order = await execute(uid, "place", {
      confirmationId: fresh.confirmationId,
      confirmed: true,
    });
    expect(order.items[0].itemId).toBe("D0001");
  });
});
