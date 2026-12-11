import { z } from "zod";

import { jsonError, jsonOk, readBody } from "@/lib/api";
import { getSettings, updateSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return jsonOk({ settings: getSettings() });
  } catch (error) {
    return jsonError(error);
  }
}

const settingsSchema = z.object({
  model: z.string().min(1).optional(),
  voice: z.enum(["builder", "technical", "career", "balanced"]).optional(),
  audience: z.string().optional(),
  persona: z.string().optional(),
  timezone: z.string().min(1).optional(),
  draftTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "draftTime must be HH:MM")
    .optional(),
  cadence: z.enum(["weekdays", "daily"]).optional(),
  linkMode: z.enum(["first_comment", "body", "none"]).optional(),
  maxContextChars: z.coerce.number().int().min(4000).max(200_000).optional(),
  hashtagCount: z.coerce.number().int().min(0).max(10).optional(),
  linkedinVersion: z.string().regex(/^\d{6}$/).optional(),
  autoCarousel: z.boolean().optional(),
  includeRepoNames: z.boolean().optional(),
  postLength: z.enum(["brief", "short", "medium", "long"]).optional(),
  carouselPages: z.number().int().min(2).max(10).optional(),
  carouselTheme: z.string().min(1).optional()
});

export async function PATCH(request: Request) {
  try {
    const body = await readBody<unknown>(request);
    const patch = settingsSchema.parse(body);
    return jsonOk({ settings: updateSettings(patch) });
  } catch (error) {
    return jsonError(error, 400);
  }
}
