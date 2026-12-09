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
const catalog = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, description: null, sortOrder: id, isActive: true, isSystem: false, origin: 'CUSTOM', originFunction: null, version: 1, deleted: false, itemCount: 0, fieldCount: 0, ...extra,
});
const CATALOGS = [
  catalog(1, 'POSITION', 'Chức vụ', { isSystem: true, origin: 'SYSTEM', itemCount: 3 }),
  catalog(2, 'ETHNICITY', 'Dân tộc', { isSystem: true, origin: 'SYSTEM' }),
];

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /lookup-catalogs': list(CATALOGS),
    'GET /functions': list([]),
    'GET /units': list([item(1, 'BVA', 'Bệnh viện A'), item(2, 'BVB', 'Bệnh viện B', { isActive: false })]),
    'GET /departments': list([{ ...item(7, 'KN', 'Khoa Nội'), unitId: 1 }]),
    'GET /lookups/POSITION': list([item(3, 'DD', 'Điều dưỡng'), item(4, 'BS', 'Bác sĩ cũ', { isActive: false })]),
    ...extra,
  });

const listNav = async () => within(await screen.findByRole('navigation', { name: 'Danh sách danh mục' }));
const pick = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await (await listNav()).findByRole('button', { name: new RegExp(`^(\\(danh mục hệ thống\\))?${name}`) }));

describe('danh mục chung (admin)', () => {
  it('mặc định ở chế độ ?c=@unit: hiện đơn vị, ẩn mục đã ẩn', async () => {
    setup();
    renderApp('/admin/catalogs?c=@unit');
    const table = await screen.findByRole('table', { name: 'Danh sách Đơn vị' });
    expect(await within(table).findByText('Bệnh viện A')).toBeInTheDocument();
    expect(within(table).queryByText('Bệnh viện B')).not.toBeInTheDocument();
  });

  it('"Hiện mục đã ẩn" hiện thêm mục có chip "Đã ẩn"', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/admin/catalogs?c=@unit');
    await screen.findByText('Bệnh viện A');
    await user.click(screen.getByLabelText('Hiện mục đã ẩn'));
    expect(screen.getByText('Bệnh viện B')).toBeInTheDocument();
    expect(screen.getByText('Đã ẩn')).toBeInTheDocument();
  });

  it('đổi nhóm sang Chức vụ gọi /lookups/POSITION; rỗng hiện "Nhóm này chưa có mục nào"', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /lookups/ETHNICITY': list([]) });
    renderApp('/admin/catalogs?c=@unit');
    await pick(user, 'Chức vụ');
    expect(await screen.findByText('Điều dưỡng')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/lookups/POSITION')).toBe(true);
    await pick(user, 'Dân tộc');
    expect(await screen.findByText('Nhóm này chưa có mục nào')).toBeInTheDocument();
  });

  it('Khoa/phòng: phải chọn đơn vị mới xem/thêm, gọi /departments?unitId=', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/admin/catalogs?c=@unit');
    await pick(user, 'Khoa/phòng');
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
    renderApp('/admin/catalogs?c=@unit');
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
    renderApp('/admin/catalogs?c=@unit');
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
    renderApp('/admin/catalogs?c=@unit');
    await user.click(await screen.findByRole('switch', { name: 'Hiển thị Bệnh viện A' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false }));
  });

  it('xóa mục danh mục chung: delete-request entity lookup (2 bước) và lỗi 409 hiển thị rõ', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /delete-requests': errorResponse(409, 'CONFLICT', 'Đơn vị còn 2 khoa/phòng chưa xóa, hãy xóa các khoa/phòng trước') });
    renderApp('/admin/catalogs?c=@unit');
    await user.click(await screen.findByRole('button', { name: 'Xóa Bệnh viện A' }));
    expect(await screen.findByText(/Đơn vị còn 2 khoa\/phòng chưa xóa/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'unit', id: 1 });
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
  });

  it('xóa mục Chức vụ gửi entity lookup', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'DD', impact: 'Đang được 5 hồ sơ sử dụng' }) });
    renderApp('/admin/catalogs?c=@unit');
    await pick(user, 'Chức vụ');
    await user.click(await screen.findByRole('button', { name: 'Xóa Điều dưỡng' }));
    expect(await screen.findByText(/Đang được 5 hồ sơ sử dụng/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'lookup', id: 3 });
  });

  it('lỗi tải: hiện thông báo và nút Thử lại', async () => {
    setup({ 'GET /units': errorResponse(500, 'INTERNAL', 'Hệ thống gặp lỗi') });
    renderApp('/admin/catalogs?c=@unit');
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});

