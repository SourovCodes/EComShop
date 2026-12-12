/**
 * Calls the API through this site's own /api path: nginx in production and
 * Vite in development forward it to the API, so the browser sees one origin
 * and sends the session cookie with no CORS setup.
 */
const API_BASE = '/api';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | undefined;

let forbiddenHandler: (() => void) | undefined;

/**
 * Called when a request is refused (403): the signed-in user's role or shops
 * may have changed since this page learned them.
 */
export function onForbidden(handler: () => void) {
  forbiddenHandler = handler;
}

/** Called when a request finds the session gone (expired, signed out elsewhere). */
export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      headers:
        init.body === undefined
          ? undefined
          : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.');
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw failed(path, response.status, body, response.statusText);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** The error for a refused request; a 401 also ends the session here. */
function failed(
  path: string,
  status: number,
  body: unknown,
  statusText: string,
): ApiError {
  const raw = (body as { message?: unknown } | null)?.message;
  const message = Array.isArray(raw)
    ? raw.join(', ')
    : typeof raw === 'string'
      ? raw
      : statusText || 'Request failed';
  if (status === 401 && !path.startsWith('/auth/')) {
    unauthorizedHandler?.();
  }
  if (status === 403) forbiddenHandler?.();
  return new ApiError(status, message);
}

/**
 * Sends a file as multipart/form-data (field `file`), reporting progress
 * from 0 to 1. XMLHttpRequest, because fetch can't tell how much was sent.
 */
export function upload<T>(
  path: string,
  file: File,
  onProgress?: (sent: number) => void,
  signal?: AbortSignal,
  method: 'POST' | 'PUT' = 'POST',
): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const stopped = () => new DOMException('Upload stopped', 'AbortError');
    if (signal?.aborted) return reject(stopped());
    signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.onabort = () => reject(stopped());
    request.open(method, `${API_BASE}${path}`);
    request.withCredentials = true;
    request.responseType = 'json';
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve(request.response as T);
      } else {
        reject(
          failed(path, request.status, request.response, request.statusText),
        );
      }
    };
    request.onerror = () =>
      reject(
        new ApiError(0, 'Cannot reach the server. Check your connection.'),
      );
    const body = new FormData();
    body.append('file', file);
    request.send(body);
  });
}
