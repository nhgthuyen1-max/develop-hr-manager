import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];
const list = (data: unknown[]) => jsonResponse(200, { data, total: data.length });
const catalog = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, description: null, sortOrder: id, isActive: true, isSystem: false, origin: 'CUSTOM', originFunction: null, version: 3, deleted: false, itemCount: 0, fieldCount: 0, ...extra,
});
const CATALOGS = [
  catalog(1, 'POSITION', 'Chức vụ', { isSystem: true, origin: 'SYSTEM', itemCount: 9 }),
  catalog(10, 'XEP_LOAI_LUONG', 'Xếp loại lương', { itemCount: 2, description: 'Nhóm xếp loại' }),
  catalog(11, 'LOAI_BANG', 'Loại bằng', { origin: 'FUNCTION', originFunction: { id: 4, code: 'trinh_do', name: 'Trình độ chuyên môn' }, itemCount: 5 }),
  catalog(12, 'CU', 'Danh mục cũ', { isActive: false }),
];

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /lookup-catalogs': list(CATALOGS),
    'GET /functions': jsonResponse(200, { data: [{ id: 4, code: 'dien_bien_luong', name: 'Diễn biến lương', description: null, sortOrder: 1, isActive: true, fields: [], catalogs: [] }] }),
    'GET /lookups/XEP_LOAI_LUONG': list([]),
    'GET /lookups/POSITION': list([]),
    'GET /lookups/LOAI_BANG': list([]),
    ...extra,
  });

const nav = async () => within(await screen.findByRole('navigation', { name: 'Danh sách danh mục' }));
const panel = (name: string) => screen.findByRole('region', { name });
const openMenu = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: 'Thao tác khác' }));

