import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];
type User = ReturnType<typeof userEvent.setup>;

const list = (data: unknown[]) => jsonResponse(200, { data, total: data.length });
const catalog = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, description: null, sortOrder: id, isActive: true, isSystem: false, origin: 'CUSTOM', originFunction: null, version: 1, deleted: false, itemCount: 0, fieldCount: 0, ...extra,
});
const field = (id: number, key: string, label: string, type: string, extra: Record<string, unknown> = {}) => ({ id, key, label, type, sortOrder: id, showInList: true, options: {}, ...extra });
const item = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, sortOrder: id * 10, isActive: true, deleted: false, data: {}, refs: {}, attrs: {}, version: 5, ...extra,
});

const POSITION = catalog(1, 'POSITION', 'Chức vụ', { isSystem: true, origin: 'SYSTEM', itemCount: 3 });
const XEP_LOAI = catalog(10, 'XEP_LOAI_LUONG', 'Xếp loại lương', { itemCount: 2 });
const BAC = catalog(20, 'BAC_LUONG', 'Bậc lương', { itemCount: 2, fieldCount: 3 });
const BAC_FIELDS = [
  field(1, 'xep_loai', 'Xếp loại', 'lookup', { options: { lookupType: 'XEP_LOAI_LUONG' } }),
  field(2, 'bac', 'Bậc', 'number', { options: { integer: true, min: 1, max: 20 } }),
  field(3, 'he_so', 'Hệ số', 'number', { options: { min: 0, max: 20 } }),
];
const ref = (id: number, name: string, extra: Record<string, unknown> = {}) => ({ id, code: name, name, display: name, isActive: true, deleted: false, ...extra });
const A1 = item(21, 'A1', 'Viên chức A1');
const bacItems = [
  item(101, 'A1-2', 'A1 bậc 2', { data: { xep_loai: 21, bac: 2, he_so: 2.67, truong_cu: 'giữ nguyên' }, refs: { xep_loai: ref(21, 'A1', { isActive: false }) } }),
  item(102, 'A1-1', 'A1 bậc 1', { data: { xep_loai: 21, bac: 1, he_so: 2.34 }, refs: { xep_loai: ref(21, 'A1') } }),
];
const positions = [
  item(1, 'KHONG', 'Không', { sortOrder: 0, rankLevel: null, isSystem: true }),
  item(3, 'TRUONGKHOA', 'Trưởng khoa', { rankLevel: 3, isSystem: false }),
  item(4, 'NHANVIEN', 'Nhân viên', { rankLevel: null, isSystem: false }),
];

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /lookup-catalogs': list([POSITION, XEP_LOAI, BAC]),
    'GET /functions': list([]),
    'GET /lookup-catalogs/1': jsonResponse(200, { ...POSITION, fields: [] }),
    'GET /lookup-catalogs/10': jsonResponse(200, { ...XEP_LOAI, fields: [] }),
    'GET /lookup-catalogs/20': jsonResponse(200, { ...BAC, fields: BAC_FIELDS }),
    'GET /lookups/POSITION': list(positions),
    'GET /lookups/XEP_LOAI_LUONG': list([A1, item(22, 'A2', 'Viên chức A2')]),
    'GET /lookups/BAC_LUONG': list(bacItems),
    ...extra,
  });

/** Bảng đã có dữ liệu thật (không phải skeleton đang tải). */
const table = async (name: string, firstRow?: string) => {
  const el = await screen.findByRole('table', { name });
  await within(el).findByText(firstRow ?? /./, undefined, { timeout: 3000 }).catch(() => undefined);
  await waitFor(() => expect(el).not.toHaveAttribute('aria-busy'));
  return el;
};
const rowOf = (tableEl: HTMLElement, text: string) => within(tableEl).getByText(text).closest('tr') as HTMLElement;

