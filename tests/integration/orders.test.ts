import { it, expect, vi } from "vitest";
import { setup, identity } from "../support/commerce";
import { execute } from "@/server/commerce/service";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
const db = setup();
async function ready(quantity = 1) {
  const { uid } = await identity();
  await execute(uid, "add", { itemId: "rice", quantity, revision: 0 });
  const { confirmationId, requiresExtraApproval } = await execute(
    uid,
    "preview",
    { revision: 1 },
  );
  return {
    uid,
    requiresExtraApproval,
    body: { confirmationId, confirmed: true },
  };
}
it("requires confirmation and separates approvals at the exact threshold", async () => {
  const { uid, body, requiresExtraApproval } = await ready(20);
  expect(requiresExtraApproval).toBe(false);
  await expect(execute(uid, "place", {})).rejects.toThrow("invalid_input");
  await expect(
    execute(uid, "place", { ...body, confirmed: false }),
  ).rejects.toThrow("invalid_input");
  await expect(execute(uid, "place", body)).resolves.toMatchObject({
    totalPaise: 200000,
    status: "PLACED",
  });
  const high = await ready(21);
  expect(high.requiresExtraApproval).toBe(true);
  await expect(execute(high.uid, "place", high.body)).rejects.toThrow(
    "extra_approval_required",
  );
  expect((await execute(high.uid, "view", {})).revision).toBe(1);
  const placed = await execute(high.uid, "place", {
    ...high.body,
    extraApproved: true,
  });
  expect(placed.totalPaise).toBe(210000);
  await expect(
    execute(uid, "cancel", { orderId: placed.orderId }),
  ).rejects.toThrow("not_found");
});
it("serializes competing previews and records cancellation", async () => {
  const { uid, body } = await ready();
  const second = await execute(uid, "preview", { revision: 1 });
  const results = await Promise.allSettled([
    execute(uid, "place", body),
    execute(uid, "place", { ...body, confirmationId: second.confirmationId }),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const success = results.find((r) => r.status === "fulfilled")!;
  const orderId = success.value.orderId;
  expect((await execute(uid, "view", {})).items).toEqual([]);
  expect(
    (await execute(uid, "cancel", { orderId })).history.map((x) => x.status),
  ).toEqual(["PLACED", "CANCELLED"]);
  expect((await execute(uid, "track", { orderId })).status).toBe("CANCELLED");
});
it("rechecks quoted prices, hours, dietary restrictions and profile version", async () => {
  const { uid, body } = await ready();
  await db.exec("update restaurants set closes='00:00' where id='r'");
  await expect(execute(uid, "place", body)).rejects.toThrow("closed");
  await db.exec(
    "update restaurants set closes='24:00' where id='r'; update menu_items set price_paise=9900 where id='rice'",
  );
  await expect(execute(uid, "place", body)).rejects.toThrow("price_changed");
  await db.exec(
    "update menu_items set price_paise=10000,allergens='{peanut}' where id='rice'",
  );
  await expect(execute(uid, "place", body)).rejects.toThrow("allergen");
  await db.exec("update menu_items set allergens='{}' where id='rice'");
  await expect(execute(uid, "place", body)).rejects.toThrow("preview_changed");
  const ticket = await execute(uid, "preview", { revision: 1 });
  await db.query("update profiles set diet='jain' where user_id=$1", [uid]);
  await expect(
    execute(uid, "place", { ...body, confirmationId: ticket.confirmationId }),
  ).rejects.toThrow("preview_changed");
  expect((await execute(uid, "view", {})).revision).toBe(1);
});
it("denies public RPC execution and simulates all elapsed phases", async () => {
  await db.exec("set role authenticated");
  await expect(
    db.exec("select commerce_read(gen_random_uuid())"),
  ).rejects.toThrow(/permission denied/);
  await db.exec("set role service_role");
  const { uid, body } = await ready();
  const { orderId } = await execute(uid, "place", body);
  // Advance only the embedded simulator clock, keeping all stored timestamps intact.
  await db.exec("reset role");
  const sql = (
    await db.query<{ definition: string }>(
      "select pg_get_functiondef('commerce_order(uuid,uuid,boolean)'::regprocedure) as definition",
    )
  ).rows[0].definition;
  await db.exec(
    sql.replace(
      "moment:=clock_timestamp()",
      "moment:=clock_timestamp()+interval '5 minutes'",
    ),
  );
  await db.exec("set role service_role");
  await expect(execute(uid, "cancel", { orderId })).rejects.toThrow("too_late");
  expect(
    (await execute(uid, "track", { orderId })).history.map((x) => x.status),
  ).toEqual([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ]);
});
