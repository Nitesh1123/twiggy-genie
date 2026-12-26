import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { localCustomers } from "../support/local-customer.mjs";

// A separate loopback instance uses real Next handlers and a disposable local
// customer database. The normal browser project keeps its unauthenticated app.
test("manage private conversations across refresh and sign out", async ({
  page,
}, info) => {
  test.setTimeout(100000);
  const fixture = await localCustomers();
  const origin = "http://127.0.0.1:3185";
  const app = spawn(
    process.execPath,
    [
      resolve("node_modules/next/dist/bin/next"),
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      "3185",
    ],
    {
      windowsHide: true,
      stdio: ["ignore", "pipe", "inherit"],
      env: {
        ...process.env,
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_PUBLIC_SUPABASE_URL: fixture.url,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
          "sb_publishable_local_fixture_only",
        SUPABASE_SECRET_KEY: "sb_secret_local_fixture_only",
        TWIGGY_AI_ENABLED: "false",
        TWIGGY_AI_DAILY_CALLS: "0",
        TWIGGY_PUBLIC_ORIGIN: "",
        GEMINI_API_KEY: "",
        GEMINI_API_KEY_2: "",
        SHOW_SAMPLE_MENU: "false",
      },
    },
  );
  try {
    let ready = false;
    app.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("Ready in")) ready = true;
    });
    await expect.poll(() => ready, { timeout: 20000 }).toBe(true);
    await page
      .context()
      .route("**/*", (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort(),
      );
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const history = button("Chat history");
    const openHistory = async () => {
      await history.click();
      await expect(
        page.getByRole("dialog", { name: "Chat history" }),
      ).toBeVisible();
      await expect(page.getByText("Loading chats…")).toHaveCount(0);
    };
    const box = page.getByRole("textbox", { name: "Message Twiggy Genie" });
    async function login(index: number) {
      await page.goto(origin + "/order");
      await expect(page).toHaveURL(/\/login/);
      await page
        .locator('input[name="email"]')
        .fill(fixture.users[index].email);
      await page.locator('input[name="password"]').fill(fixture.password);
      await page.locator('button[type="submit"]').click();
      await expect(history).toBeEnabled({ timeout: 12000 });
    }
    const send = async (message: string) => {
      await box.fill(message);
      const sent = page.waitForResponse(
        (r) =>
          r.url() === origin + "/api/chat" && r.request().method() === "POST",
      );
      await button("Send message").click();
      const stream = await (await sent).text();
      const event = JSON.parse(stream.trim().split("\n").at(-1)!);
      expect(event.type).toBe("snapshot");
      expect(event.usage.calls).toBe(0);
      await expect(history).toBeEnabled();
    };
    for (const [index, budget, allergen] of [
      [1, 34000, "peanuts"],
      [2, 91000, "soy"],
    ] as const) {
      await fixture.db.query(
        "update profiles set budget_paise=$1, allergens=array[$2::text] where user_id=$3",
        [budget, allergen, fixture.users[index].id],
      );
    }
    await login(1);
    if (info.project.name === "tablet") {
      await page.evaluate(() => document.fonts.ready);
      for (const width of [640, 768, 820, 1024]) {
        await page.setViewportSize({ width, height: 1180 });
        const header = page.locator("header").first();
        await expect(
          header.getByRole("link", { name: "Order", exact: true }),
        ).toBeVisible();
        const collisions = await header.evaluate((el) => {
          const boxes = Array.from(el.querySelectorAll("a,button"))
            .map((control) => control.getBoundingClientRect())
            .filter((r) => r.width);
          return boxes.some(
            (a, i) =>
              a.left < 0 ||
              a.right > innerWidth ||
              boxes
                .slice(i + 1)
                .some(
                  (b) =>
                    a.left < b.right &&
                    b.left < a.right &&
                    a.top < b.bottom &&
                    b.top < a.bottom,
                ),
          );
        });
        expect.soft(collisions, "Header at " + width).toBe(false);
        if (width === 768)
          await header.screenshot({ path: info.outputPath("header768.png") });
      }
      await page.setViewportSize({ width: 820, height: 1180 });
    }
    await openHistory();
    await expect(page.getByText(/Your chats will appear/)).toBeVisible();
    await page.keyboard.press("Escape");
    const fresh = button("New Chat");
    const first = "Find jeera rice";
    const second = "Find plain dosa";
    await send(first);
    await expect(page.getByText(first, { exact: true }).first()).toBeVisible();
    await box.fill("Unsent draft");
    await page.screenshot({ path: info.outputPath("chat.png") });
    await fresh.click();
    await expect(page.getByText(first, { exact: true })).toHaveCount(0);
    await expect(box).toHaveValue("");
    await expect(history).toBeEnabled();
    await send(second);
    await page.reload();
    await expect(page.getByText(second, { exact: true }).first()).toBeVisible();
    await openHistory();
    await expect(page.locator("dialog time")).toHaveCount(2);
    await expect(page.locator("dialog time").first()).toContainText("IST");
    await expect(page.locator("dialog time").first()).toHaveText(
      new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(
        new Date(
          (await page.locator("dialog time").first().getAttribute("datetime"))!,
        ),
      ) + " IST",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("history.png") });
    await page.getByRole("dialog").getByText(first, { exact: true }).click();
    await expect(page.getByText(first, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(second, { exact: true })).toHaveCount(0);
    await openHistory();
    await button("Delete " + second).click();
    await expect(button("Cancel")).toBeFocused();
    await button("Cancel").click();
    await expect(page.locator("dialog time")).toHaveCount(2);
    await button("Delete " + second).click();
    await button("Delete chat").click();
    await expect(history).toBeEnabled();
    await openHistory();
    await expect(page.locator("dialog time")).toHaveCount(1);
    await page.keyboard.press("Escape");
    const other = await page.context().newPage();
    const firstRead = other.waitForRequest(origin + "/api/chat");
    await other.goto(origin + "/order");
    const scope = (await firstRead).headers()["x-twiggy-workspace"];
    expect(scope).toBeTruthy();
    const otherBody = other.locator("body");
    const otherBox = other.getByRole("textbox", {
      name: "Message Twiggy Genie",
    });
    await expect(otherBody).toContainText(first);
    await expect(otherBody).toContainText(/peanut/i);
    await expect(otherBody).toContainText("₹340");
    await otherBox.fill("Private unsent draft");
    // A failed focus check must hide the stale account, but retrying under
    // the same session must preserve the unsent message.
    await other.route("**/api/chat", (route) => route.abort(), { times: 1 });
    await other.evaluate(() => window.dispatchEvent(new Event("focus")));
    const retry = other.getByRole("button", { name: "Retry", exact: true });
    await expect(retry).toBeVisible();
    await expect(otherBox).not.toBeVisible();
    await expect(
      other.getByText(first, { exact: true }).first(),
    ).not.toBeVisible();
    await retry.click();
    await expect(otherBox).toHaveValue("Private unsent draft");
    await expect(otherBox).toBeVisible();
    await page.bringToFront();
    await button("Sign out").click();
    await expect(page).toHaveURL(origin + "/");
    await login(2);
    await openHistory();
    await expect(page.getByText(/Your chats will appear/)).toBeVisible();
    await page.keyboard.press("Escape");
    await send(second);
    const stale = await page.request.get(origin + "/api/chat", {
      headers: { "x-twiggy-workspace": scope },
    });
    expect(stale.status()).toBe(412);
    expect(await stale.json()).toEqual({ error: { code: "account_changed" } });
    await other.bringToFront();
    await other.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(otherBody).toContainText(second);
    await expect(otherBody).toContainText(/soy/i);
    await expect(otherBody).toContainText("₹910");
    await expect(otherBody).not.toContainText(/peanut|₹340|Find jeera rice/i);
    await expect(otherBox).toHaveValue("");
    await page.bringToFront();
    await button("Sign out").click();
    await expect(page).toHaveURL(origin + "/");
    await other.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(other).toHaveURL(/\/login/);
    await expect(otherBody).not.toContainText(/₹910|Find plain dosa/i);
    await other.close();
    await login(1);
    await expect(page.getByText(first, { exact: true }).first()).toBeVisible();
    await openHistory();
    await button("Clear all chats").click();
    await expect(
      page.getByRole("dialog", { name: "Clear all chats?" }),
    ).toBeVisible();
    await button("Clear all chats").click();
    await expect(page.getByText(first, { exact: true })).toHaveCount(0);
    await expect(history).toBeEnabled();
    await page.reload();
    await openHistory();
    await expect(page.getByText(/Your chats will appear/)).toBeVisible();
  } finally {
    if (app.exitCode === null) {
      const exited = once(app, "exit");
      app.kill();
      await exited;
    }
    await fixture.close();
  }
});
