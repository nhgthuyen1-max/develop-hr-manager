import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, lookupItems, sampleFunctions } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';
import { formatPercent } from './StatCard';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const summary = (overrides: object = {}) => ({
  total: 200,
  byDepartment: [{ id: 1, code: 'KN', name: 'Khoa Nội', count: 150 }, { id: 2, code: 'KS', name: 'Khoa Sản', count: 50 }],
  byEmployeeType: [{ id: 1, code: 'VC', name: 'Viên chức', count: 200 }],
  byGender: [{ gender: 'MALE', label: 'Nam', count: 80 }, { gender: 'FEMALE', label: 'Nữ', count: 120 }],
  byAgeGroup: [
    { key: 'lt30', label: '<30', count: 20 }, { key: '30-39', label: '30–39', count: 80 }, { key: '40-49', label: '40–49', count: 60 },
    { key: '50-59', label: '50–59', count: 30 }, { key: 'gte60', label: '≥60', count: 10 },
  ],
  ...overrides,
});

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /units': jsonResponse(200, lookupItems(['Bệnh viện A', 'Bệnh viện B'])),
    'GET /functions': jsonResponse(200, { data: sampleFunctions }),
    'GET /stats/summary': jsonResponse(200, summary()),
    'GET /stats/function-field/10': jsonResponse(200, {
      field: { id: 10, key: 'hinh_thuc', label: 'Hình thức', functionId: 1, functionName: 'Khen thưởng' },
      totalEmployees: 200,
      items: [{ id: 50, code: 'BK', name: 'Bằng khen', count: 25 }, { id: 51, code: 'GK', name: 'Giấy khen', count: 0 }],
    }),
    ...extra,
  });

describe('trang thống kê', () => {
  it('hiện tổng và 4 nhóm cố định dạng bảng (Tên, Số lượng, Tỉ lệ) kèm thanh biểu đồ có aria-label', async () => {
    setup();
    renderApp('/stats');
    const dept = await screen.findByRole('region', { name: 'Theo khoa/phòng' });
    const table = await within(dept).findByRole('table');
    expect(within(table).getByText('Khoa Nội').closest('tr')).toHaveTextContent('150');
    expect(within(table).getByText('Khoa Nội').closest('tr')).toHaveTextContent('75,0%');
    expect(within(dept).getByRole('img', { name: 'Khoa Sản: 50 (25,0%)' })).toBeInTheDocument();
    for (const name of ['Theo loại nhân viên', 'Theo giới tính', 'Theo nhóm tuổi']) expect(screen.getByRole('region', { name })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Theo nhóm tuổi' })).getAllByRole('row')).toHaveLength(1 + 5 + 1);
    expect(screen.getByText('Tổng nhân sự đang làm việc').parentElement).toHaveTextContent('200');
  });

  it('lọc đơn vị gửi unitId cho cả summary và thống kê theo trường', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/stats');
    await screen.findByText('Khoa Nội');
    await user.click(screen.getByRole('combobox', { name: 'Đơn vị' }));
    await user.click(await screen.findByRole('option', { name: /Bệnh viện B/ }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/stats/summary').at(-1)?.query.unitId).toBe('2'));
    await waitFor(() => expect(calls.filter((c) => c.path === '/stats/function-field/10').at(-1)?.query.unitId).toBe('2'));
  });

  it('thẻ theo trường: chỉ liệt kê chức năng có trường danh mục lọc được, hiện số nhân sự theo từng mục', async () => {
    setup();
    renderApp('/stats');
    const card = await screen.findByRole('region', { name: 'Thống kê theo trường của chức năng' });
    const select = within(card).getByLabelText('Chức năng');
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Khen thưởng']));
    const table = await within(card).findByRole('table');
    expect(within(table).getByText('Bằng khen').closest('tr')).toHaveTextContent('25');
    expect(within(table).getByText('Giấy khen').closest('tr')).toHaveTextContent('0,0%');
  });

  it('chưa có trường danh mục lọc được: thông báo riêng', async () => {
    setup({ 'GET /functions': jsonResponse(200, { data: [sampleFunctions[1]] }) });
    renderApp('/stats');
    expect(await screen.findByText('Chưa có trường danh mục nào cho phép lọc')).toBeInTheDocument();
  });

  it('rỗng: mọi số 0 và thông báo "Chưa có nhân sự đang làm việc", không lỗi', async () => {
    setup({
      'GET /stats/summary': jsonResponse(200, summary({
        total: 0, byDepartment: [], byEmployeeType: [],
        byGender: [{ gender: 'MALE', label: 'Nam', count: 0 }, { gender: 'FEMALE', label: 'Nữ', count: 0 }],
        byAgeGroup: [{ key: 'lt30', label: '<30', count: 0 }],
      })),
    });
    renderApp('/stats');
    expect(await screen.findByText(/Chưa có nhân sự đang làm việc/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Theo giới tính' })).getAllByText('0,0%')).toHaveLength(2);
  });

  it('lỗi thẻ thống kê theo trường không làm hỏng các thẻ còn lại', async () => {
    setup({ 'GET /stats/function-field/10': errorResponse(404, 'NOT_FOUND', 'Không tìm thấy trường') });
    renderApp('/stats');
    const card = await screen.findByRole('region', { name: 'Thống kê theo trường của chức năng' });
    expect(await within(card).findByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Theo giới tính' })).getByText('Nam')).toBeInTheDocument();
  });

  it('lỗi summary: các thẻ báo lỗi có nút Thử lại', async () => {
    setup({ 'GET /stats/summary': errorResponse(500, 'INTERNAL', 'Hệ thống gặp lỗi') });
    renderApp('/stats');
    expect((await screen.findAllByRole('button', { name: 'Thử lại' })).length).toBeGreaterThanOrEqual(4);
  });
});

describe('formatPercent', () => {
  it('tổng 0 → 0,0%', () => {
    expect(formatPercent(0, 0)).toBe('0,0%');
    expect(formatPercent(1, 3)).toBe('33,3%');
  });
});
