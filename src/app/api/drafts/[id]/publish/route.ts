import { jsonError, jsonOk } from "@/lib/api";
import {
  getDraft,
  publicDraft,
  publishDraft
} from "@/lib/drafting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = getDraft(id);
    if (!existing) return jsonError("Draft not found.", 404);

    const result = await publishDraft(id);
    return jsonOk({
      draft: publicDraft(result.draft),
      urn: result.urn,
      url: result.url,
      warnings: result.warnings
    });
  } catch (error) {
    return jsonError(error);
  }
}
