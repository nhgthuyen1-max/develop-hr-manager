import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorResponse, healthOk, jsonResponse, mockApi } from './test/mockApi';
import { renderApp } from './test/renderApp';

afterEach(() => vi.unstubAllGlobals());

describe('App', () => {
  it('hiển thị trang đăng nhập tại /login', async () => {
    mockApi({
      'GET /auth/me': errorResponse(401, 'UNAUTHENTICATED', 'Chưa đăng nhập'),
      'GET /health': jsonResponse(200, healthOk),
    });
    renderApp('/login');

    expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument();
  });
});
