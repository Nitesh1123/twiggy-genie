import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluationPrincipal } from "./evaluation";

type Source =
  | { via: "web"; client: SupabaseClient }
  | { via: "bearer"; authorization: string | null };

// The transport selects exactly one method. A rejected bearer must never
// silently become a browser session on the same request.
export async function resolvePrincipal(source: Source) {
  if (source.via === "bearer") return evaluationPrincipal(source.authorization);
  const { data, error } = await source.client.auth.getClaims();
  const sub = data?.claims.sub;
  if (error || !sub || data?.claims.role !== "authenticated") return null;
  return { userId: sub, kind: "customer" as const };
}
