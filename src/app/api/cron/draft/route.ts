import { jsonError, jsonOk } from "@/lib/api";
import { generateDraft, publicDraft } from "@/lib/drafting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 900;

export async function POST(request: Request) {
  try {
    let instructions: string | undefined;
    try {
      const body = (await request.json()) as { instructions?: string };
      instructions = body.instructions;
    } catch {
      instructions = undefined;
    }
    const draft = await generateDraft({ instructions });
    return jsonOk({ draft: publicDraft(draft) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const instructions = url.searchParams.get("instructions") || undefined;
    const draft = await generateDraft({ instructions });
    return jsonOk({ draft: publicDraft(draft) });
  } catch (error) {
    return jsonError(error);
  }
}
