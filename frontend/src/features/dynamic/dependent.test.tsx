import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FunctionDefinition, FunctionField } from '../../api/functions';
import type { LookupItem } from '../../api/lookups';
import { detail, layoutHandlers, referenceHandlers, sampleFunctions } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';
import { buildZod, toFormValues, toRecordData, type InputField, type RecordFormValues } from './buildZod';
import { attrOf, cascadeClear, formatAttr, itemDisplay, matchesFilter } from './useDependentOptions';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const lookupItem = (id: number, code: string, name: string, data: Record<string, unknown> = {}, extra: Partial<LookupItem> = {}): LookupItem => ({
  id, code, name, sortOrder: id, isActive: true, deleted: false, data, refs: {}, attrs: {}, version: 1, ...extra,
});
const XEP_LOAI = [lookupItem(21, 'A1', 'Viên chức A1'), lookupItem(22, 'A2', 'Viên chức A2')];
const BAC_LUONG = [
  lookupItem(31, 'A1-1', 'A1 bậc 1', { xep_loai: 21, he_so: 2.34 }),
  lookupItem(32, 'A1-2', 'A1 bậc 2', { xep_loai: 21, he_so: 2.67 }),
  lookupItem(33, 'A2-1', 'A2 bậc 1', { xep_loai: 22, he_so: 4.4 }),
];

const field = (id: number, key: string, label: string, type: FunctionField['type'], options: FunctionField['options'], required = false): FunctionField => ({
  id, functionId: 8, key, label, type, required, sortOrder: id, filterable: false, showInList: true, options,
});
const luong: FunctionDefinition = {
  id: 8, code: 'dien_bien_luong', name: 'Diễn biến lương', description: null, sortOrder: 4, isActive: true, catalogs: [],
  fields: [
    field(80, 'xep_loai', 'Xếp loại', 'lookup', { lookupType: 'XEP_LOAI_LUONG' }),
    field(81, 'bac', 'Bậc', 'lookup', { lookupType: 'BAC_LUONG', filter: { sourceFieldKey: 'xep_loai', targetFieldKey: 'xep_loai' } }, true),
    field(82, 'he_so', 'Hệ số', 'lookup_attr', { sourceFieldKey: 'bac', targetFieldKey: 'he_so' }),
    field(83, 'tu_ngay', 'Từ ngày', 'date', {}),
  ],
};

const list = (data: unknown[]) => jsonResponse(200, { data, total: data.length });
const record = (data: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  id: 900, functionId: 8, employeeId: 1, staffCode: 'CB001', data, version: 2, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', refs: {}, attrs: {}, ...extra,
});

const setup = (extra: Handlers = {}, records: unknown[] = []) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /functions': jsonResponse(200, { data: [...sampleFunctions, luong] }),
    'GET /lookups/XEP_LOAI_LUONG': list(XEP_LOAI),
    'GET /lookups/BAC_LUONG': list(BAC_LUONG),
    'GET /employees/1': jsonResponse(200, detail()),
    'GET /employees/1/records': jsonResponse(200, { data: records }),
    ...extra,
  });

const openForm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('tab', { name: /^Diễn biến lương/ }));
  await user.click((await screen.findAllByRole('button', { name: 'Thêm bản ghi' }))[0]);
  return screen.findByRole('dialog', { name: 'Thêm Diễn biến lương' });
};
const choose = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, label: RegExp, option: RegExp) => {
  await user.click(within(dialog).getByRole('combobox', { name: label }));
  await user.keyboard('{ArrowDown}'); // ô đang giữ focus sau lần chọn trước nên bấm chưa chắc mở danh sách
  await user.click(await screen.findByRole('option', { name: option }));
};

