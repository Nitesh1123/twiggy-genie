// Backwards-compatible entry for an already running rules-only development build on 3192.
// Prefer npm run test:order for the isolated runner with expiry verification.
import { chromium } from "@playwright/test";
import { dev } from "./order-identity.mjs";
import { scenarios } from "./order-scenarios.mjs";
dev();
const browser = await chromium.launch();
try {
  await scenarios(browser);
} catch {
  console.error(
    "Development order scenarios failed. Check the server, availability and environment.",
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
