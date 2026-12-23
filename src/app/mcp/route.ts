import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { resolvePrincipal } from "@/server/auth/principal";
import { createServer } from "@/server/mcp/tools";
import { allowedOrigin, jsonBody } from "@/server/commerce/http";
import { failure } from "@/server/commerce/service";
import { limit } from "@/server/limits";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
export async function POST(request: Request) {
  if (!allowedOrigin(request))
    return new Response(null, { status: 403, headers });
  try {
    const principal = await resolvePrincipal({
      via: "bearer",
      authorization: request.headers.get("authorization"),
    });
    if (!principal)
      return new Response(null, {
        status: 401,
        headers: { ...headers, "WWW-Authenticate": 'Bearer realm="twiggy"' },
      });
    const denied = await limit(principal.userId, "mcp");
    if (denied) return denied;
    const parsedBody = await jsonBody(request, 65536);
    // Stateless Streamable HTTP. Never share a transport or principal across requests.
    const server = createServer(principal.userId);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request, { parsedBody });
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } finally {
      await server.close();
    }
  } catch (e) {
    return new Response(null, {
      status: failure(e) === "invalid_input" ? 400 : 503,
      headers,
    });
  }
}
export function GET() {
  return new Response(null, {
    status: 405,
    headers: { ...headers, Allow: "POST" },
  });
}
export const DELETE = GET;
