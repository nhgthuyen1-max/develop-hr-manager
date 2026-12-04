import { screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from './test/fixtures';
import { errorResponse, healthOk, jsonResponse, mockApi } from './test/mockApi';
import { renderApp } from './test/renderApp';

afterEach(() => vi.unstubAllGlobals());

// color-contrast không đo được trong jsdom (không có layout/CSS).
const axeOptions = { rules: { 'color-contrast': { enabled: false } } };

describe('trợ năng cơ bản (axe)', () => {
  it('trang đăng nhập không có vi phạm', async () => {
    mockApi({
      'GET /auth/me': errorResponse(401, 'UNAUTHENTICATED', 'Chưa đăng nhập'),
      'GET /health': jsonResponse(200, healthOk),
    });
    const { container } = renderApp('/login');
    await screen.findByRole('heading', { name: 'Đăng nhập' });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });

  it('trang hệ thống (ADMIN) không có vi phạm', async () => {
    mockApi({
      ...layoutHandlers(),
      'GET /system/status': jsonResponse(200, { writeGate: 'OPEN' }),
      'GET /planning/conversions': jsonResponse(200, { data: [] }),
      'GET /system/backups': jsonResponse(200, { data: [{ name: 'hr-20260305.db', kind: 'DAILY', sizeBytes: 2048, createdAt: '2026-03-05T01:00:00.000Z', importJobId: null }] }),
    });
    const { container } = renderApp('/admin/system');
    await screen.findByRole('table', { name: 'Bản sao lưu' });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });
});
