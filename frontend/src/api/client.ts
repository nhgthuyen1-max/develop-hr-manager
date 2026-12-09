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
    /** `details` nguyên bản của backend (có thể lồng, vd `usages` của 409 xóa danh mục). */
    public readonly rawDetails?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

export const isApiError = (value: unknown): value is ApiError => value instanceof ApiError;

/** Mã 503 của cổng ghi (đang nhập dữ liệu, đang khôi phục, khôi phục thất bại). */
export const GATE_ERROR_CODES: readonly string[] = ['IMPORT_IN_PROGRESS', 'MAINTENANCE', 'MAINTENANCE_RESTORE_FAILED'];

/** Lỗi do cổng ghi đóng: người dùng giữ nguyên dữ liệu đang nhập và thử lại sau. */
export const isGateError = (value: unknown): boolean => isApiError(value) && value.status === 503 && GATE_ERROR_CODES.includes(value.code);

/** Câu hiển thị khi lưu bị cổng ghi chặn (UI-SPEC 5.4). */
export const GATE_SAVE_MESSAGE = 'Chưa lưu được: hệ thống đang nhập dữ liệu. Dữ liệu của bạn vẫn còn trên màn hình.';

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

type ErrorPayload = { error?: { code?: string; message?: string; details?: unknown } } | null;

function buildApiError(status: number, payload: ErrorPayload, retryAfterS?: number): ApiError {
  const error = payload?.error;
  return new ApiError(
    status,
    error?.code ?? `HTTP_${status}`,
    error?.message ?? 'Hệ thống gặp lỗi. Thử lại sau; nếu vẫn lỗi hãy báo bộ phận IT.',
    stringifyDetails(error?.details),
    retryAfterS,
    error?.details,
  );
}

async function toApiError(response: Response): Promise<ApiError> {
  const payload: ErrorPayload = await response.json().catch(() => null);
  return buildApiError(response.status, payload, parseRetryAfter(response));
}

function notify(error: ApiError, request: { method: string; path: string }): void {
  listeners.forEach((listener) => listener(error, request));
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
  notify(error, { method, path });
  throw error;
}

/** Gửi request, đọc JSON (204 → `undefined`). */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await apiRequest(path, options);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * Tải lên `FormData` bằng XHR để có tiến trình (`fetch` không báo tiến trình gửi). Trả JSON của phản hồi;
 * lỗi được chuẩn hóa thành `ApiError` và báo cho listener như `apiRequest`.
 */
export function uploadWithProgress<T>(path: string, body: FormData, onProgress: (fraction: number) => void, method: 'POST' | 'PUT' = 'POST'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const fail = (error: ApiError) => {
      notify(error, { method, path });
      reject(error);
    };
    const xhr = new XMLHttpRequest();
    xhr.open(method, buildUrl(path));
    xhr.setRequestHeader(CSRF_HEADER, CSRF_VALUE);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onerror = () => fail(new ApiError(0, 'NETWORK_ERROR', NETWORK_ERROR_MESSAGE));
    xhr.onload = () => {
      const payload = ((): unknown => {
        try {
          return JSON.parse(xhr.responseText);
        } catch {
          return null;
        }
      })();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(1);
        resolve(payload as T);
        return;
      }
      const retry = Number(xhr.getResponseHeader?.('Retry-After'));
      fail(buildApiError(xhr.status, payload as ErrorPayload, Number.isFinite(retry) && retry > 0 ? retry : undefined));
    };
    xhr.send(body);
  });
}
