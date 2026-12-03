import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, ApiError, onApiError } from './client';
import { errorResponse, jsonResponse, mockApi } from '../test/mockApi';

afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('gửi cookie cùng origin và header CSRF, body JSON', async () => {
    const { fetchMock, calls } = mockApi({ 'POST /auth/login': jsonResponse(200, { ok: true }) });
    await apiFetch('/auth/login', { method: 'POST', body: { username: 'a', password: 'b' } });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe('same-origin');
    expect(calls[0].headers['X-Requested-With']).toBe('hr-manager');
    expect(calls[0].headers['Content-Type']).toBe('application/json');
    expect(calls[0].body).toEqual({ username: 'a', password: 'b' });
  });

  it('ghép query, bỏ giá trị rỗng', async () => {
    const { fetchMock } = mockApi({ 'GET /employees': jsonResponse(200, {}) });
    await apiFetch('/employees', { query: { q: 'an', page: 2, unitId: undefined, gender: '' } });
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/employees?q=an&page=2');
  });

  it('ném ApiError có status, code, message, details, retryAfterS', async () => {
    mockApi({
      'POST /x': errorResponse(429, 'TOO_MANY_ATTEMPTS', 'Quá nhiều lần', { username: 'sai' }, { 'Retry-After': '90' }),
    });
    const error = await apiFetch('/x', { method: 'POST' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'TOO_MANY_ATTEMPTS', message: 'Quá nhiều lần', details: { username: 'sai' }, retryAfterS: 90 });
  });

  it('lỗi mạng → ApiError status 0 với thông điệp tiếng Việt', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = (await apiFetch('/x').catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(0);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toBe('Không kết nối được máy chủ. Kiểm tra mạng LAN rồi thử lại.');
  });

  it('204 trả undefined và listener toàn cục nhận lỗi', async () => {
    mockApi({ 'POST /auth/logout': jsonResponse(204), 'GET /boom': errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang nhập') });
    expect(await apiFetch('/auth/logout', { method: 'POST' })).toBeUndefined();

    const listener = vi.fn();
    const off = onApiError(listener);
    await apiFetch('/boom').catch(() => undefined);
    off();
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 503, code: 'IMPORT_IN_PROGRESS' }), { method: 'GET', path: '/boom' });
  });
});
