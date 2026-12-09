import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../test/fixtures';
import { adminUser, errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const job = (id: string, extra: Record<string, unknown> = {}) => ({
  id, target: 'employees', functionId: null, functionName: null, mode: 'CREATE', duplicatePolicy: 'SKIP', fileName: `${id}.xlsx`, status: 'COMMITTED',
  totalRows: 10, validRows: 10, errorRows: 0, duplicateRows: 0, created: 8, updated: 1, unchanged: 0, skipped: 1,
  createdAt: '2026-03-05T17:30:00.000Z', expiresAt: null, committedAt: null, finishedAt: null, user: { id: 2, fullName: 'Cán Bộ Một' }, ...extra,
});
const page = (data: unknown[]) => jsonResponse(200, { data, total: data.length, page: 1, pageSize: 50 });
const detail = (extra: Record<string, unknown> = {}) => ({
  ...job('rb'), status: 'ROLLED_BACK', backupId: 'hr-1.db', failedRow: 7, rollbackMethod: 'TRANSACTION', message: 'Nhập thất bại tại dòng 7', filesAvailable: true, warnings: [],
  errors: { data: [{ row: 7, column: 'C', key: 'k', label: 'Loại bằng', value: 'DH', message: 'Mã sai' }], total: 1, page: 1, pageSize: 100 }, ...extra,
});

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /users': jsonResponse(200, { data: [adminUser, normalUser], total: 2, page: 1, pageSize: 100 }),
    'GET /imports': page([job('a'), job('rb', { status: 'ROLLED_BACK', functionId: 1, target: 'function', functionName: 'Khen thưởng' }), job('rf', { status: 'RESTORE_FAILED' })]),
    ...extra,
  });

describe('lịch sử nhập', () => {
  it('bảng có cột, chip trạng thái bằng chữ, đối tượng là tên chức năng', async () => {
    setup();
    renderApp('/import/history');
    const table = await screen.findByRole('table', { name: 'Lịch sử nhập' });
    const row = (await within(table).findByText('rb.xlsx')).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('Khen thưởng');
    expect(within(row).getByText('Đã khôi phục')).toHaveAttribute('title', 'Không dòng nào được ghi');
    expect(within(table).getByText('Khôi phục thất bại')).toBeInTheDocument();
    expect(within(table).getByText('Thành công')).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Người nhập' })).toBeInTheDocument();
  });

  it('đối tượng Danh mục: cột hiện "Danh mục: <tên>", lọc target=catalog (cả từ URL), chi tiết ghi "bỏ qua do trùng"', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'GET /imports': page([job('c1', { target: 'catalog', catalogId: 10, catalogName: 'Xếp loại lương' })]),
      'GET /imports/c1': jsonResponse(200, { ...job('c1', { target: 'catalog' }), backupId: null, failedRow: null, rollbackMethod: null, message: null, warnings: [], filesAvailable: false, errors: { data: [], total: 0, page: 1, pageSize: 100 } }),
    });
    renderApp('/import/history?target=catalog');
    const table = await screen.findByRole('table', { name: 'Lịch sử nhập' });
    expect(await within(table).findByText('Danh mục: Xếp loại lương')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/imports')?.query.target).toBe('catalog');
    expect(within(screen.getByLabelText('Đối tượng')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Tất cả', 'Hồ sơ nhân sự', 'Chức năng', 'Danh mục', 'Đào tạo, bồi dưỡng']);
    await user.click(screen.getByRole('button', { name: 'Xem chi tiết c1.xlsx' }));
    expect(await screen.findByText(/bỏ qua do trùng 1/)).toBeInTheDocument();
  });

  it('đối tượng Đào tạo: cột hiện "Đào tạo, bồi dưỡng: <loại hình>", lọc gửi target=training', async () => {
    const { calls } = setup({ 'GET /imports': page([job('t1', { target: 'training', trainingTypeName: 'Lý luận chính trị' })]) });
    renderApp('/import/history?target=training');
    const row = (await screen.findByText('t1.xlsx')).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('Đào tạo, bồi dưỡng: Lý luận chính trị');
    expect(calls.find((c) => c.path === '/imports')?.query.target).toBe('training');
  });

  it('bộ lọc trạng thái có đủ 7 mục (gồm Đã khôi phục/Thất bại/Khôi phục thất bại) và gửi status', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/import/history');
    await screen.findByRole('table', { name: 'Lịch sử nhập' });
    const select = screen.getByLabelText('Trạng thái');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Tất cả', 'Chờ xác nhận', 'Đang nhập', 'Thành công', 'Đã khôi phục', 'Thất bại', 'Khôi phục thất bại', 'Hết hạn']);
    await user.selectOptions(select, 'ROLLED_BACK');
    await waitFor(() => expect(calls.filter((c) => c.path === '/imports').at(-1)?.query.status).toBe('ROLLED_BACK'));
  });

  it('ADMIN lọc theo người nhập (gửi userId)', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/import/history');
    await user.click(await screen.findByRole('combobox', { name: 'Người nhập' }));
    await user.click(await screen.findByRole('option', { name: /Cán Bộ Một/ }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/imports').at(-1)?.query.userId).toBe('2'));
  });

  it('USER: không có cột/ô lọc "Người nhập" và không gọi danh sách tài khoản', async () => {
    const { calls } = setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/import/history');
    const table = await screen.findByRole('table', { name: 'Lịch sử nhập' });
    await within(table).findByText('a.xlsx');
    expect(within(table).queryByRole('columnheader', { name: 'Người nhập' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Người nhập' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === '/users')).toBe(false);
    expect(calls.find((c) => c.path === '/imports')?.query.userId).toBeUndefined();
  });

  it('mở chi tiết: cách hoàn tác, thông báo, mã sao lưu, lỗi + nút tải tệp lỗi', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /imports/rb': jsonResponse(200, detail({ backupPath: 'C:\\HR\\hr-1.db' })), 'GET /imports/rb/error-file': new Response('x') });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    renderApp('/import/history');
    await user.click(await screen.findByRole('button', { name: 'Xem chi tiết rb.xlsx' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết phiên nhập' });
    expect(await within(dialog).findByText('Hoàn tác giao dịch')).toBeInTheDocument();
    expect(within(dialog).getByText('Nhập thất bại tại dòng 7')).toBeInTheDocument();
    expect(within(dialog).getByText('hr-1.db')).toBeInTheDocument();
    expect(within(dialog).getByText('C:\\HR\\hr-1.db')).toBeInTheDocument();
    expect(within(dialog).getByText('Mã sai')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Tải tệp lỗi' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/imports/rb/error-file')).toBe(true));
  });

  it('?job=<id> mở sẵn chi tiết (liên kết từ nhật ký/hệ thống); 404 báo không tìm thấy phiên', async () => {
    setup({ 'GET /imports/zzz': errorResponse(404, 'NOT_FOUND', 'Không tìm thấy phiên nhập') });
    renderApp('/import/history?job=zzz');
    expect(await screen.findByText('Không tìm thấy phiên nhập.')).toBeInTheDocument();
  });

  it('rỗng: "Chưa có lần nhập nào" + nút Nhập mới; lỗi: Thử lại', async () => {
    setup({ 'GET /imports': page([]) });
    renderApp('/import/history');
    expect(await screen.findByText('Chưa có lần nhập nào')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Nhập mới' })[0]).toHaveAttribute('href', '/import');
  });

  it('lỗi tải danh sách có nút Thử lại', async () => {
    setup({ 'GET /imports': errorResponse(500, 'INTERNAL', 'Hệ thống gặp lỗi') });
    renderApp('/import/history');
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
