import { jsonError, jsonOk } from "@/lib/api";
import { listHistory } from "@/lib/drafting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") || 100)));
    return jsonOk({ history: listHistory(limit) });
  } catch (error) {
    return jsonError(error);
  }
}
