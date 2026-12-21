// Run against a dedicated development project only. Leaves the two new accounts intact.
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
import { database } from "./verify-db.mjs";

const origin = "http://127.0.0.1:3000";
const credentials = () => ({
  email: "twiggy-" + randomUUID() + "@example.test",
  password: "Tg!9" + randomUUID(),
});
let stage = "startup";
function check(condition) {
  if (!condition) throw new Error("check failed");
}
async function run() {
  const admin = database("service");
  const personA = credentials(),
    personB = credentials();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL: origin });
    page.setDefaultTimeout(14000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const login = async (person) => {
      await page.getByLabel("Email address").fill(person.email);
      await page.getByLabel("Password").fill(person.password);
      await button("Sign in").click();
    };
    const logout = async () => {
      await button("Sign out").click();
      await page.waitForURL(origin + "/");
      await page.goto("/profile");
      await page.waitForURL("**/login");
    };
    const provision = async (person) => {
      const { data, error } = await admin.auth.admin.generateLink({
        type: "signup",
        ...person,
        options: { redirectTo: origin + "/auth/confirm" },
      });
      if (error) console.log("Signup link status", error.status);
      check(!error && data.user && data.properties.hashed_token);
      const redirect = data.properties.redirect_to;
      check(redirect && new URL(redirect).origin === origin);
      console.log("Signup link verified for local origin.");
      return data;
    };
    stage = "provider signup link A";
    const link = await provision(personA);
    const activate = await database().auth.verifyOtp({
      type: "email",
      token_hash: link.properties.hashed_token,
    });
    check(!activate.error);

    stage = "invalid password";
    await page.goto("/login");
    await login({ ...personA, password: randomUUID() });
    await page.getByText(/Sign-in failed/).waitFor();
    check(
      (await page.getByLabel("Email address").inputValue()) === personA.email,
    );
    await page.getByText(/New to Twiggy/).click();
    check(!(await page.getByText(/Sign-in failed/).isVisible()));
    await page.getByText(/Already registered/).click();
    stage = "valid password";
    await login(personA);
    await page.waitForURL("**/profile");
    await page.locator("#address").waitFor();
    console.log("Invalid password rejected and login succeeded.");
    stage = "profile creation";
    await page.locator("#address").fill("12 Development Street");
    await page.getByRole("radio", { name: "Jain" }).check();
    await page.locator("#budget").fill("425.50");
    await button("Save profile").click();
    await page.getByText("Profile saved.", { exact: true }).waitFor();
    await page.reload();
    await page.locator("#address").waitFor();
    check(
      (await page.locator("#address").inputValue()) === "12 Development Street",
    );
    check(await page.getByRole("radio", { name: "Jain" }).isChecked());
    stage = "profile update and reload";
    await page.locator("#address").fill("34 Development Street");
    await page.locator("#budget").fill("530");
    await button("Soy").click();
    await button("Save profile").click();
    await page.getByText("Profile saved.", { exact: true }).waitFor();
    await page.reload();
    await page.locator("#address").waitFor();
    check(
      (await page.locator("#address").inputValue()) === "34 Development Street",
    );
    check((await page.locator("#budget").inputValue()) === "530");
    check((await button("Soy").getAttribute("aria-pressed")) === "true");
    stage = "logout and redirect";
    await logout();
    console.log(
      "Profile created and edited, session restored on reload, logout protected the profile.",
    );
    stage = "provider signup link B";
    const second = await provision(personB);
    stage = "browser email confirmation";
    // Set the fragment in memory so no request path or browser report carries the OTP.
    await page.goto(
      "/auth/confirm#token_hash=" +
        encodeURIComponent(second.properties.hashed_token),
    );
    await page.waitForLoadState("networkidle");
    check(await page.evaluate(() => location.hash.startsWith("#token_hash=")));
    stage = "email confirmation exchange";
    await button("Confirm and sign in").click();
    await page.waitForURL(
      (url) => url.pathname === "/profile" || url.pathname === "/login",
    );
    check(new URL(page.url()).pathname === "/profile");
    stage = "fresh session and second logout";
    await page.locator("#address").waitFor();
    check((await page.locator("#address").inputValue()) === "");
    await logout();
    console.log(
      "Real provider-generated signup link confirmed through server action. Second onboarding empty.",
    );
    stage = "ordinary user sessions";
    const a = database(),
      b = database();
    const A = await a.auth.signInWithPassword(personA);
    const B = await b.auth.signInWithPassword(personB);
    check(A.data.user && B.data.user && A.data.user.id !== B.data.user.id);
    const aid = A.data.user.id,
      bid = B.data.user.id;
    stage = "session refresh";
    const refreshed = await a.auth.refreshSession();
    check(
      !refreshed.error &&
        refreshed.data.user?.id === aid &&
        refreshed.data.session?.refresh_token !== A.data.session.refresh_token,
    );
    stage = "own profile B";
    const insert = await b
      .from("profiles")
      .insert({
        user_id: bid,
        address: "56 Development Street",
        city: "Pune",
        budget_paise: 25000,
        diet: "eggetarian",
        allergens: ["milk"],
      });
    check(!insert.error);
    const read = async (c, id) =>
      c
        .from("profiles")
        .select("user_id,diet,address,budget_paise,city,allergens")
        .eq("user_id", id)
        .single();
    stage = "owner isolation";
    const own = await read(a, aid);
    check(
      !own.error &&
        own.data.address === "34 Development Street" &&
        own.data.diet === "jain" &&
        own.data.budget_paise === 53000 &&
        own.data.allergens.includes("soy") &&
        own.data.allergens.includes("peanuts"),
    );
    for (const [client, id] of [
      [a, bid],
      [b, aid],
    ]) {
      const rows = await client
        .from("profiles")
        .select("user_id")
        .eq("user_id", id);
      check(!rows.error && rows.data.length === 0);
      const update = await client
        .from("profiles")
        .update({ city: "Forbidden" })
        .eq("user_id", id)
        .select("user_id");
      check(!update.error && update.data.length === 0);
      for (const table of [
        "eval_tokens",
        "eval_identities",
        "app_users",
        "order_confirmations",
      ]) {
        const attempt = await client.from(table).select("*").limit(0);
        check(attempt.error?.code === "42501");
      }
    }
    stage = "ownership forgery";
    const spoof = await a
      .from("profiles")
      .update({ user_id: bid })
      .eq("user_id", aid);
    check(spoof.error?.code === "42501");
    const ownB = await read(b, bid);
    check(
      ownB.data?.city === "Pune" &&
        ownB.data.address === "56 Development Street",
    );
    check((await read(a, aid)).data?.city === "Bengaluru");
    stage = "anonymous access";
    check(
      (await database().from("profiles").select("user_id").limit(0)).error
        ?.code === "42501",
    );
    console.log(
      "Two ordinary accounts verified own reads, refresh, cross-user read and update denial, ownership rejection and restricted tables.",
    );
    await Promise.all([a.auth.signOut(), b.auth.signOut()]);
  } finally {
    await browser.close();
  }
}
run().catch(() => {
  console.error("Live auth failed at", stage);
  process.exitCode = 1;
});
