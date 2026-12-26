import { chatInput } from "@/lib/chat";
import { jsonBody } from "@/server/commerce/http";
import {
  session,
  principal,
  errorResponse,
  headers,
} from "@/server/agent/session";
import { latest, runTurn } from "@/server/agent/chat";
import { ChatError } from "@/server/agent/mcp";
import { limit } from "@/server/limits";
import { memoryRequest } from "@/server/personalization/intent";
import { workspaceScope } from "@/server/auth/workspace";

export const runtime = "nodejs";
export const maxDuration = 45;
export async function GET(request: Request) {
  try {
    const uid = await principal(request);
    const scope = request.headers.get("x-twiggy-workspace");
    if (scope !== null && scope !== workspaceScope(uid))
      return Response.json(
        { error: { code: "account_changed" } },
        { status: 412, headers },
      );
    const denied = await limit(uid, "read");
    if (denied) return denied;
    return Response.json(await latest(uid, request.signal), { headers });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    const uid = await principal(request);
    const denied = await limit(uid, "chat");
    if (denied) return denied;
    const result = chatInput.safeParse(
      await jsonBody(request).catch(() => null),
    );
    if (!result.success) throw new ChatError("invalid_input");
    const input = result.data;
    if (request.headers.has("authorization")) {
      if (input.action?.type === "memory" || input.action?.type === "meal_add")
        throw new ChatError("forbidden");
    } else if (!input.action) input.action = memoryRequest(input.message);
    const context = await session(uid, "begin", input);
    const abort = new AbortController();
    const signal = AbortSignal.any([
      abort.signal,
      request.signal,
      AbortSignal.timeout(35000),
    ]);
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      async start(controller) {
        try {
          await runTurn(
            uid,
            input,
            context,
            (event) => {
              if (!abort.signal.aborted && !request.signal.aborted)
                controller.enqueue(
                  encoder.encode(JSON.stringify(event) + "\n"),
                );
            },
            signal,
          );
        } finally {
          if (!abort.signal.aborted) controller.close();
        }
      },
      cancel() {
        abort.abort();
      },
    });
    return new Response(body, {
      headers: {
        ...headers,
        "Content-Type": "application/x-ndjson; charset=utf-8",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
