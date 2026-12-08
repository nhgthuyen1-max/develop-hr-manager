import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, lookupItems } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const summary = {
  total: 200,
  byDepartment: [{ id: 1, code: 'KN', name: 'Khoa Nội', count: 150 }, { id: 2, code: 'KS', name: 'Khoa Sản', count: 50 }],
  byEmployeeType: [],
  byGender: [{ gender: 'MALE', label: 'Nam', count: 80 }, { gender: 'FEMALE', label: 'Nữ', count: 120 }],
  byAgeGroup: [{ key: 'lt30', label: '<30', count: 20 }, { key: '30-39', label: '30–39', count: 180 }],
};

const setup = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /units': jsonResponse(200, lookupItems(['Bệnh viện A'])),
    'GET /stats/summary': jsonResponse(200, summary),
    'GET /planning/work-history/pending': jsonResponse(200, { data: [], total: 12, page: 1, pageSize: 1 }),
    'GET /system/status': jsonResponse(200, { writeGate: 'OPEN' }),
    ...extra,
  });

describe('trang Tổng quan', () => {
  it('hiện KPI, biểu đồ kèm chú giải và chỉ gọi các API thống kê/hệ thống', async () => {
    const { calls } = setup();
    renderApp('/dashboard');
    expect(await screen.findByRole('heading', { name: 'Tổng quan', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('60,0% / 40,0%')).toBeInTheDocument();
    expect(await screen.findByText('Mở')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Chuỗi cũ chờ chuẩn hóa/ })).toHaveTextContent('12');
    const gender = screen.getByRole('region', { name: 'Theo giới tính' });
    expect(within(gender).getByRole('img', { name: /Nữ 60,0%/ })).toBeInTheDocument();
    expect(within(gender).getByRole('row', { name: /Nữ.*120.*60,0%/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Khoa Nội: 150' })).toBeInTheDocument();
    expect(screen.getByText('Chưa có hồ sơ nào được mở trên trình duyệt này.')).toBeInTheDocument();
    const allowed = new Set(['/auth/me', '/health', '/units', '/stats/summary', '/planning/work-history/pending', '/system/status']);
    expect(calls.filter((call) => !allowed.has(call.path))).toEqual([]);
  });

  it('thẻ lỗi độc lập với KPI cổng ghi và liệt kê hồ sơ mở gần đây', async () => {
    window.localStorage.setItem('hr.recentProfiles', JSON.stringify([{ id: 7, staffCode: 'CB007', fullName: 'Nguyễn Thị Ánh' }]));
    setup({ 'GET /stats/summary': errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') });
    renderApp('/dashboard');
    const dept = await screen.findByRole('region', { name: 'Theo khoa/phòng' });
    expect(await within(dept).findByText(/Không tải được theo khoa\/phòng/)).toBeInTheDocument();
    expect(await screen.findByText('Mở')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nguyễn Thị Ánh/ })).toHaveAttribute('href', '/employees/7');
  });
});
