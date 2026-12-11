import fs from "node:fs/promises";

import { jsonError, jsonOk } from "@/lib/api";
import {
  generateCarouselForDraft,
  getDraft,
  publicDraft
} from "@/lib/drafting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const existing = getDraft(id);
    if (!existing) return jsonError("Draft not found.", 404);
    const draft = await generateCarouselForDraft(id);
    return jsonOk({ draft: publicDraft(draft) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    let draft = getDraft(id);
    if (!draft) return jsonError("Draft not found.", 404);

    if (!draft.media_path || !draft.carousel) {
      draft = await generateCarouselForDraft(id);
    }
    if (!draft.media_path) {
      return jsonError("No carousel PDF is available for this draft.", 404);
    }

    const bytes = await fs.readFile(draft.media_path);
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="carousel-${id}.pdf"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return jsonError(error);
  }
}
