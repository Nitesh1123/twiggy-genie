import { issueToken } from "@/server/auth/evaluation";
import { rateLimited } from "@/server/limits";
import { evalSchema } from "@/lib/preferences";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
function failure(status: number, code: string, fields?: string[]) {
  return Response.json({ error: { code, fields } }, { headers, status });
}
export async function POST(request: Request) {
  const limit = 16384;
  if (Number(request.headers.get("content-length")) > limit)
    return failure(413, "too_large");
  let body: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) return failure(400, "invalid_json");
    const buffer = new Uint8Array(limit);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length + size > limit) {
        await reader.cancel();
        return failure(413, "too_large");
      }
      buffer.set(value, size);
      size += value.length;
    }
    body = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        buffer.subarray(0, size),
      ),
    );
  } catch {
    return failure(400, "invalid_json");
  }
  const parsed = evalSchema.safeParse(body);
  if (!parsed.success)
    return failure(
      400,
      "invalid_profile",
      parsed.error.issues.map((i) => String(i.path[0] ?? "body")),
    );
  try {
    const token = await issueToken(parsed.data);
    if (token === false) return rateLimited();
    if (token) return Response.json({ token }, { headers });
  } catch {
    /* Never forward database details or credentials. */
  }
  return failure(503, "provisioning_unavailable");
}
