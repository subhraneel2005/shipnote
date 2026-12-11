import { jsonError, jsonOk } from "@/lib/api";
import { clearConnection } from "@/lib/linkedin/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    clearConnection();
    return jsonOk({ connected: false });
  } catch (error) {
    return jsonError(error);
  }
}
