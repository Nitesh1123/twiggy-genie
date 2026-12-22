import { z } from "zod";
import { connect, ChatError } from "@/server/agent/mcp";
import { principal, errorResponse, headers } from "@/server/agent/session";
import { setTimeout as wait } from "node:timers/promises";

export const runtime = "nodejs";
export const maxDuration = 50;
export async function GET(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const abort = new AbortController();
  const signal = AbortSignal.any([
    request.signal,
    abort.signal,
    AbortSignal.timeout(40000),
  ]);
  try {
    const uid = await principal(request);
    const id = z.uuid().safeParse((await params).orderId);
    if (!id.success) throw new ChatError("invalid_input");
    const poll = async () => {
      const tools = await connect(uid, signal, () => {});
      try {
        return await tools.call("track", { orderId: id.data });
      } finally {
        await tools.close();
      }
    };
    let order = await poll();
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        async start(controller) {
          try {
            for (let i = 0; i < 5 && !signal.aborted; i++) {
              controller.enqueue(
                encoder.encode(
                  "retry: 3000\nevent: order\ndata: " +
                    JSON.stringify(order) +
                    "\n\n",
                ),
              );
              if (["DELIVERED", "CANCELLED"].includes(order.status) || i === 4)
                break;
              await wait(7000, undefined, { signal });
              order = await poll();
            }
          } catch {
            /* Client resumes by reading current persisted status. */
          } finally {
            if (!abort.signal.aborted) controller.close();
          }
        },
        cancel() {
          abort.abort();
        },
      }),
      { headers: { ...headers, "Content-Type": "text/event-stream" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
