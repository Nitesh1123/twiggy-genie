// Signed-in, cross-browser checks against the real development database.
// The default rules path makes no model requests. A single Playwright response simulates provider failure.
import { mkdir } from "node:fs/promises";
import {
  check,
  dev,
  origin,
  availableCity,
  provision,
  login,
  orders,
  turn,
  button,
  approve,
  submit,
} from "./order-identity.mjs";
const cheapest = "What is the cheapest suitable option?";
const review = (page) =>
  turn(page, () => button(page, "Review order summary").click());
const account = async (page) => {
  const r = await page.request.get("/api/chat");
  check(r.ok());
  return r.json();
};
async function cancel(page, user) {
  await button(page, "Cancel order").first().click();
  const end = await turn(page, () =>
    button(page, "Confirm cancellation").first().click(),
  );
  const rows = await orders(user);
  check(
    end.snapshot.order.status === "CANCELLED" &&
      rows.length === 1 &&
      rows[0].status === "CANCELLED",
    "cancel",
  );
}
async function screenshot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({
    animations: "disabled",
    path: "test-results/06e/chat-" + name + ".png",
  });
}
async function recovery(page) {
  // A canned terminal event exercises recovery. Only the retry reaches the server.
  await page.route(
    "**/api/chat",
    (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 200,
            contentType: "application/x-ndjson",
            body:
              JSON.stringify({ type: "error", code: "provider_timeout" }) +
              "\n",
          })
        : route.continue(),
    { times: 1 },
  );
  await turn(page, "View cart", "provider_timeout");
  await page
    .getByRole("alert")
    .getByText("Genie is temporarily unavailable", { exact: true })
    .waitFor();
  const retry = await turn(page, () => button(page, "Try again").click());
  check(
    !retry.snapshot.cart.items.length &&
      retry.snapshot.turns.at(-2).content === "View cart",
  );
  console.log(
    "PASS simulated provider failure UI, explicit retry via real rules endpoint",
  );
}
async function safety(page, user) {
  await recovery(page);
  const innocent = await turn(page, "yes");
  check(
    innocent.usage.clarification &&
      !innocent.snapshot.order &&
      !innocent.snapshot.orderPreview,
  );
  const open = new Set(user.places.map((r) => r.id));
  const choices = user.dishes.filter((d) => open.has(d.restaurant_id));
  for (const [why, dish] of [
    [
      "diet",
      choices.find((d) => d.kind === "meat" && !d.allergens.includes("peanut")),
    ],
    [
      "allergen",
      choices.find((d) => d.kind === "veg" && d.allergens.includes("peanut")),
    ],
  ]) {
    check(dish, "missing negative example");
    const resp = await page.request.post("/api/cart/items", {
      data: { itemId: dish.id, revision: 0, quantity: 1 },
    });
    check(resp.status() === 409 && (await resp.json()).error.code === why, why);
    const result = await turn(page, "Add " + dish.name);
    check(
      !result.snapshot.cart.items.length &&
        !result.snapshot.order &&
        !result.snapshot.turns
          .at(-1)
          .recommendations?.some((d) => d.id === dish.id),
    );
  }
  check((await orders(user)).length === 0);
  console.log(
    "PASS yes before preview, real ineligible diet and allergen requests, no orders",
  );
}
async function standard(page, user, other) {
  const before = await account(page);
  check(!before.turns.length && before.cart.items.length === 0);
  const first = await turn(page, cheapest);
  check(
    first.usage.tools.includes("search_restaurants") &&
      first.snapshot.conversationId === before.conversationId,
  );
  const restaurant = first.snapshot.turns.at(-1).restaurants[0];
  await page
    .getByRole("heading", { name: restaurant.name, exact: true })
    .first()
    .waitFor();
  const menu = await turn(page, () =>
    button(page, "View menu").first().click(),
  );
  const options = menu.snapshot.turns.at(-1).recommendations;
  check(
    menu.usage.tools.includes("get_menu") &&
      options.length >= 2 &&
      options.every(
        (d) =>
          d.kind === "veg" && d.eligible && !d.allergens.includes("peanut"),
      ),
  );
  const why = await turn(page, "Why did you recommend this?");
  check(why.snapshot.turns.at(-1).content.includes("Allergens"));
  const added = await turn(page, "Add it");
  check(
    added.usage.tools.includes("add_to_cart") &&
      added.snapshot.cart.items.length === 1,
  );
  const original = added.snapshot.cart.items[0];
  const cartPanel = page.locator(
    'aside[aria-label="Live cart and checkout"]:visible',
  );
  const increment = await turn(page, () =>
    button(cartPanel, /^Increase /)
      .first()
      .click(),
  );
  check(increment.snapshot.cart.items[0].quantity === 2);
  const decrement = await turn(page, () =>
    button(cartPanel, /^Decrease /)
      .first()
      .click(),
  );
  check(decrement.snapshot.cart.items[0].quantity === 1);
  const old = (await review(page)).snapshot;
  await page
    .getByText(user.address + ", " + user.city, { exact: false })
    .first()
    .waitFor();
  const changed = await turn(page, "Make it two");
  check(
    !changed.snapshot.orderPreview &&
      changed.snapshot.cart.items[0].quantity === 2,
  );
  check((await submit(page, approve(old))).code === "stale_cart");
  check((await orders(user)).length === 0);
  await page.reload();
  const change = await turn(page, () =>
    button(page, "Swap item").first().click(),
  );
  check(
    change.usage.clarification && change.snapshot.cart.items[0].quantity === 2,
  );
  const replacement = options.find(
    (d) =>
      d.id !== original.itemId &&
      user.dishes.filter(
        (x) => x.restaurant_id === d.restaurantId && x.name === d.name,
      ).length === 1,
  );
  check(replacement, "unique alternative");
  const swap = await turn(page, "Replace it with " + replacement.name);
  check(
    swap.snapshot.cart.items[0].itemId === replacement.id &&
      swap.snapshot.cart.items[0].quantity === 2,
  );
  const tooMuch = Math.floor(500000 / replacement.pricePaise) + 1;
  check((await turn(page, "Make it " + tooMuch)).rejection?.code === "budget");
  check((await account(page)).cart.totalPaise === replacement.pricePaise * 2);
  const preview = (await review(page)).snapshot;
  check(
    preview.approval === "confirm" &&
      preview.orderPreview.totalPaise === replacement.pricePaise * 2 &&
      !preview.order,
  );
  const place = button(page, /Approve & place/);
  await place.waitFor();
  check(
    !(await page.locator("body").innerText()).includes(
      preview.orderPreview.confirmationId,
    ),
  );
  await screenshot(page, "desktop");
  const peer = await page.context().newPage();
  await peer.goto(origin + "/order");
  await button(peer, /Approve & place/).waitFor();
  const payload = approve(preview);
  check((await submit(other, payload)).code === "not_found");
  console.log(
    "PASS real menu, grounded explanation, persisted quantity, replacement, stale preview, budget and cross-user nonce",
  );
  let sent;
  // Discard the response only AFTER the live endpoint has committed.
  await page.route(
    "**/api/chat",
    async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      sent = route.request().postDataJSON();
      const r = await route.fetch();
      await r.body();
      await route.abort("failed");
    },
    { times: 1 },
  );
  let streams = 0;
  page.on("response", (r) => {
    if (
      r.request().resourceType() === "eventsource" &&
      r.ok() &&
      r.headers()["content-type"].includes("event-stream")
    )
      streams++;
  });
  await place.click();
  await page
    .getByRole("alert")
    .getByText(/stream stopped/i)
    .waitFor();
  await page.getByText("Live updates", { exact: true }).first().waitFor();
  check(
    streams === 1 &&
      sent.action.type === "approve" &&
      (await submit(page, sent)).code === "duplicate",
  );
  await button(page, "Try again").first().click();
  const stale = await submit(peer, payload);
  check(["stale_cart", "confirmation_invalid"].includes(stale.code));
  await peer.close();
  const rows = await orders(user);
  check(rows.length === 1 && rows[0].total_paise === preview.cart.totalPaise);
  const id = rows[0].id;
  for (const suffix of ["", "/events"]) {
    const denied = await other.request.get("/api/orders/" + id + suffix);
    check(denied.status() === 404);
  }
  check(
    (
      await other.request.post("/api/orders/" + id + "/cancel", { data: {} })
    ).status() === 404,
  );
  check(!(await account(other)).order);
  console.log(
    "PASS dropped approval response, retry, two tabs, persisted exactly one order, foreign read/stream/cancel denied",
  );
  await page.reload();
  await page.getByText("Live updates", { exact: true }).first().waitFor();
  check(streams === 2);
  await page
    .locator("[aria-current=step]")
    .filter({ hasText: "Accepted" })
    .waitFor({ timeout: 89000 });
  check(streams >= 3 && (await orders(user))[0].status === "ACCEPTED");
  await cancel(page, user);
  console.log(
    "PASS real SSE changed PLACED to ACCEPTED after reload and reconnect, cancelled, streams",
    streams,
  );
}
function eligibleRestaurant(user) {
  const dish = user.dishes.find(
    (d) =>
      user.places.some((p) => p.id === d.restaurant_id) &&
      d.kind === "veg" &&
      !d.allergens.includes("peanut"),
  );
  check(dish);
  return dish.restaurant_id;
}
async function highValue(page, user) {
  // The rejected cart requests left no committed items.
  const found = await submit(page, {
    requestId: crypto.randomUUID(),
    message: "Show this menu",
    action: { type: "menu", restaurantId: eligibleRestaurant(user) },
  });
  await page.reload();
  await button(page, "Add to cart").last().waitFor();
  check(
    found.snapshot.turns.at(-1).recommendations?.length > 0,
    "available high-value selection",
  );
  const added = await turn(page, () =>
    button(page, "Add to cart").last().click(),
  );
  const line = added.snapshot.cart.items[0];
  const qty = Math.floor(200000 / line.unitPaise) + 1;
  await turn(page, "Make it " + qty);
  const pending = (await review(page)).snapshot;
  check(
    pending.cart.totalPaise > 200000 &&
      pending.approval === "confirm" &&
      !pending.order,
  );
  const next = button(page, "Continue to extra approval");
  await next.waitFor();
  check((await page.getByRole("checkbox").count()) === 0);
  const extra = (await turn(page, () => next.click())).snapshot;
  check(
    extra.approval === "extra" &&
      extra.orderPreview.confirmationId !==
        pending.orderPreview.confirmationId &&
      (await orders(user)).length === 0,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await button(page, /Approval ready/)
    .first()
    .click();
  const final = button(page, /Approve & place/);
  await final.waitFor();
  check(await final.isDisabled());
  await page.getByRole("checkbox").check();
  check(await final.isEnabled());
  await screenshot(page, "mobile");
  const placed = await turn(page, () => final.dblclick());
  check(placed.snapshot.order?.status === "PLACED");
  const rows = await orders(user);
  check(rows.length === 1 && rows[0].total_paise === pending.cart.totalPaise);
  const { data } = await dev()
    .from("order_confirmations")
    .select("consumed_at,extra_approved_at")
    .eq("id", rows[0].confirmation_id)
    .eq("user_id", user.user_id)
    .single();
  check(data?.consumed_at && data.extra_approved_at);
  await page.keyboard.press("Escape");
  await cancel(page, user);
  console.log(
    "PASS >₹2,000 two approvals, reload, mobile checkbox, double click, database extra approval, one cancelled order",
  );
}
export async function scenarios(browser) {
  await mkdir("test-results/06e", { recursive: true });
  const city = await availableCity();
  console.log("Development rules-only browser checks in", city);
  const a = await provision(city, "Standard"),
    b = await provision(city, "Extra");
  const page = await login(browser, a),
    other = await login(browser, b);
  let errors = 0;
  for (const p of [page, other]) p.on("pageerror", () => errors++);
  await safety(other, b);
  await standard(page, a, other);
  await highValue(other, b);
  await button(other, "Sign out").first().click();
  await other.waitForURL(origin + "/");
  await other.goto("/order");
  await other.waitForURL("**/login");
  await page.context().clearCookies();
  await page.locator("textarea:visible").fill("Show vegetarian food");
  await page.locator("textarea:visible").press("Enter");
  await page
    .getByRole("alert")
    .getByText("Your session expired", { exact: true })
    .waitFor();
  check(
    (await page.getByText("Your latest order", { exact: true }).count()) === 0,
    "expired user data visible",
  );
  await page
    .getByRole("link", { name: "Sign in", exact: true })
    .first()
    .click();
  await page.waitForURL("**/login");
  check(errors === 0);
  console.log(
    "PASS logout, lost session, protected route and sign-in recovery, zero page errors",
  );
}
