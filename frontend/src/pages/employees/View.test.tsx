import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuditRow } from '../../api/audit';
import { detail, layoutHandlers, ref, referenceHandlers } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const employee = detail({
  phone: '0912345678',
  dateOfBirth: '1990-01-01',
  position: ref(3, 'Điều dưỡng trưởng'),
  positionId: 3,
  note: 'Dòng 1\nDòng 2',
  department: { ...ref(1, 'Khoa Nội'), deleted: true },
});

const records = (data: Array<Record<string, unknown>>) => ({
  data: data.map((d, i) => ({ id: 100 + i, functionId: 1, employeeId: 1, staffCode: 'CB001', data: d, version: 1, createdAt: '', updatedAt: '' })),
});

const audit = (rows: Partial<AuditRow>[], total = rows.length) => ({
  data: rows.map((row, i) => ({
    id: 10 - i, createdAt: '2026-03-05T17:30:00.000Z', userId: 1, username: 'admin', userFullName: 'Quản Trị', action: 'UPDATE', entity: 'employee',
    entityId: 1, employeeId: 1, staffCode: 'CB100', employeeName: 'Nguyễn Thị Ánh', before: null, after: null, ...row,
  })),
  total,
  page: 1,
  pageSize: 25,
});

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /employees/1': jsonResponse(200, employee),
    'GET /employees/1/records': jsonResponse(200, records([{ hinh_thuc: 50, nam: 2020 }])),
    'GET /audit': jsonResponse(200, audit([])),
    ...extra,
  });

