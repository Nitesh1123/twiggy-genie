// Explicit, opt-in development check. Creates two evaluator identities and one cancelled test order.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { catalog } from "./official.ts";
import { database } from "./verify-db.mjs";
const base = new URL(process.env.BASE_URL ?? "http://127.0.0.1:3192");
const clients = [];
let stage = "target";
function ensure(ok) {
  if (!ok) throw Error(stage);
}
async function check() {
  ensure(
    base.protocol === "http:" &&
      base.hostname === "127.0.0.1" &&
      new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname ===
        "bmpvdpypivtzwndzoqxc.supabase.co",
  );
  const { restaurants, dishes } = catalog();
  const r = restaurants.find((x) => x.id === "R001");
  const d = dishes.find((x) => x.id === "D0001");
  ensure(d.restaurant_id === r.id);
  const db = database("service");
  async function connect() {
    stage = "evaluator";
    const res = await fetch(new URL("/api/eval/token", base), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city: r.city,
        diet: "nonveg",
        allergens: [],
        budget: 5000,
      }),
      redirect: "error",
    });
    ensure(res.ok);
    const { token } = await res.json();
    const headers = { authorization: "Bearer " + token };
    const client = new Client({ name: "twiggy-live-check", version: "1.0" });
    clients.push(client);
    stage = "initialize";
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/mcp", base), {
        requestInit: { headers },
      }),
    );
    const { tools } = await client.listTools();
    ensure(
      tools.length === 8 && tools.every((t) => t.inputSchema && t.outputSchema),
    );
    const call = async (name, args = {}, denial) => {
      stage = name;
      const result = await client.callTool({ name, arguments: args });
      if (denial) {
        ensure(
          result.isError && JSON.stringify(result.content).includes(denial),
        );
        return;
      }
      ensure(!result.isError && result.structuredContent);
      return result.structuredContent;
    };
    return { call, headers, client };
  }
  const a = await connect();
  const search = await a.call("search_restaurants", { q: r.name });
  ensure(search.restaurants.some((x) => x.restaurantId === r.id));
  const menu = await a.call("get_menu", { restaurantId: r.id });
  ensure(
    menu.items.length === 25 &&
      menu.items.some(
        (x) => x.itemId === d.id && x.pricePaise === d.price_paise,
      ),
  );
  if (!menu.restaurant.open) {
    await a.call(
      "add_to_cart",
      { revision: 0, itemId: d.id, quantity: 1 },
      "closed",
    );
    console.log(
      "R001 closed at current IST time. Correct refusal. Recheck placement during hours.",
    );
    process.exitCode = 2;
    return;
  }
  const b = await connect();
  const qty = Math.floor(200000 / d.price_paise) + 1;
  const cart = await a.call("add_to_cart", {
    revision: 0,
    itemId: d.id,
    quantity: qty,
  });
  ensure(
    cart.totalPaise === qty * d.price_paise && cart.items[0].itemId === d.id,
  );
  ensure((await b.call("view_cart")).items.length === 0);
  const rest = async (path, method = "GET", body) => {
    stage = method + " " + path;
    const res = await fetch(new URL("/api/" + path, base), {
      method,
      headers: { ...a.headers, "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
    });
    ensure(res.ok);
    return res.json();
  };
  ensure((await rest("restaurants/R001/menu")).items.length === 25);
  const previous = await a.call("preview_order", { revision: 1 });
  const replacement = menu.items.find((x) => x.eligible && x.itemId !== d.id);
  ensure(replacement);
  await rest("cart/items/D0001", "PATCH", { revision: 1, quantity: 1 });
  await a.call(
    "place_order",
    { confirmationId: previous.confirmationId, confirmed: true },
    "stale_cart",
  );
  await rest("cart/substitute", "POST", {
    revision: 2,
    itemId: d.id,
    replacementId: replacement.itemId,
  });
  await rest("cart/items/" + replacement.itemId, "DELETE", { revision: 3 });
  await rest("cart/items", "POST", {
    revision: 4,
    itemId: d.id,
    quantity: qty,
  });
  const preview = await a.call("preview_order", { revision: 5 });
  ensure(preview.requiresExtraApproval);
  const input = { confirmationId: preview.confirmationId, confirmed: true };
  await b.call("place_order", input, "confirmation_invalid");
  await a.call("place_order", input, "extra_approval_required");
  const approved = { ...input, extraApproved: true };
  stage = "parallel placement";
  const responses = await Promise.all(
    [1, 2].map(() =>
      a.client.callTool({ name: "place_order", arguments: approved }),
    ),
  );
  const success = responses.filter((x) => !x.isError);
  ensure(
    success.length === 1 &&
      JSON.stringify(responses.find((x) => x.isError)?.content).includes(
        "confirmation_used",
      ),
  );
  const { orderId } = success[0].structuredContent;
  await a.call("place_order", approved, "confirmation_used");
  await b.call("track_order", { orderId }, "not_found");
  ensure((await a.call("track_order", { orderId })).items[0].itemId === d.id);
  ensure((await a.call("cancel_order", { orderId })).status === "CANCELLED");
  ensure((await a.call("view_cart")).items.length === 0);
  stage = "persisted order verification";
  const { data, error } = await db
    .from("orders")
    .select("status,total_paise")
    .eq("confirmation_id", input.confirmationId);
  ensure(
    !error &&
      data.length === 1 &&
      data[0].status === "CANCELLED" &&
      data[0].total_paise === cart.totalPaise,
  );
  console.log(
    "All 8 SDK tools, original R001/D0001, REST edits, isolation, high approval, stale, concurrent and replay checks passed. One persisted evaluator order cancelled.",
  );
}
try {
  await check();
} catch {
  console.error("Live commerce check failed at", stage);
  process.exitCode = 1;
} finally {
  await Promise.allSettled(clients.map((c) => c.close()));
}
