import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { database } from "./verify-db.mjs";

export async function smoke(send, inspect) {
  const tokens = new Set(),
    subjects = new Set();
  const example = {
    diet: "veg",
    allergens: ["peanuts"],
    city: "Bengaluru",
    budget: 500,
  };
  for (const diet of ["veg", "jain", "eggetarian", "nonveg", "veg"]) {
    const profile = { ...example, diet };
    const response = await send(profile);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(
      response.status,
      200,
      "Expected a configured evaluation database",
    );
    const body = await response.json();
    assert.ok(
      Object.keys(body).length === 1 && /^tg_[\w-]{43}$/.test(body.token),
      "Unexpected response shape",
    );
    tokens.add(body.token);
    if (inspect) subjects.add(await inspect(body.token, profile));
  }
  assert.equal(tokens.size, 5, "Repeated credentials");
  if (inspect) assert.equal(subjects.size, 5, "Repeated users");
  for (const payload of [
    { ...example, diet: "invalid" },
    { ...example, budget: -1 },
    { ...example, admin: true },
    "{",
  ]) {
    const response = await send(payload);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.ok(
      !body.token &&
        body.error?.code ===
          (typeof payload === "string" ? "invalid_json" : "invalid_profile"),
    );
  }
}
async function run() {
  const endpoint = new URL(
    "/api/eval/token",
    process.env.BASE_URL ?? "http://127.0.0.1:3000",
  );
  const db = process.env.SUPABASE_SECRET_KEY ? database("service") : null;
  const inspect = async (token, profile) => {
    const digest = createHash("sha256").update(token).digest("hex");
    const { data } = await db
      .from("eval_tokens")
      .select("user_id,revoked_at,expires_at")
      .eq("digest", digest)
      .single();
    assert.ok(
      data && !data.revoked_at && Date.parse(data.expires_at) > Date.now(),
    );
    const { data: user } = await db
      .from("app_users")
      .select("kind,auth_id")
      .eq("id", data.user_id)
      .single();
    assert.ok(user?.kind === "eval" && user.auth_id === null);
    const { data: p } = await db
      .from("profiles")
      .select("diet,allergens,city,address,budget_paise")
      .eq("user_id", data.user_id)
      .single();
    assert.ok(
      p?.diet === profile.diet &&
        p.city === profile.city &&
        p.address === null &&
        p.budget_paise === 50000 &&
        p.allergens.length === 1 &&
        p.allergens[0] === "peanuts",
    );
    return data.user_id;
  };
  await smoke(
    (profile) =>
      fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: typeof profile === "string" ? profile : JSON.stringify(profile),
        redirect: "error",
      }),
    db ? inspect : undefined,
  );
  console.log(
    "Four diets, five unique credentials, four rejected inputs.",
    db
      ? "Five isolated evaluator profiles verified."
      : "Database inspection skipped.",
  );
}
if (import.meta.main)
  run().catch(() => {
    console.error(
      "Evaluation smoke failed. Check the server, database and environment.",
    );
    process.exitCode = 1;
  });
