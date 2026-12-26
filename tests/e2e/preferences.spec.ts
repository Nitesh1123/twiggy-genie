import { test, expect } from "@playwright/test";

test("shows actual matching and exclusion reasons, handles keyboard and empty state", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 55));
  });
  await page.goto("/preferences");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("How it works").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button("How it works")).toBeFocused();
  await expect(page.getByText("Sample menu", { exact: true })).toBeVisible();
  await expect(button("Matches 3")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("preferences.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await button("Excluded 3").click();
  await expect(page.getByText("Lists peanuts")).toBeVisible();
  await expect(page.getByText("₹60 over budget")).toBeVisible();
  await button("Peanuts").click();
  await button("Matches 4").click();
  await expect(page.getByText("Peanut Hakka Noodles")).toBeVisible();
  await page.getByRole("radio", { name: "Vegetarian", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Jain" })).toBeChecked();
  await expect(button("Matches 1")).toBeVisible();
  await button("Gluten").click();
  await expect(page.getByText(/No matches/)).toBeVisible();
  await button("More").click();
  await expect(page.getByRole("button", { name: /tree nuts/i })).toBeVisible();
  await button("Reset").click();
  await page.getByRole("slider").focus();
  await page.keyboard.press("Home");
  await expect(page.getByRole("spinbutton")).toHaveValue("100");
  await expect(button("Matches 0")).toBeVisible();
  expect(errors).toEqual([]);
});
test("validates address, allows clearing optional address, saves for this tab, resets and handles unconfigured auth", async ({
  page,
}) => {
  await page.goto("/preferences");
  const save = page.getByRole("button", { name: "Save preferences" });
  await page.locator("#address").fill("123");
  await save.click();
  await expect(page.locator("form").getByRole("alert")).toContainText(
    "at least 5",
  );
  await expect(page.locator("#address")).toBeFocused();
  await page.locator("#address").fill("Sample Road, 12");
  await save.click();
  await expect(page.getByText(/Saved for this tab/)).toBeVisible();
  const other = await page.context().newPage();
  try {
    await other.goto("/preferences");
    await expect(other.locator("#address")).toHaveValue("");
  } finally {
    await other.close();
  }
  await page.reload();
  await expect(page.locator("#address")).toHaveValue("Sample Road, 12");
  await page.getByRole("button", { name: "Clear delivery address" }).click();
  await expect(page.locator("#address")).toHaveValue("");
  await save.click();
  await expect(page.getByText(/Saved for this tab/)).toBeVisible();
  await page.reload();
  await expect(page.locator("#address")).toHaveValue("");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator("#address")).toHaveValue("");
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByText(/Accounts are unavailable/)).toBeVisible();
  await page.getByText(/New to Twiggy/).click();
  await expect(
    page.getByRole("heading", { name: "Create account" }),
  ).toBeVisible();
  await page.goto("/profile?next=elsewhere");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);
});
test("HTTP liveness and fail-closed provisioning", async ({ request }) => {
  const live = await request.get("/api/health");
  expect(await live.json()).toEqual({ status: "ok" });
  for (const diet of ["veg", "invalid"]) {
    const response = await request.post("/api/eval/token", {
      data: { city: "Bengaluru", allergens: [], diet, budget: 500 },
    });
    expect(response.status()).toBe(diet === "veg" ? 503 : 400);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect((await response.json()).token).toBeUndefined();
  }
});
test("shows the pending state and rejects a missing email confirmation", async ({
  page,
}) => {
  await page.goto("/auth/confirm");
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/auth/confirm", async (route) => {
    if (route.request().method() === "POST") await gate;
    await route.continue();
  });
  await page.getByRole("button", { name: "Confirm and sign in" }).click();
  try {
    await expect(
      page.getByRole("button", { name: "Confirming…" }),
    ).toBeDisabled();
  } finally {
    resume();
  }
  await expect(page.getByText(/confirmation link is invalid/)).toBeVisible();
});
