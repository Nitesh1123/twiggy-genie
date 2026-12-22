// Real development auth and commerce. No payments, order placement or provider calls.
import { expect } from "@playwright/test";
import {
  button,
  check,
  dev,
  turn,
  origin,
  provision,
  login,
  orders,
} from "./order-identity.mjs";
const reply = (result) => result.snapshot.turns.at(-1);
async function visible(page, text) {
  const message = page.getByText(text, { exact: true }).last();
  console.log("Checking visible reply", text.slice(0, 24));
  await expect(message).toBeVisible({ timeout: 8000 });
  try {
    await expect(message).toBeInViewport({ timeout: 5000 });
  } catch (e) {
    console.log("Message bounds", await message.boundingBox());
    await inspect(page, "visibility");
    throw e;
  }
}
async function inspect(page, file) {
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "overflow",
  );
  await page.screenshot({
    path: "test-results/06e/regression-" + file + ".png",
    animations: "disabled",
  });
}
async function profileA(browser) {
  const user = await provision("Mumbai", "A", {
    allergens: [],
    budgetPaise: 30000,
  });
  const page = await login(browser, user);
  try {
    const hot = await turn(
      page,
      "Suggest something spicy and vegetarian under ₹300",
    );
    const dishes = reply(hot).recommendations;
    check(
      dishes?.length &&
        dishes.every(
          (d) => d.spiceLevel >= 4 && d.kind === "veg" && d.pricePaise <= 30000,
        ),
      "hot",
    );
    await expect(
      page.getByText(reply(hot).content, { exact: true }),
    ).toBeVisible();
    await expect(button(page, "Add to cart").last()).toBeInViewport({
      timeout: 8000,
    });
    const pani = dishes.find((d) => d.id === "D1228");
    const chosen = pani ?? dishes[0];
    console.log("Checking first item", chosen.id);
    const added = await turn(
      page,
      pani ? "Add the regular Pani Puri" : "Add the first item",
    );
    check(added.snapshot.cart.items[0]?.itemId === chosen.id, "selection");
    const price = chosen.pricePaise;
    const count = Math.floor(30000 / price);
    if (count > 1)
      await turn(page, count === 2 ? "Make it two" : "Make it " + count);
    const view = await turn(page, "Show me my cart");
    await visible(page, reply(view).content);
    check(
      view.snapshot.cart.totalPaise === count * price &&
        !view.usage.tools.includes("search_restaurants"),
      "inspection",
    );
    const message =
      count === 2
        ? "Actually make it three"
        : "Actually make it " + (count + 1);
    console.log("Checking budget");
    const changed = await turn(page, message);
    const checkDenial = (result) => {
      const d = result.rejection;
      check(
        d?.code === "budget" &&
          d.overBudgetPaise === (count + 1) * price - 30000 &&
          d.budgetPaise === 30000 &&
          d.currentTotalPaise === count * price &&
          result.snapshot.cart.revision === view.snapshot.cart.revision,
        "budget unchanged",
      );
    };
    checkDenial(changed);
    const text = reply(changed).content;

    await expect(
      page.getByText(text, { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
    console.log("Checking cart control");
    const panel = page.locator(
      'aside[aria-label="Live cart and checkout"]:visible',
    );
    checkDenial(
      await turn(page, () =>
        button(panel, /^Increase /)
          .first()
          .click(),
      ),
    );

    await expect(
      panel.getByText(text, { exact: true }).first(),
    ).toBeInViewport();
    await inspect(page, "desktop-budget");
    await page.reload();
    await expect(page.getByText(text, { exact: true }).last()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await button(page, /View cart/i)
      .last()
      .click();
    const drawer = page.getByRole("dialog", {
      name: "Cart and checkout drawer",
    });
    checkDenial(
      await turn(page, () =>
        button(drawer, /^Increase /)
          .first()
          .click(),
      ),
    );
    await expect(
      drawer.getByText(text, { exact: true }).first(),
    ).toBeInViewport();
    await inspect(page, "mobile-budget");
    check(!(await orders(user)).length);
    console.log(
      "PASS A desktop, reload, mobile drawer, code budget, item, price paise, kept, excess paise",
      chosen.id,
      price,
      count,
      changed.rejection.overBudgetPaise,
    );
  } finally {
    await page.context().close();
  }
}
async function profileB(browser) {
  const user = await provision("Mumbai", "B");
  const page = await login(browser, user);
  try {
    const result = await turn(page, "What is the cheapest suitable option?");
    check(!!reply(result).recommendations?.length, "cheapest");
    await turn(page, "Add it");
    const changed = await turn(page, "Do kar do");
    check(changed.snapshot.cart.items[0]?.quantity === 2, "Hinglish");
    const preview = await turn(page, "Review my cart");
    check(preview.snapshot.approval === "confirm");
    for (const query of [
      "Where is my food?",
      "Cancel my order",
      "Mera order kahan hai?",
    ]) {
      const r = await turn(page, query);
      check(
        /no active order/i.test(reply(r).content) &&
          r.snapshot.cart.revision === changed.snapshot.cart.revision &&
          !r.snapshot.order,
        "no order",
      );
      await visible(page, reply(r).content);
    }
    await inspect(page, "no-order");
    const scope = await turn(page, "Suggest something spicy");
    await visible(page, reply(scope).content);
    await turn(page, () =>
      button(page, /Keep my cart/)
        .last()
        .click(),
    );
    const again = await turn(page, "checkout");
    check(
      again.snapshot.orderPreview?.totalPaise ===
        preview.snapshot.cart.totalPaise && !(await orders(user)).length,
    );
    console.log(
      "PASS B preview, no-order track/cancel, Hinglish and scoped discovery, no order placed",
    );
    // Transport failures cannot be made reliable by changing the database. Truncate one response in the browser.
    await page.route(
      "**/api/chat",
      (route) =>
        route.request().method() === "POST"
          ? route.fulfill({
              status: 200,
              contentType: "application/x-ndjson",
              body: '{"type":"text_delta","text":"partial"}\n',
            })
          : route.continue(),
      { times: 1 },
    );
    const box = page.locator("textarea:visible");
    await box.fill("Show me my cart");
    await box.press("Enter");
    await expect(page.getByText(/stream stopped/i).last()).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText(/stream stopped/i).last()).toBeVisible();
    console.log("PASS injected interrupted response with visible recovery");
  } finally {
    await page.context().close();
  }
}
async function guestToProfile(browser) {
  const page = await browser.newPage({ baseURL: origin });
  try {
    await page.goto("/preferences");
    await button(page, "Mumbai").click();
    await page.locator("#address").fill("Sample Lane 12");
    await page.getByRole("spinbutton").fill("450");
    await button(page, "Save preferences").click();
    await expect(page.getByText(/Saved for this tab/)).toBeVisible();
    const draft = () =>
      page.evaluate(() => sessionStorage.getItem("twiggy.guest"));
    const raw = await draft();
    check(raw);
    const admin = dev();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "signup",
      email: "twiggy-chat-" + crypto.randomUUID() + "@example.test",
      password: "Tg!9" + crypto.randomUUID(),
      options: { redirectTo: origin + "/auth/confirm" },
    });
    check(!error && data.user && data.properties.hashed_token);
    await page.goto(
      "/auth/confirm#token_hash=" +
        encodeURIComponent(data.properties.hashed_token),
    );
    await button(page, "Confirm and sign in").click();
    await page.waitForURL("**/profile");
    await expect(
      page.getByText(/Review this tab’s guest preferences/),
    ).toBeVisible();
    await expect(page.locator("#city")).toHaveValue("Mumbai");
    await expect(page.getByRole("spinbutton")).toHaveValue("450");
    const address = page.locator("#address");
    await expect(address).toHaveValue("Sample Lane 12");
    const untouched = await admin
      .from("profiles")
      .select("user_id")
      .eq("user_id", data.user.id);
    check(!untouched.error && !untouched.data.length);
    await address.fill("");
    await button(page, "Save profile").click();
    await expect(address).toBeFocused();
    check((await draft()) === raw);
    await address.fill("Reviewed Lane 24");
    await button(page, "Save profile").click();
    await expect(
      page.getByRole("link", { name: "Order with Genie" }),
    ).toBeVisible();
    await expect.poll(draft).toBeNull();
    await page.evaluate(
      (value) => sessionStorage.setItem("twiggy.guest", value),
      raw,
    );
    await page.reload();
    await expect(address).toHaveValue("Reviewed Lane 24");
    await page.goto("/");
    await page.waitForURL("**/order");
    await expect(page.locator("textarea:visible")).toBeVisible();
    console.log(
      "PASS draft review, no automatic write, invalid save retained draft, first save cleared draft, saved profile wins",
    );
  } finally {
    await page.context().close();
  }
}
export async function regressions(browser) {
  await guestToProfile(browser);
  await profileA(browser);
  await profileB(browser);
}
