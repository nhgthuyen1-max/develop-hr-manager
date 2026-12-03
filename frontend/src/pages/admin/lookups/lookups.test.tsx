import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const item = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({ id, code, name, sortOrder: id, isActive: true, deleted: false, ...extra });
const list = (data: unknown[]) => jsonResponse(200, { data, total: data.length });

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /lookups/types': jsonResponse(200, { data: [{ type: 'POSITION', label: 'Chức vụ' }, { type: 'ETHNICITY', label: 'Dân tộc' }] }),
    'GET /units': list([item(1, 'BVA', 'Bệnh viện A'), item(2, 'BVB', 'Bệnh viện B', { isActive: false })]),
    'GET /departments': list([{ ...item(7, 'KN', 'Khoa Nội'), unitId: 1 }]),
    'GET /lookups/POSITION': list([item(3, 'DD', 'Điều dưỡng'), item(4, 'BS', 'Bác sĩ cũ', { isActive: false })]),
    ...extra,
  });

describe('danh mục chung (admin)', () => {
  it('nhóm bên trái gồm Đơn vị, Khoa/phòng và các loại từ /lookups/types; mặc định hiện đơn vị, ẩn mục đã ẩn', async () => {
    setup();
    renderApp('/admin/lookups');
    const nav = await screen.findByRole('navigation', { name: 'Nhóm danh mục' });
    await waitFor(() => expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Đơn vị', 'Khoa/phòng', 'Chức vụ', 'Dân tộc']));
    const table = await screen.findByRole('table', { name: 'Danh sách Đơn vị' });
    expect(await within(table).findByText('Bệnh viện A')).toBeInTheDocument();
    expect(within(table).queryByText('Bệnh viện B')).not.toBeInTheDocument();
  });

  it('"Hiện mục đã ẩn" hiện thêm mục có chip "Đã ẩn"', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/admin/lookups');
    await screen.findByText('Bệnh viện A');
    await user.click(screen.getByLabelText('Hiện mục đã ẩn'));
    expect(screen.getByText('Bệnh viện B')).toBeInTheDocument();
    expect(screen.getByText('Đã ẩn')).toBeInTheDocument();
  });

  it('đổi nhóm sang Chức vụ gọi /lookups/POSITION; rỗng hiện "Nhóm này chưa có mục nào"', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /lookups/ETHNICITY': list([]) });
    renderApp('/admin/lookups');
    await user.click(await screen.findByRole('button', { name: 'Chức vụ' }));
    expect(await screen.findByText('Điều dưỡng')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/lookups/POSITION')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Dân tộc' }));
    expect(await screen.findByText('Nhóm này chưa có mục nào')).toBeInTheDocument();
  });

  it('Khoa/phòng: phải chọn đơn vị mới xem/thêm, gọi /departments?unitId=', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/admin/lookups');
    await user.click(await screen.findByRole('button', { name: 'Khoa/phòng' }));
    expect(await screen.findByText('Chọn đơn vị để xem khoa/phòng')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Thêm' }).every((b) => b.hasAttribute('disabled'))).toBe(true);
    await user.click(screen.getByRole('combobox', { name: 'Đơn vị' }));
    await user.click(await screen.findByRole('option', { name: /Bệnh viện A/ }));
    expect(await screen.findByText('Khoa Nội')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/departments').at(-1)?.query.unitId).toBe('1');
  });

  it('thêm mục: validate thiếu mã/tên; gửi POST đúng thân; 409 mã trùng hiện dưới ô Mã', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /units': errorResponse(409, 'CONFLICT', 'Mã "BVA" đã tồn tại', { code: 'Mã đã tồn tại (có thể nằm trong Thùng rác)' }) });
    renderApp('/admin/lookups');
    await screen.findByText('Bệnh viện A');
    await user.click(screen.getAllByRole('button', { name: 'Thêm' })[0]);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(within(dialog).getByText('Mã là bắt buộc')).toBeInTheDocument();
    expect(within(dialog).getByText('Tên là bắt buộc')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.type(within(dialog).getByLabelText(/^Mã/), 'BVA');
    await user.type(within(dialog).getByLabelText(/^Tên/), 'Bệnh viện mới');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText(/Thùng rác/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ code: 'BVA', name: 'Bệnh viện mới', isActive: true });
  });

  it('sửa: mã bị khóa, PATCH chỉ gửi tên/thứ tự/isActive', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /units/1': jsonResponse(200, item(1, 'BVA', 'Bệnh viện A2')) });
    renderApp('/admin/lookups');
    await user.click(await screen.findByRole('button', { name: 'Sửa Bệnh viện A' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/^Mã/)).toHaveAttribute('readonly');
    await user.clear(within(dialog).getByLabelText(/^Tên/));
    await user.type(within(dialog).getByLabelText(/^Tên/), 'Bệnh viện A2');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Bệnh viện A2', sortOrder: 1, isActive: true }));
  });

  it('switch Hiển thị gửi PATCH isActive', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /units/1': jsonResponse(200, item(1, 'BVA', 'Bệnh viện A', { isActive: false })) });
    renderApp('/admin/lookups');
    await user.click(await screen.findByRole('switch', { name: 'Hiển thị Bệnh viện A' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false }));
  });

  it('xóa mục danh mục chung: delete-request entity lookup (2 bước) và lỗi 409 hiển thị rõ', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /delete-requests': errorResponse(409, 'CONFLICT', 'Đơn vị còn 2 khoa/phòng chưa xóa, hãy xóa các khoa/phòng trước') });
    renderApp('/admin/lookups');
    await user.click(await screen.findByRole('button', { name: 'Xóa Bệnh viện A' }));
    expect(await screen.findByText(/Đơn vị còn 2 khoa\/phòng chưa xóa/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'unit', id: 1 });
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
  });

  it('xóa mục Chức vụ gửi entity lookup', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'DD', impact: 'Đang được 5 hồ sơ sử dụng' }) });
    renderApp('/admin/lookups');
    await user.click(await screen.findByRole('button', { name: 'Chức vụ' }));
    await user.click(await screen.findByRole('button', { name: 'Xóa Điều dưỡng' }));
    expect(await screen.findByText(/Đang được 5 hồ sơ sử dụng/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'lookup', id: 3 });
  });

  it('lỗi tải: hiện thông báo và nút Thử lại', async () => {
    setup({ 'GET /units': errorResponse(500, 'INTERNAL', 'Hệ thống gặp lỗi') });
    renderApp('/admin/lookups');
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
