// Development browser tests only. Never store provider links, auth state or raw responses.
import { database } from "./verify-db.mjs";
export const origin =
  process.argv[2] === "--expiry"
    ? "http://127.0.0.1:3193"
    : "http://127.0.0.1:3192";
export function check(ok, message = "check failed") {
  if (!ok) throw Error(message);
}
export function dev() {
  check(
    process.env.BASE_URL === origin &&
      process.env.TWIGGY_AI_ENABLED === "false" &&
      new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname ===
        "bmpvdpypivtzwndzoqxc.supabase.co",
    "wrong development target",
  );
  return database("service");
}
export async function availableCity() {
  const admin = dev();
  const { data, error } = await admin
    .from("restaurants")
    .select("city,opens,closes")
    .eq("is_open", true);
  check(!error);
  const local = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Kolkata",
  });
  const now = Date.now();
  const hours = new Map(data.map((r) => [r.opens + "-" + r.closes, r]));
  for (const { opens, closes, city } of hours.values()) {
    const open = await Promise.all(
      [now, now + 10 * 60000].map((ms) =>
        admin.rpc("commerce_open", { opens, closes, t: local.format(ms) }),
      ),
    );
    if (open.every((x) => x.data === true)) return city;
  }
  throw Error("no_open_venue");
}
export async function provision(
  city,
  label = "A",
  { allergens = ["peanuts"], budgetPaise = 500000 } = {},
) {
  const admin = dev(),
    email = "twiggy-chat-" + crypto.randomUUID() + "@example.test",
    password = "Tg!9" + crypto.randomUUID();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "signup",
    email,
    password,
    options: { redirectTo: "http://127.0.0.1:3000/auth/confirm" },
  });
  check(!error && data.user && data.properties.hashed_token, "provider link");
  const client = database();
  check(
    !(
      await client.auth.verifyOtp({
        type: "email",
        token_hash: data.properties.hashed_token,
      })
    ).error,
    "activate",
  );
  const address = "1 Synthetic Test Street " + label;
  const user_id = data.user.id;
  check(
    !(
      await client.from("profiles").insert({
        user_id,
        address,
        city,
        diet: "veg",
        allergens,
        budget_paise: budgetPaise,
      })
    ).error,
    "profile",
  );
  const state = await admin.rpc("commerce_read", { uid: user_id });
  check(!state.error && state.data.places.some((r) => r.open), "no_open_venue");
  return {
    user_id,
    address,
    city,
    email,
    password,
    places: state.data.places.filter((r) => r.open),
    dishes: state.data.dishes,
  };
}
export async function login(browser, person) {
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 960 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(24000);
  await page.goto("/order");
  await page.waitForURL("**/login");
  await page.getByLabel("Email address").fill(person.email);
  await page.locator("input[type=password]").fill(person.password);
  await page.locator("button[type=submit]").click();
  await page.waitForURL("**/profile");
  await page.getByRole("link", { name: "Order with Genie" }).click();
  await page.waitForURL("**/order");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("textarea")].some((e) => !e.disabled),
  );
  return page;
}
export async function orders(user) {
  const { data, error } = await dev()
    .from("orders")
    .select("id,status,total_paise,confirmation_id")
    .eq("user_id", user.user_id);
  check(!error);
  return data;
}
export const button = (page, name) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
export async function turn(page, action, error) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === origin + "/api/chat" && r.request().method() === "POST",
    ),
    typeof action === "string"
      ? (async () => {
          const box = page.locator("textarea:visible");
          await box.fill(action);
          await box.press("Enter");
        })()
      : action(),
  ]);
  check(
    response.ok() && response.headers()["content-type"].includes("ndjson"),
    "HTTP " + response.status(),
  );
  const raw = await response.text();
  check(
    !/Synthetic Test Street|sb_secret_|Bearer |systemInstruction|private reasoning/i.test(
      raw,
    ),
    "sensitive stream",
  );
  const events = raw
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const end = events.at(-1);
  if (error) {
    check(end.type === "error" && end.code === error, "expected " + error);
    return end;
  }
  check(
    end.type === "snapshot" && end.usage.calls === 0,
    "snapshot " + (end.code ?? "missing"),
  );
  const steps = events.filter((e) => e.type === "tool_step");
  check(
    steps.length &&
      steps.every((e) =>
        Object.keys(e.step).every((k) =>
          ["id", "toolName", "label", "status", "durationMs"].includes(k),
        ),
      ),
    "trace fields",
  );
  const text = events
    .filter((e) => e.type === "text_delta")
    .map((e) => e.text)
    .join("");
  check(text && text === end.snapshot.turns.at(-1).content, "stream content");
  return end;
}
export function approve(view) {
  return {
    requestId: crypto.randomUUID(),
    message: "Confirm order",
    conversationId: view.conversationId,
    revision: view.cart.revision,
    action: { type: "approve", nonce: view.orderPreview.confirmationId },
  };
}
export async function submit(page, body) {
  const res = await page.request.post("/api/chat", { data: body });
  const raw = await res.text();
  if (res.status() === 200) return JSON.parse(raw.trim().split("\n").at(-1));
  return { type: "error", code: JSON.parse(raw).error.code };
}