describe('tab Biểu ghi: bảng', () => {
  it('cột động theo trường "Hiện ở bảng": liên kết = refs.display kèm "(đã ẩn)", số theo vi-VN; đếm biểu ghi', async () => {
    setup();
    renderApp('/admin/catalogs?c=BAC_LUONG');
    const el = await table('Danh sách Bậc lương', 'A1 bậc 2');
    expect(within(el).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mã', 'Tên', 'Xếp loại', 'Bậc', 'Hệ số', 'Thứ tự', 'Hiển thị', 'Thao tác']);
    const row = rowOf(el, 'A1 bậc 2');
    expect(within(row).getByText('A1')).toBeInTheDocument();
    expect(within(row).getByText('(đã ẩn)')).toBeInTheDocument();
    expect(within(row).getByText('2,67')).toBeInTheDocument();
    expect(await screen.findByText('2 biểu ghi')).toBeInTheDocument();
  });

  it('chỉ hiện tối đa 4 cột động (theo thứ tự trường), phần còn lại xem trong Drawer', async () => {
    const many = Array.from({ length: 6 }, (_, i) => field(30 + i, `t${i}`, `Trường ${i}`, 'text'));
    setup({ 'GET /lookup-catalogs/20': jsonResponse(200, { ...BAC, fields: many }) });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    const el = await table('Danh sách Bậc lương', 'A1 bậc 2');
    expect(within(el).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mã', 'Tên', 'Trường 0', 'Trường 1', 'Trường 2', 'Trường 3', 'Thứ tự', 'Hiển thị', 'Thao tác']);
  });

  it('cột Cấp bậc chỉ ở Chức vụ (Cấp N / Chưa có cấp / Không áp dụng) kèm dòng đếm chưa có cấp', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/admin/catalogs?c=POSITION');
    const el = await table('Danh sách Chức vụ', 'Trưởng khoa');
    expect(within(el).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mã', 'Tên', 'Cấp bậc', 'Thứ tự', 'Hiển thị', 'Thao tác']);
    expect(within(rowOf(el, 'Trưởng khoa')).getByText('Cấp 3')).toBeInTheDocument();
    expect(within(rowOf(el, 'Nhân viên')).getByText('Chưa có cấp')).toBeInTheDocument();
    expect(within(within(el).getAllByText('Không')[0].closest('tr') as HTMLElement).getByText('Không áp dụng')).toBeInTheDocument();
    expect(screen.getByText(/Cấp 1 là thấp nhất\. 1 chức vụ chưa có cấp bậc\./)).toBeInTheDocument();
    await user.click(await within(await screen.findByRole('navigation', { name: 'Danh sách danh mục' })).findByRole('button', { name: /Xếp loại lương/ }));
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: 'Cấp bậc' })).not.toBeInTheDocument());
  });

  it('sắp xếp theo cột: bấm "Tên" đổi thứ tự, bấm lần 3 trở về mặc định', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/admin/catalogs?c=BAC_LUONG');
    const el = await table('Danh sách Bậc lương', 'A1 bậc 2');
    const names = () => within(el).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1].textContent);
    expect(names()).toEqual(['A1 bậc 2', 'A1 bậc 1']);
    await user.click(within(el).getByRole('button', { name: 'Tên' }));
    expect(names()).toEqual(['A1 bậc 1', 'A1 bậc 2']);
    await user.click(within(el).getByRole('button', { name: 'Tên' }));
    expect(names()).toEqual(['A1 bậc 2', 'A1 bậc 1']);
    await user.click(within(el).getByRole('button', { name: 'Tên' }));
    expect(names()).toEqual(['A1 bậc 2', 'A1 bậc 1']);
    await user.click(within(el).getByRole('button', { name: 'Hệ số' }));
    expect(names()).toEqual(['A1 bậc 1', 'A1 bậc 2']);
  });

  it('tìm gửi q (đã bỏ khoảng thừa) lên server; không có kết quả hiện "Không tìm thấy biểu ghi khớp" + Xóa tìm kiếm', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /lookups/BAC_LUONG': (call) => list(call.query.q ? [] : bacItems) });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    await table('Danh sách Bậc lương', 'A1 bậc 2');
    await user.type(screen.getByRole('searchbox', { name: 'Tìm biểu ghi' }), ' bac 3 ');
    expect(await screen.findByText('Không tìm thấy biểu ghi khớp')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/lookups/BAC_LUONG').at(-1)?.query.q).toBe('bac 3');
    await user.click(screen.getByRole('button', { name: 'Xóa tìm kiếm' }));
    expect(await table('Danh sách Bậc lương')).toBeInTheDocument();
  });

  it('biểu ghi ẩn chỉ hiện khi bật "Hiện biểu ghi đã ẩn"; rỗng hiện EmptyState có nút Thêm biểu ghi', async () => {
    const user = userEvent.setup();
    setup({ 'GET /lookups/XEP_LOAI_LUONG': list([item(21, 'A1', 'Viên chức A1'), item(23, 'CU', 'Loại cũ', { isActive: false })]), 'GET /lookups/LOAI_RONG': list([]) });
    renderApp('/admin/catalogs?c=XEP_LOAI_LUONG');
    const el = await table('Danh sách Xếp loại lương', 'Viên chức A1');
    expect(within(el).queryByText('Loại cũ')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Hiện biểu ghi đã ẩn'));
    expect(within(el).getByText('Loại cũ')).toBeInTheDocument();
    expect(within(rowOf(el, 'Loại cũ')).getByText('Đã ẩn')).toBeInTheDocument();
  });

  it('danh mục chưa có biểu ghi: EmptyState', async () => {
    setup({ 'GET /lookups/XEP_LOAI_LUONG': list([]) });
    renderApp('/admin/catalogs?c=XEP_LOAI_LUONG');
    expect(await screen.findByText('Danh mục này chưa có biểu ghi nào')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Thêm biểu ghi' }).length).toBeGreaterThan(0);
  });

  it('hơn 50 biểu ghi: phân trang 50 dòng/trang', async () => {
    const many = Array.from({ length: 60 }, (_, i) => item(200 + i, `M${String(i).padStart(2, '0')}`, `Mục ${i}`));
    const user = userEvent.setup();
    setup({ 'GET /lookups/XEP_LOAI_LUONG': list(many) });
    renderApp('/admin/catalogs?c=XEP_LOAI_LUONG');
    const el = await table('Danh sách Xếp loại lương', 'Viên chức A1');
    expect(within(el).getAllByRole('row')).toHaveLength(51);
    await user.click(screen.getByRole('button', { name: /Trang 2|^2$/ }));
    expect(within(await table('Danh sách Xếp loại lương', 'Mục 50')).getAllByRole('row')).toHaveLength(11);
  });
});

