/**
 * Core HTTP/SSE adapter for the v2 backend.
 *
 * v1's components called `fetch("/api/...")` directly, relying on the Vite dev proxy to forward
 * same-origin requests to a backend running in the same repo. In v2 the backend is a separate
 * deployable (its own origin, its own repo), so every call goes through here instead — this is
 * the ONE place that knows the backend's base URL, and the only place `/api/...` path strings
 * should ever appear on the frontend.
 */

const RAW_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8090"
const API_BASE = `${RAW_BASE.replace(/\/+$/, "")}/api`

export class ApiError extends Error {
  status: number
  body: unknown

  constructor(status: number, message: string, body: unknown) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.body = body
  }
}

function toQuery(params?: Record<string, string | number | boolean | null | undefined>): string {
  if (!params) return ""
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined) q.set(k, String(v))
  }
  const s = q.toString()
  return s ? `?${s}` : ""
}

/** The backend's origin (no trailing slash, no /api suffix) — for building URLs the adapter
 * doesn't otherwise wrap (multipart uploads, PDF export, ref-image preview links). */
export function apiOrigin(): string {
  return RAW_BASE.replace(/\/+$/, "")
}

/** Resolve a path returned by the backend (e.g. `/api/media/...` or a scene/subject `image`
 * field) against the backend's origin — those paths are backend-relative, not frontend-relative. */
export function resolveMediaUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return ""
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  return `${apiOrigin()}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`
}

function errorMessage(parsed: unknown, fallback: string): string {
  if (parsed && typeof parsed === "object" && "detail" in parsed) {
    return String((parsed as { detail: unknown }).detail)
  }
  return fallback
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  opts: {
    query?: Record<string, string | number | boolean | null | undefined>
    json?: unknown
    body?: BodyInit
    headers?: Record<string, string>
    /** Abort the underlying fetch (and, via Starlette's disconnect detection, the backend's
     * in-flight work too — see the "หยุด process" cost-leak fix: several non-streaming POSTs
     * like /revoice had NO way to cancel at all before this). */
    signal?: AbortSignal
  } = {}
): Promise<T> {
  const headers: Record<string, string> = { ...opts.headers }
  let body: BodyInit | undefined = opts.body

  if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json"
    body = JSON.stringify(opts.json)
  }

  const res = await fetch(`${API_BASE}${path}${toQuery(opts.query)}`, { method, headers, body, signal: opts.signal })
  const parsed = await parseBody(res)

  if (!res.ok) {
    throw new ApiError(res.status, errorMessage(parsed, res.statusText), parsed)
  }
  return parsed as T
}

export const api = {
  get: <T>(path: string, query?: Record<string, string | number | boolean | null | undefined>) =>
    request<T>("GET", path, { query }),
  post: <T>(
    path: string,
    json?: unknown,
    query?: Record<string, string | number | boolean | null | undefined>,
    signal?: AbortSignal
  ) => request<T>("POST", path, { json, query, signal }),
  put: <T>(path: string, json?: unknown, query?: Record<string, string | number | boolean | null | undefined>) =>
    request<T>("PUT", path, { json, query }),
  /** Partial update — send only the fields that changed; the server leaves the rest alone. */
  patch: <T>(path: string, json?: unknown, query?: Record<string, string | number | boolean | null | undefined>) =>
    request<T>("PATCH", path, { json, query }),
  delete: <T>(path: string, query?: Record<string, string | number | boolean | null | undefined>) =>
    request<T>("DELETE", path, { query }),
  /** POST raw bytes (image uploads) — mirrors v1's `fetch(url, {method:"POST", body: file})`. */
  postBinary: <T>(path: string, data: BodyInit, contentType: string, query?: Record<string, string | number | boolean | null | undefined>) =>
    request<T>("POST", path, { body: data, query, headers: { "Content-Type": contentType } }),
}

/** One Server-Sent-Events frame, as emitted by every `/steps/*` streaming endpoint. */
export type SseEvent = { type: string; [key: string]: unknown }

/**
 * Stream an SSE POST endpoint (`/steps/research`, `/steps/script`, `/steps/video`, ...).
 * `fetch` (not EventSource) is used because these are POST requests with a JSON body — the same
 * approach v1's `runSSE.ts`/`useStepStream.ts` used against the proxied same-origin path; here it
 * targets the absolute API_BASE instead.
 */
export async function* streamStep(path: string, payload: unknown, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  })
  if (!res.ok || !res.body) {
    const parsed = await parseBody(res)
    throw new ApiError(res.status, errorMessage(parsed, res.statusText), parsed)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      let sepIndex: number
      while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, sepIndex)
        buffer = buffer.slice(sepIndex + 2)
        const line = frame.split("\n").find((l) => l.startsWith("data:"))
        if (!line) continue
        const jsonText = line.slice(5).trim()
        if (!jsonText) continue
        yield JSON.parse(jsonText) as SseEvent
      }
    }
  } finally {
    reader.releaseLock()
  }
}
