import fs from "node:fs/promises";
import path from "node:path";

import { DATA_DIR } from "@/lib/paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf"
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: parts } = await context.params;
  const relative = parts.join("/");
  const base = path.resolve(DATA_DIR) + path.sep;
  const abs = path.resolve(DATA_DIR, relative);

  if (!abs.startsWith(base)) {
    return Response.json({ error: "Invalid path." }, { status: 403 });
  }

  try {
    const bytes = await fs.readFile(abs);
    const ext = path.extname(abs).toLowerCase();
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": "private, max-age=60"
      }
    });
  } catch {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
}
