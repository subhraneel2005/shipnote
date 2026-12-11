import { jsonError, jsonOk } from "@/lib/api";
import { listModels } from "@/lib/opencode/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const force = url.searchParams.get("refresh") === "1";
    const models = await listModels(force);
    return jsonOk({ models });
  } catch (error) {
    return jsonError(error);
  }
}
