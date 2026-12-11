export function jsonOk(data: unknown, init?: ResponseInit): Response {
  return Response.json(data as never, init);
}

export function jsonError(error: unknown, status = 500): Response {
  const message = error instanceof Error ? error.message : String(error);
  return Response.json({ error: message }, { status });
}

export async function readBody<T>(request: Request): Promise<T> {
  return (await request.json()) as T;
}