describe('hàm thuần của ô phụ thuộc', () => {
  it('itemDisplay: mặc định tên; "code" lấy mã; khóa trường lấy giá trị (trống → tên); ngày ISO → dd/MM/yyyy', () => {
    const item = lookupItem(1, 'M1', 'Tên 1', { ghi_chu: 'Nhãn', ngay: '2026-03-04', trong: '' });
    expect(itemDisplay(item)).toBe('Tên 1');
    expect(itemDisplay(item, 'name')).toBe('Tên 1');
    expect(itemDisplay(item, 'code')).toBe('M1');
    expect(itemDisplay(item, 'ghi_chu')).toBe('Nhãn');
    expect(itemDisplay(item, 'ngay')).toBe('04/03/2026');
    expect(itemDisplay(item, 'trong')).toBe('Tên 1');
    expect(itemDisplay({ code: 'M', name: 'T' } as LookupItem, 'x')).toBe('T');
  });

  it('matchesFilter: nguồn trống thì không khớp; so id chính xác', () => {
    expect(matchesFilter(BAC_LUONG[0], 'xep_loai', 21)).toBe(true);
    expect(matchesFilter(BAC_LUONG[0], 'xep_loai', 22)).toBe(false);
    expect(matchesFilter(BAC_LUONG[0], 'xep_loai', null)).toBe(false);
  });

  it('attrOf/formatAttr: mã, tên, trường số/ngày/liên kết/có-không; trống → null', () => {
    const linked = lookupItem(5, 'X', 'Tên X', { so: 2.5, co: true, ngay: '2026-01-02', lk: 21, trong: '' }, { refs: { lk: { id: 21, code: 'A1', name: 'A1', display: 'Hiển thị A1', isActive: true, deleted: false } } });
    expect(attrOf(linked, 'code')).toBe('X');
    expect(attrOf(linked, 'name')).toBe('Tên X');
    expect(attrOf(linked, 'lk')).toBe('Hiển thị A1');
    expect(attrOf(linked, 'trong')).toBeNull();
    expect(attrOf(undefined, 'so')).toBeNull();
    expect(formatAttr(attrOf(linked, 'so'))).toBe('2,5');
    expect(formatAttr(attrOf(linked, 'co'))).toBe('Có');
    expect(formatAttr(attrOf(linked, 'ngay'))).toBe('02/01/2026');
    expect(formatAttr(null)).toBeNull();
  });

  it('cascadeClear: xóa ô không còn khớp, giữ ô vẫn khớp, xử lý chuỗi 3 cấp, bỏ qua khi chưa có dữ liệu danh mục', () => {
    const fields: InputField[] = [
      { key: 'a', label: 'A', type: 'lookup', options: { lookupType: 'TA' } },
      { key: 'b', label: 'B', type: 'lookup', options: { lookupType: 'TB', filter: { sourceFieldKey: 'a', targetFieldKey: 'a' } } },
      { key: 'c', label: 'C', type: 'lookup', options: { lookupType: 'TC', filter: { sourceFieldKey: 'b', targetFieldKey: 'b' } } },
    ];
    const itemsOf = (type: string) =>
      ({ TB: [lookupItem(10, 'b1', 'b1', { a: 1 }), lookupItem(11, 'b2', 'b2', { a: 2 })], TC: [lookupItem(20, 'c1', 'c1', { b: 10 })] })[type as 'TB' | 'TC'];
    const base: RecordFormValues = { a: 2, b: 10, c: 20 };

    const chain = cascadeClear(fields, base, 'a', itemsOf);
    expect(chain.values).toEqual({ a: 2, b: null, c: null });
    expect(chain.cleared).toEqual(['B', 'C']);

    expect(cascadeClear(fields, { a: 1, b: 10, c: 20 }, 'a', itemsOf).cleared).toEqual([]);
    expect(cascadeClear(fields, { a: null, b: 10, c: 20 }, 'a', itemsOf).clearedKeys).toEqual(['b', 'c']);
    expect(cascadeClear(fields, base, 'a', () => undefined).cleared).toEqual([]);
    expect(cascadeClear(fields, { a: 2, b: null, c: null }, 'a', itemsOf).cleared).toEqual([]);
  });

  it('buildZod/toFormValues/toRecordData bỏ qua trường lookup_attr (không bắt buộc, không gửi)', () => {
    const values = toFormValues(luong.fields, { xep_loai: 21, bac: 32 });
    expect(values).toEqual({ xep_loai: 21, bac: 32, tu_ngay: '' });
    expect(buildZod(luong.fields).safeParse(values).success).toBe(true);
    expect(toRecordData(luong.fields, { ...values, he_so: '2,67' })).toEqual({ xep_loai: 21, bac: 32 });
  });
});