describe('trang xem hồ sơ', () => {
  it('tiêu đề "Mã CBVC — Họ tên", thông tin chỉ đọc đủ nhóm, trường trống là "—", tuổi cạnh ngày sinh', async () => {
    setup();
    renderApp('/employees/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'CB001 — Nguyễn Thị Ánh' })).toBeInTheDocument();
    const panel = screen.getByRole('tabpanel', { name: 'Thông tin chung' });
    for (const group of ['Định danh & công tác', 'Liên hệ & giấy tờ', 'Địa chỉ & phân nhóm']) expect(within(panel).getByRole('region', { name: group })).toBeInTheDocument();

    expect(within(panel).getByText('01/01/1990')).toHaveTextContent('(36 tuổi)');
    expect(within(panel).getByText('0912345678')).toBeInTheDocument();
    expect(within(panel).getByText('Điều dưỡng trưởng')).toBeInTheDocument();
    expect(within(panel).getByText('Khoa Nội').parentElement).toHaveTextContent('Khoa Nội(đã xóa)');
    expect(within(panel).getByText(/Dòng 1/)).toHaveClass('whitespace-pre-wrap');
    expect(within(panel).getAllByLabelText('Chưa có dữ liệu').length).toBeGreaterThan(3);
    expect(within(panel).queryByText('Ngày nghỉ việc')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('có nút Sửa hồ sơ dẫn tới trang sửa', async () => {
    setup();
    const user = userEvent.setup();
    const { router } = renderApp('/employees/1');
    await user.click(await screen.findByRole('link', { name: 'Sửa hồ sơ' }));
    expect(router.state.location.pathname).toBe('/employees/1/edit');
  });

  it('tab chức năng chỉ đọc: có dữ liệu nhưng không có nút thêm/sửa/xóa', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees/1');
    await user.click(await screen.findByRole('tab', { name: /^Khen thưởng/ }));
    const table = await screen.findByRole('table', { name: 'Bản ghi Khen thưởng' });
    expect(await within(table).findByText(/Bằng khen/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thêm bản ghi|Sửa bản ghi|Xóa bản ghi/ })).not.toBeInTheDocument();
  });

  it('tab chức năng rỗng chỉ hiện "Chưa có dữ liệu" không có nút thêm', async () => {
    setup({ 'GET /employees/1/records': jsonResponse(200, { data: [] }) });
    const user = userEvent.setup();
    renderApp('/employees/1');
    await user.click(await screen.findByRole('tab', { name: /^Khen thưởng/ }));
    expect(await screen.findByText('Chưa có dữ liệu')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm bản ghi' })).not.toBeInTheDocument();
  });

  it('USER: không có tab Lịch sử, không có menu xóa hồ sơ, không gọi /audit', async () => {
    const { calls } = setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/employees/1');
    await screen.findByRole('heading', { level: 1, name: /CB001/ });
    await screen.findByRole('tab', { name: 'Khen thưởng' });
    expect(screen.queryByRole('tab', { name: 'Lịch sử thay đổi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === '/audit')).toBe(false);
  });

  it('ADMIN: lịch sử thay đổi gồm lần đổi mã, giờ VN, xem diff trước/sau', async () => {
    const { calls } = setup({
      'GET /audit': jsonResponse(
        200,
        audit([
          { id: 9, action: 'UPDATE', before: { staffCode: 'CB001' }, after: { staffCode: 'CB100' } },
          { id: 8, action: 'UPDATE', before: { phone: null, alias: 'A' }, after: { phone: '0912345678', alias: 'B' } },
          { id: 7, action: 'CREATE', before: null, after: null },
        ]),
      ),
    });
    const user = userEvent.setup();
    renderApp('/employees/1');
    await user.click(await screen.findByRole('tab', { name: 'Lịch sử thay đổi' }));
    const table = await screen.findByRole('table', { name: 'Lịch sử thay đổi' });
    expect(calls.find((c) => c.path === '/audit')?.query).toMatchObject({ employeeId: '1', page: '1' });
    expect(await within(table).findByText('Mã CBVC: CB001 → CB100')).toBeInTheDocument();
    expect(within(table).getAllByText('06/03/2026 00:30')).toHaveLength(3);
    expect(within(table).getAllByText('Quản Trị')).toHaveLength(3);
    expect(within(table).getByText('Tạo')).toBeInTheDocument();

    const diffButtons = within(table).getAllByRole('button', { name: 'Xem thay đổi' });
    expect(diffButtons).toHaveLength(2);
    await user.click(diffButtons[1]);
    const dialog = await screen.findByRole('dialog', { name: 'Thay đổi' });
    const rows = within(dialog).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(rows).toEqual(['phone—0912345678', 'aliasAB']);
  });

  it('lịch sử rỗng và lỗi tải có trạng thái riêng', async () => {
    let fail = true;
    setup({ 'GET /audit': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi') : jsonResponse(200, audit([]))) });
    const user = userEvent.setup();
    renderApp('/employees/1');
    await user.click(await screen.findByRole('tab', { name: 'Lịch sử thay đổi' }));
    expect(await screen.findByText(/Không tải được lịch sử thay đổi/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa có thay đổi nào')).toBeInTheDocument();
  });

  it('ADMIN xóa hồ sơ qua hộp 2 bước (gõ Mã CBVC) rồi về danh sách', async () => {
    const { calls } = setup({
      'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'CB001', impact: 'Hồ sơ có 1 bản ghi chức năng' }),
      'DELETE /employees/1': jsonResponse(200, { id: 1, deleted: true }),
      'GET /employees': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 50 }),
    });
    const user = userEvent.setup();
    const { router } = renderApp('/employees/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm' }));
    await user.click(screen.getByRole('menuitem', { name: 'Xóa hồ sơ' }));
    expect(await screen.findByText(/Hồ sơ có 1 bản ghi chức năng/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await user.type(screen.getByLabelText('Nhập lại để xác nhận'), 'CB001');
    await user.click(screen.getByRole('button', { name: 'Xóa khỏi danh sách' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/employees'));
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'employee', id: 1 });
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/employees/1')).toBe(true);
  });

  it('id lạ/đã xóa → trang không tìm thấy hồ sơ; id không phải số cũng vậy', async () => {
    mockApi({ ...layoutHandlers(), 'GET /employees/99': errorResponse(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa') });
    const first = renderApp('/employees/99');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy hồ sơ' })).toBeInTheDocument();
    expect(screen.getByText(/có thể đã bị xóa/)).toBeInTheDocument();
    first.unmount();
    renderApp('/employees/abc');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy hồ sơ' })).toBeInTheDocument();
  });

  it('lỗi khác 404 hiện khối lỗi + Thử lại', async () => {
    setup({ 'GET /employees/1': errorResponse(500, 'INTERNAL', 'Lỗi') });
    renderApp('/employees/1');
    expect(await screen.findByText('Không tải được hồ sơ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
