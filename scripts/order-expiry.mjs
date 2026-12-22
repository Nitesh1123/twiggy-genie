// Real expiry test. Do not rewrite any database timestamps or use a production time override.
import { setTimeout as wait } from "node:timers/promises";
import {
  check,
  turn,
  button,
  login,
  orders,
  provision,
  availableCity,
  approve,
  submit,
} from "./order-identity.mjs";
export async function expiry(browser) {
  const person = await provision(await availableCity(), "Expiry");
  const page = await login(browser, person);
  try {
    await turn(page, "What is the cheapest suitable option?");
    await turn(page, () => button(page, "Add to cart").first().click());
    const { snapshot: view } = await turn(page, () =>
      button(page, "Review order summary").click(),
    );
    const payload = approve(view);
    const ms = Date.parse(view.orderPreview.expiresAtIso) - Date.now();
    check(ms > 0 && ms <= 310000, "preview interval");
    console.log(
      "Live five-minute expiry started. Initial database order count",
      (await orders(person)).length,
    );
    await wait(ms + 1400);
    await button(page, /Preview expired/).waitFor();
    const denied = await submit(page, payload);
    check(
      denied.code === "confirmation_expired" &&
        (await orders(person)).length === 0,
      "expired confirmation",
    );
    console.log(
      "PASS expired preview, real TTL, browser countdown, stale nonce denied and zero persisted orders",
    );
  } finally {
    await page.close();
  }
}
