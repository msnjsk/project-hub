/**
 * Browser client for the NestJS API. Requests go to the same origin (/api/*),
 * so the HTTP-only session cookie is sent automatically and never read by JS.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Structured, value-free extra data from the API, e.g. secret-scan findings. */
    readonly details?: unknown,
  ) {
    super(message);
  }
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  // FormData sets its own multipart boundary.
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) headers.set("content-type", "application/json");
  // Required by the API's CSRF check on state-changing requests.
  if (UNSAFE_METHODS.has(method)) headers.set("x-cph-csrf", "1");

  const response = await fetch(`/api${path}`, { ...init, method, headers, credentials: "same-origin" });
  if (response.status === 204) return undefined as T;

  const body = (await response.json().catch(() => null)) as { message?: string | string[]; details?: unknown } | null;
  if (!response.ok) {
    const message = Array.isArray(body?.message) ? body.message.join(", ") : body?.message;
    throw new ApiError(response.status, message ?? `Request failed (${response.status})`, body?.details);
  }
  return body as T;
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "ADMINISTRATOR" | "PROJECT_MANAGER" | "DEVELOPER" | "VIEWER";
};

export const authApi = {
  login: (email: string, password: string) =>
    apiFetch<{ user: SessionUser; expiresAt: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => apiFetch<{ user: SessionUser }>("/auth/me"),
  logout: () => apiFetch<void>("/auth/logout", { method: "POST" }),
};