describe('danh mục Chức vụ: cấp bậc và mục hệ thống "Không"', () => {
  const positions = [
    item(1, 'KHONG', 'Không', { sortOrder: 0, rankLevel: null, isSystem: true }),
    item(3, 'TRUONGKHOA', 'Trưởng khoa', { rankLevel: 3, isSystem: false }),
    item(4, 'NHANVIEN', 'Nhân viên', { rankLevel: null, isSystem: false }),
  ];
  const openPositions = async (user: ReturnType<typeof userEvent.setup>, extra: Handlers = {}) => {
    const mocks = setup({ 'GET /lookups/POSITION': list(positions), ...extra });
    renderApp('/admin/catalogs?c=@unit');
    await pick(user, 'Chức vụ');
    await screen.findByText('Trưởng khoa');
    return mocks;
  };

  it('chỉ nhóm Chức vụ có cột Cấp bậc (Cấp N / Chưa có cấp / Không áp dụng) và dòng đếm chức vụ chưa có cấp', async () => {
    const user = userEvent.setup();
    await openPositions(user);
    const table = screen.getByRole('table', { name: 'Danh sách Chức vụ' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mã', 'Tên', 'Cấp bậc', 'Thứ tự', 'Hiển thị', 'Thao tác']);
    expect(within(within(table).getByText('Trưởng khoa').closest('tr') as HTMLElement).getByText('Cấp 3')).toBeInTheDocument();
    expect(within(within(table).getByText('Nhân viên').closest('tr') as HTMLElement).getByText('Chưa có cấp')).toBeInTheDocument();
    expect(within(within(table).getAllByText('Không')[0].closest('tr') as HTMLElement).getByText('Không áp dụng')).toBeInTheDocument();
    expect(screen.getByText(/Cấp 1 là thấp nhất\. 1 chức vụ chưa có cấp bậc\./)).toBeInTheDocument();
    await pick(user, 'Dân tộc');
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: 'Cấp bậc' })).not.toBeInTheDocument());
  });

  it('mục "Không": chip Mục hệ thống, khóa ẩn và xóa, modal chỉ cho đổi tên (ô cấp bậc bị khóa)', async () => {
    const user = userEvent.setup();
    await openPositions(user);
    const row = within(screen.getByRole('table', { name: 'Danh sách Chức vụ' })).getAllByText('Không')[0].closest('tr') as HTMLElement;
    expect(within(row).getByText('Mục hệ thống')).toBeInTheDocument();
    expect(within(row).getByRole('switch', { name: 'Hiển thị Không' })).toBeDisabled();
    expect(within(row).getByRole('button', { name: 'Xóa Không — mục hệ thống không xóa được' })).toBeDisabled();
    await user.click(within(row).getByRole('button', { name: 'Sửa Không' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Cấp bậc')).toBeDisabled();
    expect(within(dialog).getByText('Mục "Không" không có cấp bậc.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Tên/)).toBeEnabled();
  });

  it('sửa cấp bậc: PATCH gửi rankLevel; xóa trắng gửi null kèm cảnh báo; ngoài 1–20 bị chặn ở client', async () => {
    const user = userEvent.setup();
    const { calls } = await openPositions(user, { 'PATCH /lookups/POSITION/3': jsonResponse(200, positions[1]) });
    await user.click(screen.getByRole('button', { name: 'Sửa Trưởng khoa' }));
    const dialog = await screen.findByRole('dialog');
    const rank = within(dialog).getByLabelText('Cấp bậc');
    expect(rank).toHaveValue('3');
    await user.clear(rank);
    expect(within(dialog).getByText(/không còn cấp bậc sẽ không chọn được/)).toBeInTheDocument();
    await user.type(rank, '25');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Cấp bậc từ 1 đến 20')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
    await user.clear(rank);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Trưởng khoa', sortOrder: 3, isActive: true, rankLevel: null });
  });

  it('thêm chức vụ có cấp: tạo rồi PATCH rankLevel; lỗi 400 của backend hiện dưới ô Cấp bậc', async () => {
    const user = userEvent.setup();
    const { calls } = await openPositions(user, {
      'POST /lookups/POSITION': jsonResponse(201, item(9, 'PHOGD', 'Phó giám đốc')),
      'PATCH /lookups/POSITION/9': errorResponse(400, 'VALIDATION_ERROR', 'Cấp bậc không hợp lệ', { rankLevel: 'Cấp bậc phải từ 1 đến 20' }),
    });
    await user.click(screen.getByRole('button', { name: 'Thêm' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Mã/), 'PHOGD');
    await user.type(within(dialog).getByLabelText(/^Tên/), 'Phó giám đốc');
    await user.type(within(dialog).getByLabelText('Cấp bậc'), '4');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Cấp bậc phải từ 1 đến 20')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).not.toHaveProperty('rankLevel');
    expect(calls.find((c) => c.method === 'PATCH' && c.path === '/lookups/POSITION/9')?.body).toEqual({ rankLevel: 4 });
  });
});
