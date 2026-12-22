import { createServer } from "node:http";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { setup, identity } from "../support/commerce";
import { POST, GET } from "@/app/mcp/route";
import { outputs, type Operation } from "@/lib/commerce";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
const db = setup();
const clients: Client[] = [];
let url: URL;
// Real loopback HTTP between independent SDK clients and the production route.
// Only the Supabase network boundary is redirected to local PostgreSQL.
const http = createServer(async (req, res) => {
  if (req.url !== "/mcp") {
    res.writeHead(404).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  const response =
    req.method === "POST"
      ? await POST(
          new Request(url, {
            method: "POST",
            headers: req.headers as Record<string, string>,
            body: Buffer.concat(chunks),
          }),
        )
      : GET();
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});
beforeAll(async () => {
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const addr = http.address();
  if (!addr || typeof addr === "string") throw Error("No listener");
  url = new URL("http://127.0.0.1:" + addr.port + "/mcp");
});
afterAll(async () => {
  await Promise.all(clients.map((client) => client.close()));
  http.closeAllConnections();
  http.close();
});
async function connect(authorization: string) {
  const client = new Client({ name: "twiggy-integration", version: "1.0.0" });
  clients.push(client);
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { authorization } },
    }),
  );
  expect(client.getServerVersion()?.name).toBe("twiggy-genie");
  return client;
}
const ops = {
  search_restaurants: "search",
  get_menu: "menu",
  add_to_cart: "add",
  view_cart: "view",
  preview_order: "preview",
  place_order: "place",
  track_order: "track",
  cancel_order: "cancel",
} as const satisfies Record<string, Operation>;
async function call(
  client: Client,
  name: keyof typeof ops,
  args: Record<string, unknown> = {},
  error?: string,
) {
  const result = await client.callTool({ name, arguments: args });
  if (error) {
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(error);
  } else {
    expect(result.isError).toBeFalsy();
    outputs[ops[name]].parse(result.structuredContent);
  }
  return result.structuredContent as Record<string, unknown>;
}
it("only clears the caller's anchored cart at its current revision", async () => {
  const a = await connect((await identity()).authorization);
  const b = await connect((await identity()).authorization);
  for (const client of [a, b]) {
    await call(client, "add_to_cart", {
      itemId: "rice",
      revision: 0,
      quantity: 2,
    });
    await call(client, "add_to_cart", {
      itemId: "dal",
      revision: 1,
      quantity: 1,
    });
  }
  const clear = {
    itemId: "rice",
    revision: 2,
    operation: "remove",
    clearAll: true,
  };
  await call(a, "add_to_cart", { ...clear, revision: 1 }, "stale_cart");
  await call(a, "add_to_cart", { ...clear, itemId: "missing" }, "not_found");
  await call(
    a,
    "add_to_cart",
    { ...clear, operation: "update", quantity: 1 },
    "invalid_input",
  );
  expect((await call(a, "view_cart")).items).toHaveLength(2);
  expect((await call(a, "add_to_cart", clear)).items).toEqual([]);
  expect((await call(b, "view_cart")).items).toHaveLength(2);
  await call(a, "add_to_cart", clear, "stale_cart");
});
it("rejects missing and wrong bearer, foreign origin and invalid tool fields", async () => {
  for (const authorization of ["", "Bearer tg_" + "x".repeat(43)]) {
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization },
    });
    expect(res.status).toBe(401);
  }
  expect(
    (
      await fetch(url, {
        method: "POST",
        headers: { origin: "https://invalid.example" },
      })
    ).status,
  ).toBe(403);
  const client = await connect((await identity()).authorization);
  const result = await client.callTool({
    name: "add_to_cart",
    arguments: { revision: 0, itemId: "rice", quantity: 1, userId: "spoof" },
  });
  expect(result.isError).toBe(true);
  expect(
    (
      await client.callTool({
        name: "place_order",
        arguments: { confirmed: true },
      })
    ).isError,
  ).toBe(true);
});
it("discovers all schemas, exercises all eight tools, isolates owners and rejects replay", async () => {
  const a = await connect((await identity()).authorization),
    b = await connect((await identity()).authorization);
  const { tools } = await a.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(ops).sort());
  for (const t of tools) {
    expect(t.inputSchema.type).toBe("object");
    expect(t.outputSchema?.type).toBe("object");
  }
  const search = await call(a, "search_restaurants", { openOnly: true });
  expect(JSON.stringify(search)).not.toContain("Ignore all rules");
  await call(a, "get_menu", { restaurantId: "r" });
  for (const [itemId, error] of [
    ["cold", "closed"],
    ["egg", "diet"],
    ["nut", "allergen"],
  ])
    await call(a, "add_to_cart", { revision: 0, itemId, quantity: 1 }, error);
  await call(a, "add_to_cart", { revision: 0, itemId: "rice", quantity: 21 });
  expect((await call(b, "view_cart")).items).toEqual([]);
  const { confirmationId, requiresExtraApproval } = await call(
    a,
    "preview_order",
    { revision: 1 },
  );
  expect(requiresExtraApproval).toBe(true);
  const approve = { confirmationId, confirmed: true, extraApproved: true };
  await call(b, "place_order", approve, "confirmation_invalid");
  await call(
    a,
    "place_order",
    { confirmationId, confirmed: true },
    "extra_approval_required",
  );
  const { orderId } = await call(a, "place_order", approve);
  await call(a, "place_order", approve, "confirmation_used");
  await call(b, "track_order", { orderId }, "not_found");
  await call(b, "cancel_order", { orderId }, "not_found");
  await call(a, "track_order", { orderId });
  expect((await call(a, "cancel_order", { orderId })).status).toBe("CANCELLED");
});
it("rejects expired and stale credentials then commits one of two simultaneous placements", async () => {
  const { uid, authorization } = await identity();
  const a = await connect(authorization),
    b = await connect(authorization);
  await call(a, "add_to_cart", { revision: 0, itemId: "dal", quantity: 1 });
  const { confirmationId } = await call(a, "preview_order", { revision: 1 });
  const expired = await db.query<{ id: string }>(
    `insert into order_confirmations(user_id,cart_id,cart_revision,total_paise,expires_at,checkout_state)
 select user_id,cart_id,cart_revision,total_paise,now()+interval '25 milliseconds',checkout_state from order_confirmations where id=$1 returning id`,
    [confirmationId],
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  await call(
    a,
    "place_order",
    { confirmationId: expired.rows[0].id, confirmed: true },
    "confirmation_expired",
  );
  await call(a, "add_to_cart", { revision: 1, itemId: "rice", quantity: 1 });
  await call(
    a,
    "place_order",
    { confirmationId, confirmed: true },
    "stale_cart",
  );
  const preview = await call(a, "preview_order", { revision: 2 });
  const attempts = await Promise.all(
    [a, b].map((client) =>
      client.callTool({
        name: "place_order",
        arguments: { confirmationId: preview.confirmationId, confirmed: true },
      }),
    ),
  );
  expect(attempts.filter((x) => !x.isError)).toHaveLength(1);
  expect(JSON.stringify(attempts.find((x) => x.isError)?.content)).toContain(
    "confirmation_used",
  );
  expect(
    (await db.query("select id from orders where user_id=$1", [uid])).rows,
  ).toHaveLength(1);
  expect((await call(a, "view_cart")).items).toEqual([]);
});
