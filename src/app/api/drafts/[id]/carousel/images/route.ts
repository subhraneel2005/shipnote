import JSZip from "jszip";
import { pdf } from "pdf-to-img";

import { jsonError } from "@/lib/api";
import { generateCarouselPdf } from "@/lib/carousel";
import { generateCarouselForDraft, getDraft } from "@/lib/drafting";
import { getConnection } from "@/lib/linkedin/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    let draft = getDraft(id);
    if (!draft) return jsonError("Draft not found.", 404);

    if (!draft.carousel) {
      draft = await generateCarouselForDraft(id);
    }
    if (!draft.carousel) {
      return jsonError("No carousel is available for this draft.", 404);
    }

    const connection = getConnection();
    const bytes = await generateCarouselPdf(draft.carousel, {
      authorName: connection?.memberName,
      themeId: draft.carousel_theme
    });

    const document = await pdf(Buffer.from(bytes), { scale: 1 });
    const zip = new JSZip();
    let index = 1;
    for await (const image of document) {
      zip.file(`${String(index).padStart(2, "0")}.png`, image);
      index += 1;
    }
    await document.destroy();

    const archive = await zip.generateAsync({
      type: "uint8array",
      compression: "STORE"
    });

    return new Response(archive as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="carousel-${id}.zip"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return jsonError(error);
  }
}
