import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { recentOrderIds } from "@/server/commerce/store";
import { createServer } from "@/server/mcp/tools";
import {
  outputs,
  codes,
  type Input,
  type Menu,
  type Operation,
  type Output,
} from "@/lib/commerce";
import type { Emit } from "@/lib/chat";
import type { ToolTraceStep } from "@/components/ordering/types";

const tools = {
  search: "search_restaurants",
  menu: "get_menu",
  view: "view_cart",
  add: "add_to_cart",
  remove: "add_to_cart",
  update: "add_to_cart",
  substitute: "add_to_cart",
  preview: "preview_order",
  place: "place_order",
  track: "track_order",
  cancel: "cancel_order",
};
const labels = {
  search: "Finding open restaurants",
  menu: "Checking menu",
  view: "Checking your cart",
  add: "Adding a dish",
  update: "Updating quantity",
  remove: "Removing a dish",
  substitute: "Swapping dishes",
  preview: "Checking order total",
  place: "Placing order",
  track: "Checking delivery",
  cancel: "Cancelling order",
};
export class ChatError extends Error {}
export async function connect(uid: string, signal: AbortSignal, emit: Emit) {
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const server = createServer(uid);
  const client = new Client({ name: "twiggy-genie-agent", version: "1.0" });
  const steps: ToolTraceStep[] = [];
  // One client per turn. Reuse only for final display, never to answer a tool call.
  let displayMenu: Menu | undefined;
  await server.connect(remote);
  await client.connect(local, { signal, timeout: 4000 });
  return {
    steps,
    displayMenu: () => displayMenu,
    recentOrders: (history = false) => recentOrderIds(uid, history),
    close: async () => {
      await Promise.allSettled([client.close(), server.close()]);
    },
    async call<K extends Operation>(op: K, args: Input<K>): Promise<Output<K>> {
      signal.throwIfAborted();
      if (steps.length >= 8) throw new ChatError("tool_limit");
      const step: ToolTraceStep = {
        id: crypto.randomUUID(),
        toolName: tools[op],
        label: labels[op],
        status: "running",
      };
      const start = Date.now();
      steps.push(step);
      emit({ type: "tool_step", step: { ...step } });
      try {
        const edit = op === "remove" || op === "substitute" || op === "update";
        const result = await client.callTool(
          {
            name: tools[op],
            arguments: edit ? { ...args, operation: op } : args,
          },
          undefined,
          { signal, timeout: 9000 },
        );
        if (result.isError) {
          const text = Array.isArray(result.content)
            ? result.content[0]?.text
            : "";
          let code: unknown;
          try {
            code = JSON.parse(text).error.code;
          } catch {}
          throw new ChatError(codes.safeParse(code).data ?? "tool_error");
        }
        const parsed = outputs[op].parse(result.structuredContent) as Output<K>;
        if (op === "menu") displayMenu = parsed as Menu;
        step.status = "completed";
        return parsed;
      } catch (e) {
        step.status = e instanceof ChatError ? "blocked" : "failed";
        throw e;
      } finally {
        step.durationMs = Date.now() - start;
        emit({ type: "tool_step", step: { ...step } });
      }
    },
  };
}
export type Tools = Awaited<ReturnType<typeof connect>>;
