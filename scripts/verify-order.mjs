// Explicit development-only Playwright runner. The application has no test routes.
import { createServer } from "node:http";
import { once } from "node:events";
import { chromium } from "@playwright/test";
import { origin, dev } from "./order-identity.mjs";
import { expiry } from "./order-expiry.mjs";
process.env.BASE_URL = origin;
process.env.NODE_ENV = "production";
process.env.TWIGGY_AI_ENABLED = "false";
process.env.TWIGGY_AI_DAILY_CALLS = "0";
process.env.GEMINI_API_KEY = "";
process.env.GEMINI_API_KEY_2 = "";
dev();
const next = (await import("next")).default;
const port = Number(new URL(origin).port);
const app = next({ dev: false, hostname: "127.0.0.1", port });
await app.prepare();
const server = createServer(app.getRequestHandler());
server.listen(port, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch();
try {
  const mode = process.argv[2] ?? "--all";
  if (mode === "--regressions")
    await (await import("./order-regressions.mjs")).regressions(browser);
  else if (mode === "--expiry") await expiry(browser);
  else {
    const { scenarios } = await import("./order-scenarios.mjs");
    if (mode === "--all") {
      const results = await Promise.allSettled([
        expiry(browser),
        scenarios(browser),
      ]);
      for (const result of results)
        if (result.status === "rejected") throw result.reason;
    } else if (mode === "--scenarios") await scenarios(browser);
    else throw Error("unsupported mode");
  }
} catch (e) {
  if (e.message === "no_open_venue")
    console.error(
      "BLOCKED no suitable open restaurant. Re-run in an Asia/Kolkata operating window.",
    );
  else
    console.error(
      "Development verification failed",
      e.name,
      e.stack
        ?.split("\n")
        .filter((x) => /scripts[\\/][a-z-]+\.mjs:\d+/.test(x))
        .slice(0, 3)
        .join("\n"),
    );
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  server.closeAllConnections();
  await app.close();
}