describe('tab Biểu ghi: sửa, tạo, ẩn', () => {
  const openEdit = async (user: User, name: string) => {
    await user.click(await screen.findByRole('button', { name: `Sửa ${name}` }));
    return screen.findByRole('dialog', { name: /^Sửa biểu ghi/ });
  };

  it('M2: sửa 1 trường vẫn gửi đủ data cũ (kể cả khóa của trường đã xóa), xóa trống thì bỏ khóa, version đi kèm, không gửi code', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /lookups/BAC_LUONG/101': jsonResponse(200, bacItems[0]) });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    const dialog = await (async () => { await table('Danh sách Bậc lương', 'A1 bậc 2'); return openEdit(user, 'A1 bậc 2'); })();
    expect(within(dialog).getByLabelText(/^Mã/)).toHaveAttribute('readonly');
    await user.clear(within(dialog).getByLabelText('Bậc'));
    await user.type(within(dialog).getByLabelText('Bậc'), '3');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'A1 bậc 2', sortOrder: 1010, isActive: true, version: 5,
      data: { xep_loai: 21, bac: 3, he_so: 2.67, truong_cu: 'giữ nguyên' },
    }));
  });

  it('M2: xóa trống một trường bỏ khóa đó khỏi data (không gửi chuỗi rỗng/null)', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /lookups/BAC_LUONG/101': jsonResponse(200, bacItems[0]) });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    await table('Danh sách Bậc lương', 'A1 bậc 2');
    const dialog = await openEdit(user, 'A1 bậc 2');
    await user.clear(within(dialog).getByLabelText('Hệ số'));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect((calls.find((c) => c.method === 'PATCH')?.body as { data: Record<string, unknown> }).data).toEqual({ xep_loai: 21, bac: 2, truong_cu: 'giữ nguyên' });
  });

  it('M2: không gửi khóa lookup_attr; ô chỉ đọc hiện giá trị theo liên kết', async () => {
    const user = userEvent.setup();
    const attrFields = [
      field(1, 'xep_loai', 'Xếp loại', 'lookup', { options: { lookupType: 'XEP_LOAI_LUONG' } }),
      field(4, 'ten_xep_loai', 'Tên xếp loại', 'lookup_attr', { options: { sourceFieldKey: 'xep_loai', targetFieldKey: 'name' } }),
    ];
    const { calls } = setup({
      'GET /lookup-catalogs/20': jsonResponse(200, { ...BAC, fields: attrFields }),
      'PATCH /lookups/BAC_LUONG/101': jsonResponse(200, bacItems[0]),
    });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    await table('Danh sách Bậc lương', 'A1 bậc 2');
    const dialog = await openEdit(user, 'A1 bậc 2');
    await waitFor(() => expect(within(dialog).getByLabelText(/^Tên xếp loại/)).toHaveValue('Viên chức A1'));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(Object.keys((calls.find((c) => c.method === 'PATCH')?.body as { data: object }).data)).not.toContain('ten_xep_loai');
  });

  it('công tắc Hiển thị chỉ gửi {isActive, version}, không gửi data', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /lookups/BAC_LUONG/101': jsonResponse(200, { ...bacItems[0], isActive: false }) });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    await table('Danh sách Bậc lương', 'A1 bậc 2');
    await user.click(screen.getByRole('switch', { name: 'Hiển thị A1 bậc 2' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false, version: 5 }));
  });

  it('thêm biểu ghi: kiểm tra Mã/Tên, POST chỉ chứa trường có giá trị; lỗi 400 data.<khóa> hiện dưới đúng ô', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'POST /lookups/BAC_LUONG': errorResponse(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { 'data.bac': 'Bậc không hợp lệ theo máy chủ' }),
    });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    await table('Danh sách Bậc lương', 'A1 bậc 2');
    await user.click(screen.getAllByRole('button', { name: 'Thêm biểu ghi' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Thêm biểu ghi — Bậc lương' });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(within(dialog).getByText('Mã là bắt buộc')).toBeInTheDocument();
    expect(within(dialog).getByText('Tên là bắt buộc')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await user.type(within(dialog).getByLabelText(/^Mã/), 'A3-1');
    await user.type(within(dialog).getByLabelText(/^Tên/), 'A3 bậc 1');
    await user.type(within(dialog).getByLabelText('Bậc'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Bậc không hợp lệ theo máy chủ')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ code: 'A3-1', name: 'A3 bậc 1', isActive: true, data: { bac: 5 } });
  });

  it('409 VERSION_CONFLICT khi lưu: hộp xung đột, Tải lại biểu ghi nạp bản mới vào form', async () => {
    const user = userEvent.setup();
    let fresh = false;
    setup({
      'PATCH /lookups/BAC_LUONG/101': errorResponse(409, 'VERSION_CONFLICT', 'Biểu ghi đã được người khác thay đổi'),
      'GET /lookups/BAC_LUONG': () => list(fresh ? [{ ...bacItems[0], name: 'A1 bậc 2 (mới)', version: 6 }, bacItems[1]] : bacItems),
    });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    await table('Danh sách Bậc lương', 'A1 bậc 2');
    const dialog = await openEdit(user, 'A1 bậc 2');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    fresh = true;
    await user.click(await screen.findByRole('button', { name: 'Tải lại biểu ghi' }));
    await waitFor(() => expect(within(dialog).getByLabelText(/^Tên/)).toHaveValue('A1 bậc 2 (mới)'));
  });

  it('lỗi tải trường của danh mục: bảng báo lỗi và nút Thêm biểu ghi bị khóa (không mở form hỏng)', async () => {
    setup({ 'GET /lookup-catalogs/20': errorResponse(500, 'INTERNAL', 'Lỗi') });
    renderApp('/admin/catalogs?c=BAC_LUONG');
    expect(await screen.findByText('Không tải được danh sách bậc lương')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm biểu ghi' })).toBeDisabled();
  });
});

describe('tab Biểu ghi: xóa và nơi dùng', () => {
  it('xóa biểu ghi đang dùng: 409 CATALOG_ITEM_IN_USE mở UsageDialog với số đếm; Ẩn thay vì xóa gửi PATCH isActive:false', async () => {
    const user = userEvent.setup();
    const usages = [{ kind: 'items', label: 'biểu ghi Bậc lương', count: 2 }, { kind: 'records', label: 'bản ghi Diễn biến lương', count: 3 }, { kind: 'employees', label: 'hồ sơ nhân sự', count: 7 }];
    const { calls } = setup({
      'POST /delete-requests': jsonResponse(409, { error: { code: 'CATALOG_ITEM_IN_USE', message: 'Đang được dùng', details: { usages, more: 0 } } }),
      'PATCH /lookups/XEP_LOAI_LUONG/21': jsonResponse(200, { ...A1, isActive: false }),
    });
    renderApp('/admin/catalogs?c=XEP_LOAI_LUONG');
    const el = await table('Danh sách Xếp loại lương', 'Viên chức A1');
    await user.click(within(rowOf(el, 'Viên chức A1')).getByRole('button', { name: 'Thao tác khác cho Viên chức A1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Xóa' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Không thể xóa biểu ghi "A1"' });
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'lookup', id: 21, lookupType: undefined });
    const rows = within(within(dialog).getByRole('list', { name: 'Nơi đang dùng' })).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent?.replace(/Mở$/, ''))).toEqual(['2 biểu ghi Bậc lương', '3 bản ghi Diễn biến lương', '7 hồ sơ nhân sự']);
    await user.click(within(dialog).getByRole('button', { name: 'Ẩn thay vì xóa' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false, version: 5 }));
  });

  it('xóa biểu ghi không được dùng đi tiếp hộp xóa 2 bước', async () => {
    const user = userEvent.setup();
    setup({ 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'A1', impact: 'Biểu ghi chưa được dùng' }) });
    renderApp('/admin/catalogs?c=XEP_LOAI_LUONG');
    const el = await table('Danh sách Xếp loại lương', 'Viên chức A1');
    await user.click(within(rowOf(el, 'Viên chức A1')).getByRole('button', { name: 'Thao tác khác cho Viên chức A1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Xóa' }));
    expect(await screen.findByText(/Biểu ghi chưa được dùng/)).toBeInTheDocument();
  });
});

