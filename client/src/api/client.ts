/** API base URL. Set VITE_API_URL at build time to point at a deployed backend. */
export const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

/** Error thrown for non-2xx responses, carrying the server's error message and status. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Fetches JSON from the API. Rejects with ApiError on non-2xx responses, so
 * callers can rely on the resolved value being a successful response.
 */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  const body: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status);
  }

  return body as T;
}
