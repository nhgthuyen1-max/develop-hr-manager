import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuditRow } from '../../../api/audit';
import { layoutHandlers } from '../../../test/fixtures';
import { adminUser, errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const row = (id: number, extra: Partial<AuditRow> = {}): AuditRow => ({
  id, createdAt: '2026-03-05T17:30:00.000Z', userId: 1, username: 'admin', userFullName: 'Quản Trị', action: 'UPDATE', entity: 'employee',
  entityId: 1, employeeId: 1, staffCode: 'CB100', employeeName: 'Nguyễn Thị Ánh', before: { phone: '091' }, after: { phone: '092' }, ...extra,
});
const page = (data: AuditRow[]) => jsonResponse(200, { data, total: data.length, page: 1, pageSize: 50 });

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /users': jsonResponse(200, { data: [adminUser], total: 1, page: 1, pageSize: 100 }),
    'GET /audit': page([
      row(3, { action: 'IMPORT', entity: 'import', entityId: 8, employeeId: null, staffCode: null, employeeName: null, before: null, after: { fileName: 'cb.xlsx', created: 5, updated: 1, backupId: 'hr-1.db' } }),
      row(2, { action: 'IMPORT_ROLLBACK', entity: 'import', entityId: 9, employeeId: null, staffCode: null, employeeName: null, before: null, after: { message: 'Dòng 4 sai', reason: 'ROW_ERROR' } }),
      row(1),
    ]),
    ...extra,
  });

describe('trang nhật ký', () => {
  it('bảng hiện hành động IMPORT/IMPORT_ROLLBACK, nhân sự dạng "Mã — Họ tên", tóm tắt', async () => {
    setup();
    renderApp('/admin/audit');
    const table = await screen.findByRole('table', { name: 'Nhật ký thay đổi' });
    expect(await within(table).findByText('Nhập Excel', { selector: 'td span' })).toBeInTheDocument();
    expect(within(table).getByText('Hoàn tác nhập Excel', { selector: 'td span' })).toBeInTheDocument();
    expect(within(table).getByText(/cb.xlsx: thêm 5, cập nhật 1/)).toBeInTheDocument();
    expect(within(table).getByText(/Hoàn tác: Dòng 4 sai/)).toBeInTheDocument();
    expect(within(table).getByText('CB100').closest('td')).toHaveTextContent('CB100 — Nguyễn Thị Ánh');
  });

  it('bộ lọc: Mã CBVC, hành động IMPORT, ngày — gửi đúng tham số và đồng bộ URL', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    const { router } = renderApp('/admin/audit');
    await screen.findByRole('table', { name: 'Nhật ký thay đổi' });
    expect(within(screen.getByLabelText('Hành động')).getAllByRole('option').map((o) => o.textContent)).toContain('Nhập Excel');
    await user.selectOptions(screen.getByLabelText('Hành động'), 'IMPORT_ROLLBACK');
    await user.type(screen.getByLabelText('Mã CBVC'), 'cb100');
    await user.type(screen.getByLabelText('Từ ngày'), '01032026');
    await waitFor(() => {
      const last = calls.filter((c) => c.path === '/audit').at(-1)?.query;
      expect(last).toMatchObject({ action: 'IMPORT_ROLLBACK', staffCode: 'cb100', from: '2026-03-01' });
    });
    expect(router.state.location.search).toContain('action=IMPORT_ROLLBACK');
  });

  it('đọc bộ lọc employeeId từ URL (đi từ hồ sơ)', async () => {
    const { calls } = setup();
    renderApp('/admin/audit?employeeId=7');
    await screen.findByRole('table', { name: 'Nhật ký thay đổi' });
    expect(calls.find((c) => c.path === '/audit')?.query.employeeId).toBe('7');
  });

  it('xem chi tiết: bảng Trường | Trước | Sau và liên kết tới phiên nhập', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/admin/audit');
    await user.click(await screen.findByRole('button', { name: 'Xem chi tiết nhật ký 3' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thay đổi' });
    expect(within(dialog).getByText('Tên tệp')).toBeInTheDocument();
    expect(within(dialog).getByText('cb.xlsx')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Mở phiên nhập #8' })).toHaveAttribute('href', '/import/history?job=8');
  });

  it('rỗng có bộ lọc: "Không có bản ghi nhật ký phù hợp" + Xóa bộ lọc', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /audit': page([]) });
    renderApp('/admin/audit?action=IMPORT');
    expect(await screen.findByText('Không có bản ghi nhật ký phù hợp')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Xóa bộ lọc' });
    await user.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(calls.filter((c) => c.path === '/audit').at(-1)?.query.action).toBeUndefined());
  });

  it('400 (Mã CBVC không có) hiện dưới ô', async () => {
    setup({ 'GET /audit': errorResponse(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { from: 'Ngày phải có dạng YYYY-MM-DD hợp lệ' }) });
    renderApp('/admin/audit?from=2026-03-01');
    expect(await screen.findByText('Ngày phải có dạng YYYY-MM-DD hợp lệ')).toBeInTheDocument();
  });

  it('lỗi tải có nút Thử lại', async () => {
    setup({ 'GET /audit': errorResponse(500, 'INTERNAL', 'Hệ thống gặp lỗi') });
    renderApp('/admin/audit');
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
