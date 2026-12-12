export class ApiError extends Error {
  constructor(
    message: string,
    public fields: Record<string, string[] | undefined> = {},
  ) {
    super(message);
  }
}

/** Browser-side call to our API. Throws ApiError with a message that is safe to show. */
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    // The server refuses writes without this header, which another site can't add.
    headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError("Can't reach the server. Check your connection and try again.");
  });
  const json = await res.json().catch(() => null);
  if (!res.ok)
    throw new ApiError(json?.error?.message ?? "Something went wrong. Please try again.", json?.error?.fields);
  return json.data;
}

export const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
