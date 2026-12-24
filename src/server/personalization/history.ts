import "server-only";
import { z } from "zod";
import type { currentAccount } from "@/server/auth/session";
import { ChatError } from "@/server/agent/mcp";
import { pastKitchens } from "@/server/commerce/store";
import { personalize, type recommendations } from "./context";

export type Customer = NonNullable<Awaited<ReturnType<typeof currentAccount>>>;
const delivery = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  status: z.literal("DELIVERED"),
  total_paise: z.int().positive(),
  order_items: z
    .array(
      z.object({
        item_id: z.string().min(1),
        name: z.string().min(1),
        unit_paise: z.int().positive(),
        quantity: z.int().min(1).max(99),
      }),
    )
    .min(1),
  order_status_history: z
    .array(
      z.object({
        status: z.literal("DELIVERED"),
        recorded_at: z.iso.datetime({ offset: true }),
      }),
    )
    .length(1),
});
export type Delivery = z.infer<typeof delivery>;
export type History = { enabled: boolean; count: number; orders: Delivery[] };

// Only a display preference. The signed session and RLS always decide ownership.
export async function memoryEnabled({ client, userId }: Customer) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user || data.user.id !== userId || data.user.is_anonymous)
    throw new ChatError("unauthorized");
  const value: unknown = data.user.user_metadata?.twiggy_order_memory;
  return value === undefined || value === true;
}

export async function history(account: Customer): Promise<History> {
  if (!(await memoryEnabled(account)))
    return { enabled: false, count: 0, orders: [] };
  // Tracking advances the simulator. Read the persisted status directly instead.
  const { data, error, count } = await account.client
    .from("orders")
    .select(
      "id,user_id,status,total_paise,order_items(item_id,name,unit_paise,quantity),order_status_history!inner(status,recorded_at)",
      { count: "exact" },
    )
    .eq("user_id", account.userId)
    .eq("status", "DELIVERED")
    .eq("order_status_history.status", "DELIVERED")
    .order("created_at", { ascending: false })
    .order("id")
    .limit(20);
  if (error || count === null) throw new ChatError("unavailable");
  const orders = z.array(delivery).max(20).parse(data);
  if (
    count < orders.length ||
    orders.some(
      (o) =>
        o.user_id !== account.userId ||
        o.order_items.reduce((n, i) => n + i.unit_paise * i.quantity, 0) !==
          o.total_paise,
    )
  )
    throw new ChatError("unavailable");
  orders.sort(
    (a, b) =>
      Date.parse(b.order_status_history[0].recorded_at) -
      Date.parse(a.order_status_history[0].recorded_at),
  );
  return { enabled: true, count, orders };
}

export async function forCustomer(
  account: Customer,
  catalog: ReturnType<typeof recommendations>,
) {
  const deliveries = await history(account);
  const missing = [
    ...new Set(
      deliveries.orders
        .flatMap((o) => o.order_items.map((i) => i.item_id))
        .filter((id) => !catalog.byId.has(id)),
    ),
  ];
  if (!missing.length) return personalize(deliveries, catalog);
  const { data, error } = await account.client
    .from("profiles")
    .select("city")
    .eq("user_id", account.userId)
    .single();
  if (error || !data?.city) throw new ChatError("unavailable");
  return personalize(
    deliveries,
    catalog,
    await pastKitchens(missing.slice(0, 100)),
    data.city,
  );
}
