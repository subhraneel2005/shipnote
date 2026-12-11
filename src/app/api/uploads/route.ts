import fs from "node:fs/promises";
import path from "node:path";

import { jsonError, jsonOk } from "@/lib/api";
import { UPLOADS_DIR } from "@/lib/paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif"
};

const MAX_BYTES = 12 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      return jsonError("No file was uploaded.", 400);
    }
    if (!EXT_BY_TYPE[file.type]) {
      return jsonError("Use a PNG, JPG, or GIF image.", 400);
    }
    if (file.size > MAX_BYTES) {
      return jsonError("Image is larger than 12 MB.", 400);
    }

    const ext = EXT_BY_TYPE[file.type];
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    const absPath = path.join(UPLOADS_DIR, name);
    await fs.writeFile(absPath, Buffer.from(await file.arrayBuffer()));

    return jsonOk({
      path: absPath,
      url: `/api/media/uploads/${name}`,
      name
    });
  } catch (error) {
    return jsonError(error);
  }
}
