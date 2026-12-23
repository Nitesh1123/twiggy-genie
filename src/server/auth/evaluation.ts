import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { privileged } from "@/server/config";
import { paise, type Preferences } from "@/lib/preferences";

function evalDatabase() {
  if (!privileged) return null;
  return createClient(privileged.url, privileged.key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function issueToken(profile: Preferences) {
  const db = evalDatabase();
  if (!db) return null;
  const token = "tg_" + randomBytes(32).toString("base64url");
  const { data, error } = await db.rpc("issue_eval", {
    p_diet: profile.diet,
    p_city: profile.city,
    p_budget: paise(profile.budget),
    p_allergens: profile.allergens,
    p_digest: digest(token),
  });
  if (error) return null;
  if (data === null) return false; // SQL admission limit. No account was created.
  return typeof data === "string" && data.length > 0 ? token : null;
}

// For the future /mcp transport. No role or subject comes from the caller.
export async function evaluationPrincipal(header: string | null) {
  const match = header?.match(/^Bearer (tg_[a-z0-9_-]{43})$/i);
  if (!match) return null;
  const db = evalDatabase();
  if (!db) return null;
  const { data, error } = await db
    .from("eval_tokens")
    .select("user_id")
    .eq("digest", digest(match[1]))
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return error || !data
    ? null
    : { userId: data.user_id as string, kind: "eval" as const };
}