describe('trang Danh mục: cột trái', () => {
  it('chia 3 nhóm; danh mục hệ thống có chữ ẩn, danh mục từ chức năng có dòng phụ; mặc định chọn danh mục tùy biến đầu tiên; ẩn danh mục đã ẩn', async () => {
    setup();
    renderApp('/admin/catalogs');
    const list = await nav();
    expect(await list.findByRole('heading', { name: 'ĐƠN VỊ, KHOA/PHÒNG' })).toBeInTheDocument();
    expect(list.getByRole('heading', { name: 'DANH MỤC HỆ THỐNG' })).toBeInTheDocument();
    expect(list.getByRole('heading', { name: 'DANH MỤC TÙY BIẾN' })).toBeInTheDocument();
    expect(list.getByRole('button', { name: /\(danh mục hệ thống\)Chức vụ/ })).toBeInTheDocument();
    expect(list.getByText('từ chức năng Trình độ chuyên môn')).toBeInTheDocument();
    expect(list.queryByText('Danh mục cũ')).not.toBeInTheDocument();
    expect(list.getByRole('button', { name: /Xếp loại lương/ })).toHaveAttribute('aria-current', 'true');
    expect(await panel('Xếp loại lương')).toBeInTheDocument();
  });

  it('tìm không dấu theo tên/mã; không khớp hiện "Xóa tìm kiếm"; công tắc hiện danh mục đã ẩn', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/admin/catalogs');
    const list = await nav();
    await user.type(await list.findByRole('searchbox', { name: 'Tìm danh mục' }), 'xep loai');
    expect(list.getByRole('button', { name: /Xếp loại lương/ })).toBeInTheDocument();
    expect(list.queryByRole('button', { name: /Chức vụ/ })).not.toBeInTheDocument();
    await user.clear(list.getByRole('searchbox'));
    await user.type(list.getByRole('searchbox'), 'zzz');
    expect(list.getByText(/Không có danh mục khớp "zzz"/)).toBeInTheDocument();
    await user.click(list.getByRole('button', { name: 'Xóa tìm kiếm' }));
    await user.click(list.getByLabelText('Hiện danh mục đã ẩn'));
    expect(list.getByText('Danh mục cũ')).toBeInTheDocument();
  });

  it('chọn mục đổi ?c= và gọi biểu ghi của danh mục đó; c không tồn tại báo không tìm thấy', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    const { router } = renderApp('/admin/catalogs');
    await user.click(await (await nav()).findByRole('button', { name: /Loại bằng/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?c=LOAI_BANG&tab=items'));
    await waitFor(() => expect(calls.some((c) => c.path === '/lookups/LOAI_BANG')).toBe(true));
    expect(await panel('Loại bằng')).toHaveTextContent('Từ chức năng Trình độ chuyên môn');
  });

  it('?c=XYZ: "Danh mục không tồn tại hoặc đã bị xóa." kèm liên kết về danh sách', async () => {
    setup();
    renderApp('/admin/catalogs?c=XYZ');
    expect(await screen.findByText('Danh mục không tồn tại hoặc đã bị xóa.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về danh sách danh mục' })).toHaveAttribute('href', '/admin/catalogs');
  });

  it('lỗi tải danh sách: panel có ErrorState và cột trái có nút Thử lại', async () => {
    setup({ 'GET /lookup-catalogs': errorResponse(500, 'INTERNAL', 'Hệ thống gặp lỗi') });
    renderApp('/admin/catalogs');
    expect(await screen.findByText('Không tải được danh mục')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Thử lại' }).length).toBe(2);
  });
});

describe('trang Danh mục: tạo/sửa', () => {
  it('Tạo danh mục: mã tự sinh từ tên (sửa tay thì ngừng đồng bộ, có "Sinh lại từ tên"), POST đúng thân, rồi chọn danh mục mới ở tab Trường', async () => {
    const user = userEvent.setup();
    const created = catalog(20, 'BAC_LUONG', 'Bậc lương');
    const { calls } = setup({ 'POST /lookup-catalogs': jsonResponse(201, created) });
    const { router } = renderApp('/admin/catalogs');
    await user.click(await screen.findByRole('button', { name: 'Tạo danh mục' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo danh mục' });
    await user.type(within(dialog).getByLabelText(/^Tên danh mục/), 'Bậc lương');
    expect(within(dialog).getByLabelText(/^Mã danh mục/)).toHaveValue('BAC_LUONG');
    expect(within(dialog).getByText('BAC_LUONG', { selector: 'code' })).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Mã danh mục/), 'x');
    await user.type(within(dialog).getByLabelText(/^Tên danh mục/), ' 2');
    expect(within(dialog).getByLabelText(/^Mã danh mục/)).toHaveValue('BAC_LUONGX');
    await user.click(within(dialog).getByRole('button', { name: 'Sinh lại từ tên' }));
    expect(within(dialog).getByLabelText(/^Mã danh mục/)).toHaveValue('BAC_LUONG_2');
    await user.clear(within(dialog).getByLabelText(/^Tên danh mục/));
    await user.type(within(dialog).getByLabelText(/^Tên danh mục/), 'Bậc lương');
    await user.type(within(dialog).getByLabelText('Mô tả'), 'Bảng bậc');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Bậc lương', code: 'BAC_LUONG', description: 'Bảng bậc' }));
    await waitFor(() => expect(router.state.location.search).toBe('?c=BAC_LUONG&tab=fields'));
    expect(await screen.findByText('Đã tạo danh mục "Bậc lương"')).toBeInTheDocument();
  });

  it('Tạo danh mục: Esc khi chưa sửa đóng ngay; Esc khi đã gõ dở hỏi lại — Tiếp tục sửa giữ nguyên, Bỏ thay đổi mới đóng', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/admin/catalogs');
    await user.click(await screen.findByRole('button', { name: 'Tạo danh mục' }));
    await screen.findByRole('dialog', { name: 'Tạo danh mục' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tạo danh mục' })).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Tạo danh mục' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo danh mục' });
    await user.type(within(dialog).getByLabelText(/^Tên danh mục/), 'Bậc lương');
    await user.keyboard('{Escape}');
    const confirm = await screen.findByRole('alertdialog', { name: 'Bạn có thay đổi chưa lưu' });
    await user.click(within(confirm).getByRole('button', { name: 'Tiếp tục sửa' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(within(screen.getByRole('dialog', { name: 'Tạo danh mục' })).getByLabelText(/^Tên danh mục/)).toHaveValue('Bậc lương');

    await user.click(within(screen.getByRole('dialog', { name: 'Tạo danh mục' })).getByRole('button', { name: 'Hủy' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Bỏ thay đổi' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tạo danh mục' })).not.toBeInTheDocument());
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('Tạo danh mục: kiểm tra phía client (tên trống, mã sai mẫu) và hiện lỗi 409 trùng tên kèm liên kết Thùng rác', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'POST /lookup-catalogs': errorResponse(409, 'CONFLICT', 'Tên trùng', { name: 'Tên đã tồn tại (thuộc danh mục đã xóa, hãy khôi phục từ Thùng rác)' }),
    });
    renderApp('/admin/catalogs');
    await user.click(await screen.findByRole('button', { name: 'Tạo danh mục' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(within(dialog).getByText('Nhập tên danh mục (tối đa 100 ký tự).')).toBeInTheDocument();
    expect(within(dialog).getByText(/Mã gồm chữ in hoa A–Z/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await user.type(within(dialog).getByLabelText(/^Tên danh mục/), 'Loại bằng');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText(/Danh mục cùng tên đang ở Thùng rác/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Mở Thùng rác' })).toHaveAttribute('href', '/admin/trash');
  });

  it('Tạo danh mục: 409 quá 200 danh mục hiện Callout cảnh báo', async () => {
    const user = userEvent.setup();
    setup({ 'POST /lookup-catalogs': errorResponse(409, 'CONFLICT', 'Tối đa 200 danh mục') });
    renderApp('/admin/catalogs');
    await user.click(await screen.findByRole('button', { name: 'Tạo danh mục' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Tên danh mục/), 'Thêm');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText(/Đã đạt tối đa 200 danh mục/)).toBeInTheDocument();
  });

  it('Sửa: mã khóa, PATCH gửi version và không gửi code; 409 VERSION_CONFLICT mở hộp xung đột', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'PATCH /lookup-catalogs/10': errorResponse(409, 'VERSION_CONFLICT', 'Danh mục đã được người khác thay đổi'),
      'GET /lookup-catalogs/10': jsonResponse(200, { ...catalog(10, 'XEP_LOAI_LUONG', 'Xếp loại (mới)', { version: 4 }), fields: [] }),
    });
    renderApp('/admin/catalogs');
    await user.click(await screen.findByRole('button', { name: 'Sửa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa danh mục' });
    expect(within(dialog).getByLabelText(/^Mã danh mục/)).toHaveAttribute('readonly');
    await user.clear(within(dialog).getByLabelText(/^Tên danh mục/));
    await user.type(within(dialog).getByLabelText(/^Tên danh mục/), 'Xếp loại 2');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Xếp loại 2', description: 'Nhóm xếp loại', sortOrder: 10, isActive: true, version: 3 }));
    await user.click(await screen.findByRole('button', { name: 'Tải lại danh mục' }));
    await waitFor(() => expect(within(dialog).getByLabelText(/^Tên danh mục/)).toHaveValue('Xếp loại (mới)'));
  });
});

describe('trang Danh mục: hệ thống, ẩn, xóa, nơi dùng', () => {
  it('danh mục hệ thống: Ẩn/Xóa aria-disabled kèm giải thích, bấm không gọi API; Sửa không có công tắc Hiển thị', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/admin/catalogs?c=POSITION');
    expect(await screen.findByText(/Danh mục hệ thống gắn với cột trong hồ sơ nhân sự/)).toBeInTheDocument();
    await openMenu(user);
    const hide = screen.getByRole('menuitem', { name: 'Ẩn danh mục' });
    const del = screen.getByRole('menuitem', { name: 'Xóa danh mục' });
    expect(hide).toHaveAttribute('aria-disabled', 'true');
    expect(del).toHaveAttribute('aria-disabled', 'true');
    expect(del.getAttribute('aria-describedby')).toBeTruthy();
    await user.click(hide);
    await user.click(del);
    expect(calls.some((c) => c.method === 'PATCH' || c.path === '/delete-requests')).toBe(false);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Sửa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa danh mục' });
    expect(within(dialog).getByText('Danh mục hệ thống luôn hiển thị')).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument();
  });

  it('Ẩn danh mục gửi PATCH {isActive:false, version}', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /lookup-catalogs/10': jsonResponse(200, catalog(10, 'XEP_LOAI_LUONG', 'Xếp loại lương', { isActive: false })) });
    renderApp('/admin/catalogs');
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Ẩn danh mục' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false, version: 3 }));
    expect(await screen.findByText('Đã ẩn danh mục')).toBeInTheDocument();
  });

  it('Xóa danh mục đang dùng: 409 CATALOG_IN_USE mở UsageDialog (không mở hộp xóa), liệt kê nơi dùng; [Ẩn thay vì xóa] gửi PATCH', async () => {
    const user = userEvent.setup();
    const usages = [
      { kind: 'catalogField', catalog: 'Chức vụ', field: 'Xếp loại' },
      { kind: 'functionField', function: 'Diễn biến lương', field: 'Xếp loại' },
      { kind: 'criteriaSource', criterion: 'PRO', function: 'Trình độ' },
      { kind: 'items', label: 'biểu ghi Bậc lương', count: 2 },
      { kind: 'khong_biet' },
    ];
    const { calls } = setup({
      'POST /delete-requests': jsonResponse(409, { error: { code: 'CATALOG_IN_USE', message: 'Danh mục đang được dùng', details: { usages, more: 3 } } }),
      'PATCH /lookup-catalogs/10': jsonResponse(200, catalog(10, 'XEP_LOAI_LUONG', 'Xếp loại lương', { isActive: false })),
    });
    renderApp('/admin/catalogs');
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Xóa danh mục' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Không thể xóa danh mục "Xếp loại lương"' });
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'lookupCatalog', id: 10 });
    expect(within(dialog).queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
    const rows = within(within(dialog).getByRole('list', { name: 'Nơi đang dùng' })).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent?.replace(/Mở$/, ''))).toEqual([
      'Danh mục Chức vụ › trường Xếp loại',
      'Chức năng Diễn biến lương › trường Xếp loại',
      'Nguồn tiêu chí PRO (chức năng Trình độ)',
      '2 biểu ghi Bậc lương',
      'Một nơi dùng khác',
    ]);
    expect(within(rows[0]).getByRole('link')).toHaveAttribute('href', '/admin/catalogs?c=POSITION&tab=fields');
    expect(within(dialog).getByText('… và 3 nơi khác')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ẩn thay vì xóa' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false, version: 3 }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('Xóa danh mục không được dùng: đi tiếp hộp xóa 2 bước với impact của backend', async () => {
    const user = userEvent.setup();
    setup({ 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'XEP_LOAI_LUONG', impact: 'Danh mục có 2 biểu ghi' }) });
    renderApp('/admin/catalogs');
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Xóa danh mục' }));
    expect(await screen.findByText(/Danh mục có 2 biểu ghi/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument();
  });

  it('Xem nơi dùng: gọi /usages; rỗng hiện "Chưa được dùng ở đâu"; không có Callout chặn/nút Ẩn', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /lookup-catalogs/10/usages': jsonResponse(200, { usages: [], more: 0 }) });
    renderApp('/admin/catalogs');
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Xem nơi dùng' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Nơi dùng "Xếp loại lương"' });
    expect(await within(dialog).findByText(/Chưa được dùng ở đâu/)).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/lookup-catalogs/10/usages')).toBe(true);
    expect(within(dialog).queryByRole('button', { name: 'Ẩn thay vì xóa' })).not.toBeInTheDocument();
  });
});

describe('trang Danh mục: Đơn vị, Khoa/phòng', () => {
  it('?c=@department: cần chọn đơn vị; không có tab Trường/Nhập Excel', async () => {
    setup();
    renderApp('/admin/catalogs?c=@department');
    expect(await screen.findByText('Chọn đơn vị để xem khoa/phòng')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });
});
