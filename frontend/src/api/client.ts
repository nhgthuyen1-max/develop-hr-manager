/** Client HTTP dùng chung: cookie phiên + header CSRF, lỗi chuẩn hóa thành `ApiError`. */

export const CSRF_HEADER = 'X-Requested-With';
export const CSRF_VALUE = 'hr-manager';

export const NETWORK_ERROR_MESSAGE = 'Không kết nối được máy chủ. Kiểm tra mạng LAN rồi thử lại.';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, string> = {},
    /** Giá trị header `Retry-After` (giây) nếu server gửi. */
    public readonly retryAfterS?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

export const isApiError = (value: unknown): value is ApiError => value instanceof ApiError;

type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  /** Đối tượng JSON, hoặc `FormData` (multipart — không đặt Content-Type thủ công). */
  body?: unknown;
  signal?: AbortSignal;
}

type ErrorListener = (error: ApiError, request: { method: string; path: string }) => void;
const listeners = new Set<ErrorListener>();

/** Đăng ký xử lý lỗi toàn cục (401, 503…); trả về hàm hủy đăng ký. */
export function onApiError(listener: ErrorListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return `/api${path}${qs ? `?${qs}` : ''}`;
}

function parseRetryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get('Retry-After'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

function stringifyDetails(details: unknown): Record<string, string> {
  if (!details || typeof details !== 'object') return {};
  return Object.fromEntries(Object.entries(details).map(([key, value]) => [key, String(value)]));
}

async function toApiError(response: Response): Promise<ApiError> {
  type Payload = { error?: { code?: string; message?: string; details?: unknown } };
  const payload: Payload | null = await response.json().catch(() => null);
  const error = payload?.error;
  return new ApiError(
    response.status,
    error?.code ?? `HTTP_${response.status}`,
    error?.message ?? 'Hệ thống gặp lỗi. Thử lại sau; nếu vẫn lỗi hãy báo bộ phận IT.',
    stringifyDetails(error?.details),
    parseRetryAfter(response),
  );
}

/** Gửi request và trả về `Response` thành công; ném `ApiError` khi lỗi (đã thông báo cho listener). */
export async function apiRequest(path: string, options: RequestOptions = {}): Promise<Response> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { [CSRF_HEADER]: CSRF_VALUE, Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let error: ApiError;
  try {
    const response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: options.signal,
    });
    if (response.ok) return response;
    error = await toApiError(response);
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    error = new ApiError(0, 'NETWORK_ERROR', NETWORK_ERROR_MESSAGE);
  }
  listeners.forEach((listener) => listener(error, { method, path }));
  throw error;
}

/** Gửi request, đọc JSON (204 → `undefined`). */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await apiRequest(path, options);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
