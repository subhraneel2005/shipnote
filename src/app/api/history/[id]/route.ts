import { z } from "zod";

import { jsonError, jsonOk } from "@/lib/api";
import { deleteHistoryEntry, editHistoryCommentary } from "@/lib/drafting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const body = z
      .object({ commentary: z.string().min(1).max(3000) })
      .parse(await request.json());
    await editHistoryCommentary(id, body.commentary);
    return jsonOk({ updated: true });
  } catch (error) {
    return jsonError(error, 400);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    await deleteHistoryEntry(id);
    return jsonOk({ deleted: true });
  } catch (error) {
    return jsonError(error);
  }
}
