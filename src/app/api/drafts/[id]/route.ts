import { z } from "zod";

import { jsonError, jsonOk, readBody } from "@/lib/api";
import {
  discardDraft,
  getDraft,
  updateDraft
} from "@/lib/drafting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const slideSchema = z.object({
  heading: z.string(),
  body: z.string()
});

const carouselSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  slides: z.array(slideSchema),
  cta: z.string().optional()
});

const patchSchema = z.object({
  commentary: z.string().max(4000).optional(),
  hashtags: z.array(z.string()).optional(),
  first_comment: z.string().nullable().optional(),
  angle: z.string().nullable().optional(),
  reasoning: z.string().nullable().optional(),
  media_kind: z.enum(["none", "image", "document"]).optional(),
  media_path: z.string().nullable().optional(),
  media_alt: z.string().nullable().optional(),
  media_title: z.string().nullable().optional(),
  carousel: carouselSchema.nullable().optional(),
  carousel_theme: z.string().min(1).optional(),
  carousel_pages: z.number().int().min(2).max(10).optional(),
  post_length: z.enum(["brief", "short", "medium", "long"]).optional(),
  instructions: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "failed", "discarded"]).optional(),
  warnings: z.array(z.string()).optional()
});

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const draft = getDraft(id);
    if (!draft) return jsonError("Draft not found.", 404);
    return jsonOk({ draft });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const existing = getDraft(id);
    if (!existing) return jsonError("Draft not found.", 404);
    const patch = patchSchema.parse(await readBody<unknown>(request));
    return jsonOk({ draft: updateDraft(id, patch) });
  } catch (error) {
    return jsonError(error, 400);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const existing = getDraft(id);
    if (!existing) return jsonError("Draft not found.", 404);
    return jsonOk({ draft: discardDraft(id) });
  } catch (error) {
    return jsonError(error);
  }
}
