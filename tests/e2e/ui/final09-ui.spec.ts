import { expect, test } from "@playwright/test";

test("confirmation recovery sits inside the branded sign-in layout", async ({
  page,
}) => {
  await page.goto("/login?confirmation=failed");
  const header = page.getByRole("banner");
  const help = page.getByText(/request a fresh link/i);
  await expect(help).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    /invalid or expired/i,
  );
  await expect(page.getByText(/launcher|sample account/i)).toHaveCount(0);
  const [h, b] = [await header.boundingBox(), await help.boundingBox()];
  expect(h && b && h.y < b.y).toBeTruthy();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("mobile preference chips meet 44px targets", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "mobile-only target size");
  await page.goto("/preferences");
  for (const name of ["Bengaluru", "Mumbai", "Pune", "₹250", "₹2,500"]) {
    const box = await page
      .getByRole("button", { name, exact: true })
      .first()
      .boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test("unknown routes show a branded 404 with recovery", async ({ page }) => {
  const res = await page.goto("/definitely-missing-final09");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Return home" }).focus();
  await expect(page.getByRole("link", { name: "Return home" })).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Return home" }).click();
  await expect(page).toHaveURL(/\/$/);
});
