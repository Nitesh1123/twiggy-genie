import { existsSync } from "node:fs";
import { root, verifyCatalog } from "./official.ts";
import { createClient } from "@supabase/supabase-js";
import { settings } from "../src/server/environment.ts";

export const tables = [
  "app_users",
  "profiles",
  "eval_identities",
  "eval_tokens",
  "restaurants",
  "menu_items",
  "carts",
  "cart_items",
  "orders",
  "order_items",
  "order_confirmations",
  "order_status_history",
];
export function database(role = "public") {
  const { browserAuth, privileged } = settings(process.env);
  const cfg = role === "service" ? privileged : browserAuth;
  if (!cfg) throw new Error("Missing database configuration");
  return createClient(cfg.url, cfg.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
async function verify() {
  const admin = database("service"),
    anon = database();
  let checked = 0;
  for (const table of tables) {
    const check = await admin
      .from(table)
      .select("created_at,updated_at")
      .limit(0);
    const anonymous = await anon.from(table).select("*").limit(0);
    const ok = !check.error && anonymous.error?.code === "42501";
    if (!ok) console.log(table, "FAILED", check.status, anonymous.status);
    else checked++;
  }
  console.log(
    "Readable by server, denied to anonymous:",
    checked,
    "of",
    tables.length,
  );
  if (checked !== tables.length) process.exitCode = 1;
  if (existsSync(root)) await verifyCatalog(admin);
}
if (import.meta.main)
  verify().catch(() => {
    console.error("Database verification unavailable.");
    process.exitCode = 1;
  });
