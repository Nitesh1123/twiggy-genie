import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { resolvePrincipal } from "./principal";

export async function sessionClient(writable = false) {
  return createClient(await cookies(), writable);
}
export async function currentAccount(writable = false) {
  const client = await sessionClient(writable);
  if (!client) return null;
  const principal = await resolvePrincipal({ via: "web", client });
  return principal ? { client, userId: principal.userId } : null;
}
