import { handle } from "@/server/commerce/http";
export const runtime = "nodejs";
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
