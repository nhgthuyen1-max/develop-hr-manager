import { screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { detail, layoutHandlers, referenceHandlers, summary } from './test/fixtures';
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

  it('danh sách nhân sự không có vi phạm', async () => {
    mockApi({
      ...layoutHandlers(),
      ...referenceHandlers(),
      'GET /employees': jsonResponse(200, { data: [summary(), summary({ id: 2, staffCode: 'CB002', fullName: 'Trần Văn Bình', gender: 'MALE' })], total: 2, page: 1, pageSize: 50 }),
    });
    const { container } = renderApp('/employees');
    await screen.findByText('Trần Văn Bình');
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });

  it('hồ sơ xem và hộp xóa hồ sơ không có vi phạm', async () => {
    mockApi({
      ...layoutHandlers(),
      ...referenceHandlers(),
      'GET /employees/1': jsonResponse(200, detail()),
      'GET /employees/1/records': jsonResponse(200, { data: [] }),
      'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'CB001', impact: 'Hồ sơ có 1 bản ghi chức năng' }),
    });
    const { container } = renderApp('/employees/1');
    await screen.findByRole('heading', { level: 1, name: /CB001/ });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
    await userEvent.click(screen.getByRole('button', { name: 'Thêm' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Xóa hồ sơ' }));
    await screen.findByRole('alertdialog');
    expect(await axe(document.body, axeOptions)).toHaveNoViolations();
  });

  const otherPages: Array<[string, string, string]> = [
    ['form thêm hồ sơ', '/employees/new', 'Thêm nhân sự mới'],
    ['nhập Excel', '/import', 'Nhập dữ liệu từ Excel'],
    ['Tổng quan', '/dashboard', 'Tổng quan'],
  ];
  it.each(otherPages)('%s không có vi phạm', async (_name, path, heading) => {
    mockApi({
      ...layoutHandlers(),
      ...referenceHandlers(),
      'GET /stats/summary': jsonResponse(200, { total: 0, byDepartment: [], byEmployeeType: [], byGender: [], byAgeGroup: [] }),
      'GET /planning/work-history/pending': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 1 }),
      'GET /system/status': jsonResponse(200, { writeGate: 'OPEN' }),
    });
    const { container } = renderApp(path);
    await screen.findByRole('heading', { level: 1, name: heading });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });
});
