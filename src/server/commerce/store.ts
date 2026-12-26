import "server-only";
import { createClient } from "@supabase/supabase-js";
import { privileged } from "@/server/config";
import { z } from "zod";
import { dietSchema, type Diet } from "@/lib/preferences";
import { codes, inputs, type Code } from "@/lib/commerce";

export class Rejection extends Error {
  constructor(public code: Code) {
    super(code);
  }
}
export function reject(code: Code): never {
  throw new Rejection(code);
}
function serviceClient() {
  if (!privileged) return reject("unavailable");
  return createClient(privileged.url, privileged.key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
// Only the validated principal supplies uid. Status and every mutation still go through MCP.
export async function recentOrderIds(uid: string, history = false) {
  const owned = serviceClient().from("orders").select("id").eq("user_id", uid);
  const { data, error } = await (
    history ? owned : owned.not("status", "in", "(DELIVERED,CANCELLED)")
  )
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) return reject("unavailable");
  return z
    .array(z.object({ id: z.uuid() }))
    .max(5)
    .parse(data)
    .map((x) => x.id);
}
// commerce_read intentionally omits kitchens outside the active city. Look up
// labels only for missing IDs from the owner's validated delivery history.
export async function pastKitchens(ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await serviceClient()
    .from("menu_items")
    .select("id,restaurant_id,restaurants(name,city,cuisine)")
    .in("id", ids);
  if (error) reject("unavailable");
  return z
    .array(
      z.object({
        id: z.string(),
        restaurant_id: z.string(),
        restaurants: z.object({
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
        }),
      }),
    )
    .parse(data);
}
export async function rpc(
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const db = serviceClient();
  const request = db.rpc(name, args);
  const { data, error } = await (signal
    ? request.abortSignal(signal)
    : request);
  if (error) reject("unavailable");
  const failure = codes.safeParse(data?.error);
  if (failure.success) reject(failure.data);
  return data as unknown;
}
const version = { updated_at: z.string() };
const positive = z.int().positive();
export const snapshot = z.object({
  profile: z
    .object({
      ...version,
      city: z.string(),
      diet: dietSchema,
      allergens: z.array(z.string()),
      budget_paise: positive,
    })
    .nullable(),
  revision: z.int().nonnegative(),
  constraints: inputs.preview.omit({ revision: true }),
  lines: z.array(
    z.object({
      item_id: z.string(),
      quantity: positive,
      quoted_paise: positive.nullable(),
    }),
  ),
  places: z.array(
    z.object({
      ...version,
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      price_band: z.int().min(1).max(4).nullable(),
      rating: z.number().nullable(),
      latitude: z.number(),
      longitude: z.number(),
      open: z.boolean(),
    }),
  ),
  dishes: z.array(
    z.object({
      ...version,
      id: z.string(),
      restaurant_id: z.string(),
      name: z.string(),
      price_paise: positive,
      kind: z.enum(["veg", "egg", "meat"]).nullable(),
      jain: z.boolean().nullable(),
      allergens: z.array(z.string()).nullable(),
      prep_minutes: positive,
      spice_level: z.int().min(0).max(5),
      rating: z.number().nullable(),
    }),
  ),
});
export async function read(uid: string) {
  const state = snapshot.parse(await rpc("commerce_read", { uid }));
  if (!state.profile) return reject("profile_required");
  return { ...state, profile: state.profile };
}
// Server-only write path for validated customer profile updates when clearing
// an optional address to SQL NULL (profiles.address CHECK allows NULL).
export async function saveCustomerProfile(
  uid: string,
  profile: {
    city: string;
    address: string | null;
    diet: Diet;
    allergens: string[];
    budget_paise: number;
  },
) {
  const userId = z.uuid().parse(uid);
  const db = serviceClient();
  const { data: customer, error: ownerError } = await db
    .from("app_users")
    .select("id")
    .eq("id", userId)
    .eq("auth_id", userId)
    .eq("kind", "customer")
    .maybeSingle();
  if (ownerError) reject("unavailable");
  if (!customer) reject("forbidden");
  const { error } = await db
    .from("profiles")
    .upsert({ ...profile, user_id: userId });
  if (error) reject("unavailable");
}
// Best-effort clear of stale conversational budget limits after a profile
// budget edit, honoring active thread leases via public.commerce_chat.
export async function clearStaleThreadBudget(uid: string) {
  if (!privileged) return;
  const current = (await rpc("commerce_chat", {
    uid,
    cmd: "read",
    rid: null,
    thread: null,
    payload: {},
  })) as { state?: { criteria?: Record<string, unknown> }; failure?: string };
  const criteria = current.state?.criteria;
  if (
    current.failure ||
    !criteria ||
    (criteria.budgetPaise === undefined &&
      criteria.maxPricePaise === undefined &&
      criteria.profileBudgetPaise === undefined)
  )
    return;
  const rid = crypto.randomUUID();
  const lease = (await rpc("commerce_chat", {
    uid,
    cmd: "begin",
    rid,
    thread: null,
    payload: {},
  })) as { state?: Record<string, unknown>; failure?: string };
  if (lease.failure) return;
  const nextCriteria = {
    ...((lease.state?.criteria as Record<string, unknown> | undefined) ?? {}),
  };
  delete nextCriteria.budgetPaise;
  delete nextCriteria.profileBudgetPaise;
  delete nextCriteria.maxPricePaise;
  const nextState: Record<string, unknown> = {
    ...(lease.state ?? {}),
    criteria: nextCriteria,
  };
  delete nextState.pending;
  await rpc("commerce_chat", {
    uid,
    cmd: "finish",
    rid,
    thread: null,
    payload: nextState,
  });
}
export type State = Awaited<ReturnType<typeof read>>;
export type Place = State["places"][number];
export type Item = State["dishes"][number];
