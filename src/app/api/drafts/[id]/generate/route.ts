import { jsonError, jsonOk } from "@/lib/api";
import { getDraft, publicDraft, regenerateDraft } from "@/lib/drafting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 900;

interface Body {
  instructions?: string;
  postLength?: "brief" | "short" | "medium" | "long";
  includeCarousel?: boolean;
  carouselPages?: number;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = getDraft(id);
    if (!existing) return jsonError("Draft not found.", 404);

    let body: Body = {};
    try {
      body = (await request.json()) as Body;
    } catch {
      body = {};
    }

    const draft = await regenerateDraft(id, body.instructions, {
      postLength: body.postLength,
      includeCarousel: body.includeCarousel,
      carouselPages: body.carouselPages
    });
    return jsonOk({ draft: publicDraft(draft) });
  } catch (error) {
    return jsonError(error);
  }
}
