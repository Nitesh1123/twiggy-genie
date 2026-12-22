import { test, expect } from "@playwright/test";
test("offers private recovery without revealing a sign-in credential", async ({
  page,
}) => {
  await page.goto("/login?confirmation=failed");
  await expect(page.getByText(/request a fresh/i)).toBeVisible();
  await expect(page.getByText(/do not share/i)).toBeVisible();
});
test("keeps chat and SSE private before sign-in", async ({ page, request }) => {
  await page.goto("/order");
  await expect(page).toHaveURL(/\/login/);
  for (const path of [
    "/api/chat",
    "/api/orders/00000000-0000-4000-8000-000000000000/events",
  ]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  expect(
    (
      await request.post("/api/chat", { data: { message: "show rice" } })
    ).status(),
  ).toBe(401);
});
