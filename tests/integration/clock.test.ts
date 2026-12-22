import { it, expect, vi } from "vitest";
import { identity, setup } from "../support/commerce";
import { execute } from "@/server/commerce/service";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
const db = setup(true, true);
async function instant(utc: string) {
  await db.query("select set_config('test.venue_instant',$1,false)", [
    "2026-12-21T" + utc + ":00Z",
  ]);
}
it("checks Asia/Kolkata hours across midnight even when the server timezone differs", async () => {
  const { uid } = await identity();
  await db.exec(
    "set timezone='America/New_York';update restaurants set opens='18:00',closes='02:00' where id='r';update restaurants set opens='10:00',closes='23:00' where id='s'",
  );
  for (const [utc, ids] of [
    ["04:29", []],
    ["04:30", ["s"]],
    ["12:29", ["s"]],
    ["12:30", ["r", "s"]],
    ["17:30", ["r"]],
    ["18:30", ["r"]],
    ["20:29", ["r"]],
    ["20:30", []],
  ] as const) {
    await instant(utc);
    const menu = await execute(uid, "search", { openOnly: true });
    expect(menu.restaurants.map((r) => r.restaurantId)).toEqual(ids);
  }
  await instant("20:29");
  const cart = await execute(uid, "add", {
    revision: 0,
    itemId: "rice",
    quantity: 1,
  });
  const ticket = await execute(uid, "preview", { revision: cart.revision });
  await instant("20:30");
  await expect(
    execute(uid, "place", {
      confirmationId: ticket.confirmationId,
      confirmed: true,
    }),
  ).rejects.toMatchObject({ code: "closed" });
  expect(
    (
      await db.query("select count(*)::int n from orders where user_id=$1", [
        uid,
      ])
    ).rows,
  ).toEqual([{ n: 0 }]);
});
