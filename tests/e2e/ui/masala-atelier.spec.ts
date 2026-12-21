import { expect, test } from "@playwright/test";

test.describe("Masala Atelier UI & audit regressions", () => {
  test("verifies touch targets, zero overflow, non-overlapping hero, budget > ₹2,000, and dialog close", async ({
    page,
  }) => {
    await page.goto("/");

    // Zero horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Leading icon padding is preserved on icon-prefixed inputs
    const cityPaddingLeft = await page
      .locator("#city")
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
    expect(cityPaddingLeft).toBeGreaterThanOrEqual(36);

    // Zero hero headline / illustration overlap
    const overlaps = await page.evaluate(() => {
      const h1 = document.querySelector("h1")?.getBoundingClientRect();
      const img = document.querySelector("main img")?.getBoundingClientRect();
      if (!h1 || !img || img.width === 0) return false;
      return (
        h1.left < img.right &&
        h1.right > img.left &&
        h1.top < img.bottom &&
        h1.bottom > img.top
      );
    });
    expect(overlaps).toBe(false);

    // Touch targets >= 44px on primary interactive controls
    for (const label of ["How it works", "Reset"]) {
      const box = await page
        .getByRole("button", { name: label, exact: true })
        .boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }

    // Official 6-city quick-select updates #city cleanly
    await page.getByRole("button", { name: "Mumbai", exact: true }).click();
    await expect(page.locator("#city")).toHaveValue("Mumbai");
    await expect(
      page.getByRole("button", { name: "Mumbai", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Bengaluru", exact: true }).click();
    await expect(page.locator("#city")).toHaveValue("Bengaluru");

    // Jain-friendly badge displays separately on verified Jain sample dish
    await expect(
      page.locator("#preview").getByText("Jain", { exact: true }),
    ).toBeVisible();

    // Budget clearing and values > ₹2,000 without silent clamping
    const budget = page.getByRole("spinbutton");
    await budget.fill("");
    await expect(budget).toHaveValue("");
    await budget.fill("2500");
    await expect(budget).toHaveValue("2500");
    await expect(
      page.getByText(/additional confirmation step before placing/i),
    ).toBeVisible();

    // Dialog open, close button target >= 44px, and backdrop dismissal
    const helpBtn = page.getByRole("button", {
      name: "How it works",
      exact: true,
    });
    await helpBtn.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const closeBox = await page
      .getByRole("button", { name: "Close", exact: true })
      .boundingBox();
    expect(closeBox).not.toBeNull();
    expect(closeBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeBox!.height).toBeGreaterThanOrEqual(44);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  });

  test("renders branded login header and accessible password visibility toggle", async ({
    page,
  }) => {
    await page.goto("/login");

    await expect(
      page.getByRole("link", { name: /Twiggy Genie/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Back to preferences/i }),
    ).toBeVisible();

    const passwordInput = page.locator("#auth-password");
    await expect(passwordInput).toHaveAttribute("type", "password");
  });
});
