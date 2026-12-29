/**
 * Minimal typed client for the FastAPI backend.
 * Errors are converted into short, customer-friendly messages.
 */

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const BASE_URL = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").replace(/\/$/, "");

type QueryValue = string | number | boolean | null | undefined;

export function buildUrl(path: string, params?: Record<string, QueryValue>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    query.set(key, String(value));
  }
  const qs = query.toString();
  return `${BASE_URL}${path}${qs ? `?${qs}` : ""}`;
}

function cleanPydanticMessage(message: string): string {
  return message.replace(/^Value error, /, "").replace(/^Assertion failed, /, "");
}

export const NOT_FOUND_MESSAGE = "We could not find that item.";

/** Turns a FastAPI error body into one readable sentence. */
export function messageFromBody(status: number, body: unknown): string {
  // Server errors never show their own text to customers: it can expose internals.
  if (status >= 500) return "The store is having trouble right now. Please try again shortly.";
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const parts = detail
        .map((item) =>
          item && typeof item === "object" && "msg" in item ? cleanPydanticMessage(String((item as { msg: unknown }).msg)) : "",
        )
        .filter(Boolean);
      if (parts.length > 0) return parts.join(" ");
    }
  }
  if (status === 404) return NOT_FOUND_MESSAGE;
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status >= 500) return "The store is having trouble right now. Please try again shortly.";
  return "Something went wrong. Please try again.";
}

export function httpStatusOf(error: unknown): number | undefined {
  return error instanceof ApiError ? error.status : undefined;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}

function parseBody(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
  signal?: AbortSignal,
  extraHeaders: Record<string, string> = {},
  options: { credentials?: RequestCredentials } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: options.credentials ?? "same-origin",
      method,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "Cannot reach the store right now. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const data = text ? parseBody(text) : null;
  if (!response.ok) throw new ApiError(response.status, messageFromBody(response.status, data));
  return data as T;
}

export function apiGet<T>(path: string, params?: Record<string, QueryValue>, signal?: AbortSignal): Promise<T> {
  return request<T>("GET", buildUrl(path, params), undefined, signal);
}

export function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>("POST", buildUrl(path), body, signal);
}

/**
 * Call used by the admin and customer areas. Session cookies are sent automatically (HTTP-only,
 * never readable by script). The CSRF token is sent in a header for state-changing requests.
 */
export function apiRequest<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: { params?: Record<string, QueryValue>; body?: unknown; csrf?: string | null; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = options.csrf ? { "X-CSRF-Token": options.csrf } : {};
  return request<T>(method, buildUrl(path, options.params), options.body, options.signal, headers, { credentials: "same-origin" });
}
