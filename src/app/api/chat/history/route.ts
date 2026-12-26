import { z } from "zod";
import { historyCommand } from "@/lib/chat";
import { currentAccount } from "@/server/auth/session";
import { allowedOrigin, jsonBody } from "@/server/commerce/http";
import { rpc } from "@/server/commerce/store";
import { headers, errorResponse } from "@/server/agent/session";
import { ChatError } from "@/server/agent/mcp";
import { limit } from "@/server/limits";

const list = z.strictObject({
  chats: z.array(
    z.strictObject({
      id: z.uuid(),
      title: z.string(),
      updatedAt: z.iso.datetime({ offset: true }),
    }),
  ),
});

async function handle(request: Request) {
  try {
    const write = request.method === "POST";
    if (
      !allowedOrigin(request) ||
      request.headers.has("authorization") ||
      (write && !request.headers.has("origin"))
    )
      throw new ChatError("forbidden");
    const account = await currentAccount(write);
    if (!account) throw new ChatError("unauthorized");
    const denied = await limit(account.userId, write ? "write" : "read");
    if (denied) return denied;
    const active = z.uuid().safeParse(request.headers.get("x-twiggy-thread"));
    if (!active.success) throw new ChatError("invalid_input");
    const command = write
      ? historyCommand.safeParse(await jsonBody(request, 512).catch(() => null))
      : null;
    if (command && !command.success) throw new ChatError("invalid_input");
    const input = command?.data;
    const result = await rpc("commerce_history", {
      uid: account.userId,
      active: active.data,
      cmd: input?.action ?? "list",
      target: input && "id" in input ? input.id : null,
    });
    const failure = z
      .object({
        failure: z.enum(["busy", "not_found", "invalid_input", "forbidden"]),
      })
      .safeParse(result);
    if (failure.success) throw new ChatError(failure.data.failure);
    const response = write
      ? z.strictObject({ id: z.uuid() }).parse(result)
      : list.parse(result);
    return Response.json(response, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export { handle as GET, handle as POST };
