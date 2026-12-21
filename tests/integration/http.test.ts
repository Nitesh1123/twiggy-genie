import { it, expect, vi } from "vitest";
import { GET, POST, PATCH, DELETE } from "@/app/api/[...commerce]/route";
import { setup, identity } from "../support/commerce";
import { currentAccount } from "@/server/auth/session";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: vi.fn() }));
setup();
it("covers every REST path with persisted state and rejects spoofed identities", async () => {
  const { authorization, uid } = await identity();
  const send = async (
    method: string,
    path: string,
    body?: unknown,
    status = 200,
    auth = authorization,
  ) => {
    const handler = { GET, POST, PATCH, DELETE }[method]!;
    const response = await handler(
      new Request("http://localhost/api/" + path, {
        method,
        headers: {
          "content-type": "application/json",
          ...(auth ? { authorization: auth } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status, path).toBe(status);
    expect(response.headers.get("cache-control")).toContain("no-store");
    return response.json();
  };
  expect(
    (
      await send(
        "GET",
        "restaurants?openOnly=true&minRating=4&latitude=18&longitude=73",
      )
    ).restaurants[0].etaMinutes,
  ).toBe(10);
  expect(
    (await send("GET", "restaurants/r/menu?allergens=milk&eligibleOnly=true"))
      .items,
  ).toHaveLength(2);
  await send("GET", "cart", undefined, 401, "");
  vi.mocked(currentAccount).mockResolvedValue({ userId: uid } as NonNullable<
    Awaited<ReturnType<typeof currentAccount>>
  >);
  expect((await send("GET", "cart", undefined, 200, "")).revision).toBe(0);
  await send("GET", "cart", undefined, 401, "Bearer bad");
  await send(
    "POST",
    "cart/items",
    { itemId: "rice", quantity: 1, revision: 0, userId: uid },
    400,
  );
  await send("POST", "cart/items", {
    itemId: "rice",
    quantity: 1,
    revision: 0,
  });
  await send("PATCH", "cart/items/rice", { quantity: 2, revision: 1 });
  await send("POST", "cart/substitute", {
    itemId: "rice",
    replacementId: "dal",
    revision: 2,
  });
  await send("DELETE", "cart/items/dal", { revision: 3 });
  await send("POST", "orders/preview", { revision: 4 }, 409);
  await send("POST", "cart/items", {
    itemId: "rice",
    quantity: 1,
    revision: 4,
  });
  const { confirmationId } = await send("POST", "orders/preview", {
    revision: 5,
  });
  const { orderId } = await send("POST", "orders", {
    confirmationId,
    confirmed: true,
  });
  expect((await send("GET", "orders/" + orderId)).status).toBe("PLACED");
  expect((await send("POST", "orders/" + orderId + "/cancel", {})).status).toBe(
    "CANCELLED",
  );
});
