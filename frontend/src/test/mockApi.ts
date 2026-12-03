import { vi } from 'vitest';

export interface MockCall {
  method: string;
  path: string;
  /** Tham số query (không gồm khóa trống). */
  query: Record<string, string>;
  body: unknown;
  headers: Record<string, string>;
}

type Handler = (call: MockCall) => Response | Promise<Response>;

export const jsonResponse = (status: number, body?: unknown, headers: Record<string, string> = {}): Response =>
  new Response(body === undefined || status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

export const errorResponse = (status: number, code: string, message: string, details?: Record<string, string>, headers?: Record<string, string>): Response =>
  jsonResponse(status, { error: { code, message, ...(details ? { details } : {}) } }, headers);

/**
 * Thay `fetch` toàn cục bằng bảng route giả: khóa "METHOD /đường/dẫn" (không gồm query).
 * Route không khai báo → ném lỗi để test không âm thầm gọi nhầm API.
 */
export function mockApi(handlers: Record<string, Handler | Response>) {
  const calls: MockCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^\/api/, '');
    const call: MockCall = {
      method,
      path,
      query: Object.fromEntries(url.searchParams),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const handler = handlers[`${method} ${path}`];
    if (!handler) throw new Error(`Chưa mock: ${method} ${path}`);
    return typeof handler === 'function' ? handler(call) : handler.clone();
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

export const adminUser = {
  id: 1,
  username: 'admin',
  fullName: 'Quản Trị',
  role: 'ADMIN' as const,
  isActive: true,
  mustChangePassword: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};
export const normalUser = { ...adminUser, id: 2, username: 'user1', fullName: 'Cán Bộ Một', role: 'USER' as const };
export const healthOk = { status: 'ok', version: '0.1.0', db: 'ok', maintenance: 'OPEN' };
