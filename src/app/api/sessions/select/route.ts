import { z } from "zod";

import { jsonError, jsonOk, readBody } from "@/lib/api";
import {
  getSessionSelection,
  listSessions,
  setSessionSelection
} from "@/lib/opencode/sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  sessionIds: z.array(z.string()).max(50)
});

export async function POST(request: Request) {
  try {
    const { sessionIds } = schema.parse(await readBody<unknown>(request));
    const all = listSessions({ limit: 1000 });
    const byId = new Map(all.map((session) => [session.id, session]));
    const chosen = sessionIds
      .map((id) => byId.get(id))
      .filter((session): session is NonNullable<typeof session> =>
        Boolean(session)
      )
      .map((session) => ({
        id: session.id,
        title: session.title,
        directory: session.directory
      }));

    setSessionSelection(chosen);
    return jsonOk({ selected: getSessionSelection() });
  } catch (error) {
    return jsonError(error, 400);
  }
}
