async function parse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function apiGet<T>(url: string): Promise<T> {
  return fetch(url, { cache: "no-store" }).then((res) => parse<T>(res));
}

export function apiSend<T>(
  url: string,
  method: "POST" | "PATCH" | "DELETE" | "PUT",
  body?: unknown
): Promise<T> {
  return fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store"
  }).then((res) => parse<T>(res));
}

export function apiUpload<T>(url: string, form: FormData): Promise<T> {
  return fetch(url, { method: "POST", body: form, cache: "no-store" }).then(
    (res) => parse<T>(res)
  );
}
