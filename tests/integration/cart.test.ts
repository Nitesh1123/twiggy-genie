import { it, expect, vi } from "vitest";
import { setup, identity } from "../support/commerce";
import { change, basket } from "@/server/commerce/cart";
import { read } from "@/server/commerce/store";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
const db = setup();
it("persists, substitutes atomically, merges quantities and isolates owners", async () => {
  const { uid } = await identity(500);
  const other = await identity();
  const first = await read(uid);
  const add = { revision: 0, itemId: "rice", quantity: 2 };
  await change(uid, first, "add", add);
  await expect(change(uid, first, "add", add)).rejects.toThrow("stale_cart");
  expect(basket(await read(other.uid)).items).toEqual([]);
  const second = await read(uid);
  for (const [replacementId, code] of [
    ["nut", "allergen"],
    ["egg", "diet"],
    ["cold", "closed"],
  ]) {
    await expect(
      change(uid, second, "substitute", {
        revision: 1,
        itemId: "rice",
        replacementId,
      }),
    ).rejects.toThrow(code);
  }
  expect(basket(await read(uid))).toMatchObject({
    revision: 1,
    totalPaise: 20000,
  });
  await change(uid, second, "substitute", {
    revision: 1,
    itemId: "rice",
    replacementId: "dal",
  });
  await expect(
    change(uid, await read(uid), "update", {
      revision: 2,
      itemId: "dal",
      quantity: 3,
    }),
  ).rejects.toThrow("budget");
  await change(uid, await read(uid), "update", {
    revision: 2,
    itemId: "dal",
    quantity: 1,
  });
  await change(uid, await read(uid), "add", {
    revision: 3,
    itemId: "rice",
    quantity: 1,
  });
  expect(
    await change(uid, await read(uid), "substitute", {
      revision: 4,
      itemId: "rice",
      replacementId: "dal",
    }),
  ).toMatchObject({ revision: 5, totalPaise: 40000, items: [{ quantity: 2 }] });
  expect(
    await change(uid, await read(uid), "remove", {
      revision: 5,
      itemId: "dal",
    }),
  ).toMatchObject({ revision: 6, items: [] });
});
it("guards against price races and preserves stricter budget", async () => {
  const { uid } = await identity();
  const state = await read(uid);
  const add = { revision: 0, itemId: "rice", quantity: 1, budgetPaise: 10000 };
  await db.exec("update menu_items set price_paise=10001 where id='rice'");
  await expect(change(uid, state, "add", add)).rejects.toThrow(
    "preview_changed",
  );
  await db.exec("update menu_items set price_paise=10000 where id='rice'");
  await change(uid, await read(uid), "add", add);
  await expect(
    change(uid, await read(uid), "add", {
      ...add,
      revision: 1,
      budgetPaise: 90000,
    }),
  ).rejects.toThrow("budget");
});
