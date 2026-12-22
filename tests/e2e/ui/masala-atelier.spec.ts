import { expect, test } from "@playwright/test";

test.describe("Masala Atelier UI & audit regressions", () => {
  test("verifies guest preferences touch targets, zero overflow, non-overlapping hero, budget > ₹2,000, and dialog close at /preferences", async ({
    page,
  }) => {
    await page.goto("/preferences");

    // Zero horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Development preview fixtures must never leak onto production routes
    await expect(page.getByText(/Development preview fixture/i)).toHaveCount(0);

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

    // Dialog open, close button target >= 44px, and close action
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

  test("verifies public landing CTAs, guest preferences navigation, direct login return, browser back, and tab draft persistence", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(
      page.getByText("Example walkthrough · Illustrative only"),
    ).toBeVisible();
    await expect(page.getByText(/Development preview fixture/i)).toHaveCount(0);

    const startOrdering = page.getByRole("link", {
      name: "Start ordering",
      exact: true,
    });
    const explore = page.getByRole("link", {
      name: "Explore how it works",
      exact: true,
    });
    for (const cta of [startOrdering, explore]) {
      const box = await cta.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    await explore.click();
    await expect(page.locator("#how-it-works")).toBeVisible();

    // Start ordering -> /login -> Browser Back must restore landing DOM cleanly after hash click
    await startOrdering.click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goBack();
    await expect(page.locator("h1")).toContainText(/Hungry\? Just ask/i);

    // Navigate from landing to guest preferences and save a tab-local draft
    await page
      .getByRole("link", { name: "Try guardrails", exact: true })
      .click();
    await expect(page).toHaveURL(/\/preferences$/);
    await page.getByRole("button", { name: "Mumbai", exact: true }).click();
    await page.locator("#address").fill("Sample Road, 12");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByText(/Saved for this tab/i)).toBeVisible();

    // Navigate to login and return directly to /preferences with draft preserved
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole("link", { name: /Back to preferences/i }).click();
    await expect(page).toHaveURL(/\/preferences$/);
    await expect(page.locator("#city")).toHaveValue("Mumbai");
    await expect(page.locator("#address")).toHaveValue("Sample Road, 12");

    // Browser back returns to /login; brand wordmark returns to /
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole("link", { name: /Twiggy Genie/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("h1")).toContainText(/Hungry\? Just ask/i);
  });

  test("maintains zero overflow across 320px, 360px, 1366px, and 1920px viewports on / and /preferences", async ({
    page,
  }) => {
    for (const size of [
      { width: 320, height: 740 },
      { width: 360, height: 800 },
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(size);
      for (const route of ["/", "/preferences"]) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow).toBe(false);
      }
    }
  });

  test("renders branded login header, direct /preferences back link, and accessible password visibility toggle", async ({
    page,
  }) => {
    await page.goto("/login");

    const brandLink = page.getByRole("link", { name: /Twiggy Genie/i });
    await expect(brandLink).toBeVisible();
    await expect(brandLink).toHaveAttribute("href", "/");

    const backLink = page.getByRole("link", { name: /Back to preferences/i });
    await expect(backLink).toBeVisible();
    await expect(backLink).toHaveAttribute("href", "/preferences");
    const backBox = await backLink.boundingBox();
    expect(backBox).not.toBeNull();
    expect(backBox!.height).toBeGreaterThanOrEqual(44);

    const passwordInput = page.locator("#auth-password");
    await expect(passwordInput).toHaveAttribute("type", "password");
    await expect(
      page.getByRole("button", { name: "Show password" }),
    ).toBeVisible();

    await backLink.click();
    await expect(page).toHaveURL(/\/preferences$/);
  });
});
