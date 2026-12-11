import { z } from "zod";

import { jsonError, jsonOk, readBody } from "@/lib/api";
import {
  createBlankDraft,
  generateDraft,
  listDrafts,
  publicDraft
} from "@/lib/drafting";
import type { DraftStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 900;

const schema = z.object({
  action: z.enum(["generate", "blank"]).optional(),
  sessionIds: z.array(z.string()).max(50).optional(),
  instructions: z.string().max(4000).optional(),
  model: z.string().optional(),
  includeCarousel: z.boolean().optional(),
  carouselPages: z.number().int().min(2).max(10).optional(),
  postLength: z.enum(["brief", "short", "medium", "long"]).optional()
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const status = url.searchParams.get("status") as DraftStatus | null;
    const drafts = listDrafts({ status: status || undefined }).map(publicDraft);
    return jsonOk({ drafts });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = schema.parse(await readBody<unknown>(request));
    if (body.action === "blank") {
      return jsonOk({ draft: publicDraft(createBlankDraft()) });
    }

    const draft = await generateDraft({
      sessionIds: body.sessionIds,
      instructions: body.instructions,
      model: body.model,
      includeCarousel: body.includeCarousel,
      carouselPages: body.carouselPages,
      postLength: body.postLength
    });
    return jsonOk({ draft: publicDraft(draft) });
  } catch (error) {
    return jsonError(error);
  }
}