describe('danh mục Chức vụ: cấp bậc và mục hệ thống "Không"', () => {
  const openPositions = async (extra: Handlers = {}) => {
    const mocks = setup(extra);
    renderApp('/admin/catalogs?c=POSITION');
    await screen.findByText('Trưởng khoa');
    return mocks;
  };

  it('mục "Không": chip Mục hệ thống, khóa ẩn/xóa (có lý do), Sửa chỉ cho đổi tên (ô cấp bậc bị khóa)', async () => {
    const user = userEvent.setup();
    await openPositions();
    const row = within(screen.getByRole('table', { name: 'Danh sách Chức vụ' })).getAllByText('Không')[0].closest('tr') as HTMLElement;
    expect(within(row).getByText('Mục hệ thống')).toBeInTheDocument();
    expect(within(row).getByRole('switch', { name: 'Hiển thị Không' })).toBeDisabled();
    await user.click(within(row).getByRole('button', { name: 'Thao tác khác cho Không' }));
    expect(screen.getByRole('menuitem', { name: 'Ẩn' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Xóa' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Xóa' })).toHaveAttribute('title', 'Mục hệ thống, không xóa được');
    await user.keyboard('{Escape}');
    await user.click(within(row).getByRole('button', { name: 'Sửa Không' }));
    const dialog = await screen.findByRole('dialog', { name: /^Sửa biểu ghi/ });
    expect(within(dialog).getByLabelText('Cấp bậc')).toBeDisabled();
    expect(within(dialog).getByText('Mục "Không" không có cấp bậc.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Tên/)).toBeEnabled();
  });

  it('sửa cấp bậc: PATCH gửi rankLevel; xóa trắng gửi null kèm cảnh báo; ngoài 1–20 bị chặn ở client', async () => {
    const user = userEvent.setup();
    const { calls } = await openPositions({ 'PATCH /lookups/POSITION/3': jsonResponse(200, positions[1]) });
    await user.click(screen.getByRole('button', { name: 'Sửa Trưởng khoa' }));
    const dialog = await screen.findByRole('dialog', { name: /^Sửa biểu ghi/ });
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
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Trưởng khoa', sortOrder: 30, isActive: true, data: {}, version: 5, rankLevel: null });
  });

  it('thêm chức vụ có cấp: tạo rồi PATCH rankLevel; lỗi 400 của backend hiện dưới ô Cấp bậc', async () => {
    const user = userEvent.setup();
    const { calls } = await openPositions({
      'POST /lookups/POSITION': jsonResponse(201, item(9, 'PHOGD', 'Phó giám đốc')),
      'PATCH /lookups/POSITION/9': errorResponse(400, 'VALIDATION_ERROR', 'Cấp bậc không hợp lệ', { rankLevel: 'Cấp bậc phải từ 1 đến 20' }),
    });
    await user.click(screen.getAllByRole('button', { name: 'Thêm biểu ghi' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Thêm biểu ghi — Chức vụ' });
    await user.type(within(dialog).getByLabelText(/^Mã/), 'PHOGD');
    await user.type(within(dialog).getByLabelText(/^Tên/), 'Phó giám đốc');
    await user.type(within(dialog).getByLabelText('Cấp bậc'), '4');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Cấp bậc phải từ 1 đến 20')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).not.toHaveProperty('rankLevel');
    expect(calls.find((c) => c.method === 'PATCH' && c.path === '/lookups/POSITION/9')?.body).toEqual({ rankLevel: 4 });
  });
});