describe('form bản ghi: ô phụ thuộc và ô chỉ đọc', () => {
  it('Bậc khóa khi Xếp loại trống (có lý do); chọn Xếp loại mở khóa và chỉ liệt kê bậc của xếp loại đó', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openForm(user);
    const bac = within(dialog).getByRole('combobox', { name: /^Bậc/ });
    expect(bac).toBeDisabled();
    expect(within(dialog).getByText('Chọn Xếp loại trước để xem Bậc.')).toBeInTheDocument();
    expect(bac).toHaveAccessibleDescription('Chọn Xếp loại trước để xem Bậc.');

    await choose(user, dialog, /^Xếp loại/, /A1Viên chức A1/);
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: /^Bậc/ })).toBeEnabled());
    await user.click(within(dialog).getByRole('combobox', { name: /^Bậc/ }));
    const options = within(screen.getByRole('listbox', { name: /^Bậc/ })).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['A1-1A1 bậc 1', 'A1-2A1 bậc 2']);
  });

  it('Hệ số chỉ đọc cập nhật ngay khi chọn Bậc, không gọi thêm API; gửi data không có he_so', async () => {
    const { calls } = setup({ 'POST /employees/1/records': jsonResponse(201, record({ xep_loai: 21, bac: 32 })) });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openForm(user);
    const heSo = within(dialog).getByLabelText(/^Hệ số/);
    expect(heSo).toHaveAttribute('readonly');
    expect(heSo).toHaveAttribute('aria-readonly', 'true');
    expect(heSo).not.toBeDisabled();
    expect(heSo).toHaveValue('—');
    expect(within(dialog).getByText('Tự hiện khi chọn Bậc.')).toBeInTheDocument();

    await choose(user, dialog, /^Xếp loại/, /A1Viên chức A1/);
    await choose(user, dialog, /^Bậc/, /A1-2A1 bậc 2/);
    const before = calls.length;
    await waitFor(() => expect(within(dialog).getByLabelText(/^Hệ số/)).toHaveValue('2,67'));
    expect(within(dialog).getByText('Tự động theo danh mục, không nhập tay.')).toBeInTheDocument();
    expect(calls.length).toBe(before);

    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ functionId: 8, data: { xep_loai: 21, bac: 32 } });
  });

  it('đổi Xếp loại làm Bậc không còn khớp: tự xóa, hiện chú thích nội tuyến và Hệ số về —; vẫn khớp thì giữ', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openForm(user);
    await choose(user, dialog, /^Xếp loại/, /A1Viên chức A1/);
    await choose(user, dialog, /^Bậc/, /A1-2A1 bậc 2/);
    await choose(user, dialog, /^Xếp loại/, /A1Viên chức A1/);
    expect(within(dialog).queryByText(/Đã bỏ chọn/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: /^Bậc/ })).toHaveValue('A1 bậc 2');

    await choose(user, dialog, /^Xếp loại/, /A2Viên chức A2/);
    const note = await within(dialog).findByText('Đã bỏ chọn Bậc vì không thuộc Xếp loại mới.');
    expect(note).toHaveAttribute('role', 'status');
    expect(within(dialog).getByRole('combobox', { name: /^Bậc/ })).toHaveValue('');
    expect(within(dialog).getByLabelText(/^Hệ số/)).toHaveValue('—');

    await choose(user, dialog, /^Bậc/, /A2-1A2 bậc 1/);
    await waitFor(() => expect(within(dialog).queryByText(/Đã bỏ chọn/)).not.toBeInTheDocument());
    expect(within(dialog).getByLabelText(/^Hệ số/)).toHaveValue('4,4');
  });

  it('xóa trống Xếp loại: Bậc bị xóa và khóa lại', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openForm(user);
    await choose(user, dialog, /^Xếp loại/, /A1Viên chức A1/);
    await choose(user, dialog, /^Bậc/, /A1-1A1 bậc 1/);
    await user.click(within(dialog).getByRole('button', { name: 'Xóa lựa chọn Xếp loại' }));
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: /^Bậc/ })).toBeDisabled());
    expect(within(dialog).getByRole('combobox', { name: /^Bậc/ })).toHaveValue('');
    expect(within(dialog).getByText('Đã bỏ chọn Bậc vì không thuộc Xếp loại mới.')).toBeInTheDocument();
  });

  it('lỗi 400 của backend theo khóa trường (cả dạng data.<khóa>) hiện đúng ô', async () => {
    setup({
      'PATCH /employees/1/records/900': errorResponse(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { 'data.bac': 'Bậc không thuộc Xếp loại đã chọn' }),
    }, [record({ xep_loai: 22, bac: 31 }, { attrs: { he_so: 2.34 }, refs: {} })]);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Diễn biến lương/ }));
    await user.click(await screen.findByRole('button', { name: /Sửa bản ghi Diễn biến lương #900/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa Diễn biến lương' });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Bậc không thuộc Xếp loại đã chọn')).toBeInTheDocument();
  });

  it('sửa bản ghi cũ: Bậc (không khớp xếp loại) giữ giá trị khi không đổi gì, Hệ số hiện theo danh mục', async () => {
    setup({}, [record({ xep_loai: 22, bac: 31 })]);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Diễn biến lương/ }));
    await user.click(await screen.findByRole('button', { name: /Sửa bản ghi Diễn biến lương #900/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa Diễn biến lương' });
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: /^Bậc/ })).toHaveValue('A1 bậc 1'));
    expect(within(dialog).getByLabelText(/^Hệ số/)).toHaveValue('2,34');
  });
});

describe('bảng bản ghi: liên kết và thông tin theo liên kết', () => {
  it('hiện refs.display kèm "(đã ẩn)" và Hệ số từ attrs (định dạng vi-VN); thiếu → —', async () => {
    const hidden = { id: 32, code: 'A1-2', name: 'A1 bậc 2', display: 'Bậc hai A1', isActive: false, deleted: false };
    setup({}, [
      record({ xep_loai: 21, bac: 32 }, { refs: { xep_loai: { id: 21, code: 'A1', name: 'A1', display: 'A1', isActive: true, deleted: false }, bac: hidden }, attrs: { he_so: 2.67 } }),
      record({ xep_loai: 21 }, { id: 901, refs: {}, attrs: { he_so: null } }),
    ]);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Diễn biến lương/ }));
    const table = await screen.findByRole('table', { name: 'Bản ghi Diễn biến lương' });
    const first = (await within(table).findByText('Bậc hai A1')).closest('tr') as HTMLElement;
    expect(within(first).getByText('(đã ẩn)')).toBeInTheDocument();
    expect(within(first).getByText('2,67')).toHaveAttribute('title', 'Theo danh mục hiện hành');
    const second = within(table).getAllByRole('row')[2];
    expect(within(second).getAllByLabelText('Chưa có dữ liệu').length).toBeGreaterThan(0);
  });
});
