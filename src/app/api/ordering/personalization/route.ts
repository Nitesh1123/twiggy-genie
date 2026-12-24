import { z } from "zod";
import { currentAccount } from "@/server/auth/session";
import { limit } from "@/server/limits";
import { allowedOrigin, jsonBody } from "@/server/commerce/http";
import { read } from "@/server/commerce/store";
import { search, tighten } from "@/server/commerce/catalog";
import { basket } from "@/server/commerce/cart";
import { session, headers, errorResponse } from "@/server/agent/session";
import { ChatError } from "@/server/agent/mcp";
import { rules } from "@/server/agent/discovery";
import { recommendations } from "@/server/personalization/context";
import { forCustomer, memoryEnabled } from "@/server/personalization/history";

async function handle(request: Request) {
  try {
    const update = request.method === "POST";
    if (
      !allowedOrigin(request) ||
      request.headers.has("authorization") ||
      (update && !request.headers.has("origin"))
    )
      throw new ChatError("forbidden");
    const user = await currentAccount(update);
    if (!user) throw new ChatError("unauthorized");
    const denied = await limit(user.userId, update ? "write" : "read");
    if (denied) return denied;
    const { id, state } = await session(user.userId, "read");
    // A stale tab must not change preferences after an account switch.
    if (request.headers.get("x-twiggy-thread") !== id)
      throw new ChatError("forbidden");
    if (update) {
      const input = z
        .strictObject({ enabled: z.boolean() })
        .safeParse(await jsonBody(request, 256).catch(() => null));
      if (!input.success) throw new ChatError("invalid_input");
      const { enabled } = input.data;
      if ((await memoryEnabled(user)) !== enabled) {
        const { data, error } = await user.client.auth.updateUser({
          data: { twiggy_order_memory: enabled },
        });
        if (
          error ||
          data.user?.id !== user.userId ||
          data.user.user_metadata.twiggy_order_memory !== enabled
        )
          throw new ChatError("unavailable");
      }
      return Response.json({ enabled }, { headers });
    }
    const s = await read(user.userId);
    const cart = basket(s);
    const menus =
      search(s, {
        ...tighten(cart.constraints, rules(state.criteria)),
        includeMenu: true,
      }).menus ?? [];
    const context = await forCustomer(
      user,
      recommendations(menus, cart, state.criteria, new Date()),
    );
    return Response.json(
      { ...context, recentOrders: context.recentOrders.slice(0, 3) },
      { headers },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export { handle as GET, handle as POST };
