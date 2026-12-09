import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';
import { filterSourceCandidates, type SiblingField } from './FieldOptionEditors';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];
type User = ReturnType<typeof userEvent.setup>;

const list = (data: unknown[]) => jsonResponse(200, { data, total: data.length });
const catalog = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, description: null, sortOrder: id, isActive: true, isSystem: false, origin: 'CUSTOM', originFunction: null, version: 1, deleted: false, itemCount: 0, fieldCount: 0, ...extra,
});
const field = (id: number, key: string, label: string, type: string, options: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  id, key, label, type, sortOrder: id, showInList: true, options, ...extra,
});

const XEP_LOAI = catalog(10, 'XEP_LOAI_LUONG', 'Xếp loại lương');
const BAC = catalog(20, 'BAC_LUONG', 'Bậc lương', { fieldCount: 2 });
const LUONG = catalog(30, 'LUONG_CAN_BO', 'Lương cán bộ', { fieldCount: 3 });
const BAC_FIELDS = [
  field(1, 'xep_loai', 'Xếp loại', 'lookup', { lookupType: 'XEP_LOAI_LUONG' }),
  field(2, 'he_so', 'Hệ số', 'number', { min: 0, max: 20 }),
];
const LUONG_FIELDS = [
  field(41, 'xep_loai', 'Xếp loại', 'lookup', { lookupType: 'XEP_LOAI_LUONG' }),
  field(42, 'bac', 'Bậc', 'lookup', { lookupType: 'BAC_LUONG', filter: { sourceFieldKey: 'xep_loai', targetFieldKey: 'xep_loai' }, displayFieldKey: 'he_so' }),
  field(43, 'ma_so', 'Mã số', 'text', { multiline: true, maxLength: 200 }, { showInList: false }),
];

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /lookup-catalogs': list([XEP_LOAI, BAC, LUONG]),
    'GET /functions': list([]),
    'GET /lookup-catalogs/10': jsonResponse(200, { ...XEP_LOAI, fields: [] }),
    'GET /lookup-catalogs/20': jsonResponse(200, { ...BAC, fields: BAC_FIELDS }),
    'GET /lookup-catalogs/30': jsonResponse(200, { ...LUONG, fields: LUONG_FIELDS }),
    'GET /lookups/LUONG_CAN_BO': list([]),
    'GET /lookups/BAC_LUONG': list([]),
    'GET /lookups/XEP_LOAI_LUONG': list([]),
    ...extra,
  });

const fieldsTable = async () => {
  const el = await screen.findByRole('table', { name: 'Trường thông tin của danh mục' });
  await waitFor(() => expect(el).not.toHaveAttribute('aria-busy'));
  return el;
};
const openAdd = async (user: User) => {
  await fieldsTable();
  await user.click(screen.getByRole('button', { name: 'Thêm trường' }));
  return screen.findByRole('dialog', { name: 'Thêm trường' });
};
const pick = async (user: User, scope: HTMLElement, label: RegExp, option: RegExp) => {
  await user.click(within(scope).getByRole('combobox', { name: label }));
  await user.keyboard('{ArrowDown}');
  await user.click(await screen.findByRole('option', { name: option }));
};

describe('tab Trường thông tin: danh sách', () => {
  it('hiện thứ tự, nhãn, khóa, kiểu và chi tiết theo kiểu; bộ đếm n/20', async () => {
    setup();
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    const el = await fieldsTable();
    expect(within(el).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Thứ tự', 'Nhãn', 'Khóa (key)', 'Kiểu', 'Chi tiết', 'Hiện ở bảng', 'Thao tác']);
    expect(await within(el).findByText('→ Bậc lương · hiển thị Hệ số · lọc theo Xếp loại')).toBeInTheDocument();
    expect(within(el).getByText('→ Xếp loại lương')).toBeInTheDocument();
    expect(within(el).getByText('nhiều dòng, ≤ 200 ký tự')).toBeInTheDocument();
    expect(screen.getByText('· 3/20 trường')).toBeInTheDocument();
    expect(within(el).getByRole('switch', { name: 'Hiện Mã số ở bảng' })).not.toBeChecked();
  });

  it('chi tiết của "Thông tin theo liên kết" và số', async () => {
    setup({
      'GET /lookup-catalogs/30': jsonResponse(200, {
        ...LUONG,
        fields: [
          field(41, 'bac', 'Bậc lương', 'lookup', { lookupType: 'BAC_LUONG' }),
          field(44, 'he_so', 'Hệ số', 'lookup_attr', { sourceFieldKey: 'bac', targetFieldKey: 'he_so' }),
          field(45, 'so', 'Số', 'number', { integer: true, min: 1, max: 20 }),
        ],
      }),
    });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    const el = await fieldsTable();
    expect(await within(el).findByText('Lấy Hệ số từ Bậc lương')).toBeInTheDocument();
    expect(within(el).getByText('Thông tin theo liên kết')).toBeInTheDocument();
    expect(within(el).getByText('nguyên, 1–20')).toBeInTheDocument();
  });

  it('danh mục hệ thống có Callout giải thích; danh mục chưa có trường hiện EmptyState', async () => {
    setup({
      'GET /lookup-catalogs': list([catalog(1, 'POSITION', 'Chức vụ', { isSystem: true, origin: 'SYSTEM' }), XEP_LOAI]),
      'GET /lookup-catalogs/1': jsonResponse(200, { ...catalog(1, 'POSITION', 'Chức vụ', { isSystem: true }), fields: [] }),
    });
    renderApp('/admin/catalogs?c=POSITION&tab=fields');
    expect(await screen.findByText(/Mã và Tên là hai cột có sẵn/)).toBeInTheDocument();
    expect(await screen.findByText('Danh mục chưa có trường thông tin')).toBeInTheDocument();
  });

  it('đủ 20 trường: nút Thêm trường aria-disabled kèm giải thích và không mở modal', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => field(100 + i, `t${i}`, `Trường ${i}`, 'text'));
    const user = userEvent.setup();
    setup({ 'GET /lookup-catalogs/30': jsonResponse(200, { ...LUONG, fields: twenty }) });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    await fieldsTable();
    const add = screen.getByRole('button', { name: 'Thêm trường' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toHaveAccessibleDescription('Đã đạt tối đa 20 trường.');
    await user.click(add);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lỗi tải: ErrorState có Thử lại', async () => {
    setup({ 'GET /lookup-catalogs/30': errorResponse(500, 'INTERNAL', 'Lỗi') });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    expect(await screen.findByText('Không tải được trường thông tin')).toBeInTheDocument();
  });
});

describe('tab Trường thông tin: sắp xếp và hiện ở bảng', () => {
  it('nút ↑/↓ gọi PUT fields/order với thứ tự mới, thông báo vùng aria-live, đầu/cuối bị khóa', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PUT /lookup-catalogs/30/fields/order': jsonResponse(200, { data: LUONG_FIELDS }) });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    const el = await fieldsTable();
    const rows = within(el).getAllByRole('row').slice(1);
    expect(within(rows[0]).getByRole('button', { name: 'Chuyển lên' })).toBeDisabled();
    expect(within(rows[2]).getByRole('button', { name: 'Chuyển xuống' })).toBeDisabled();
    await user.click(within(rows[0]).getByRole('button', { name: 'Chuyển xuống' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ fieldIds: [42, 41, 43] }));
    expect(await screen.findByText('Đã chuyển Xếp loại xuống vị trí 2')).toBeInTheDocument();
  });

  it('công tắc "Hiện ở bảng" gửi PATCH {showInList}', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /lookup-fields/41': jsonResponse(200, LUONG_FIELDS[0]) });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    const el = await fieldsTable();
    await user.click(within(el).getByRole('switch', { name: 'Hiện Xếp loại ở bảng' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ showInList: false }));
  });
});

describe('modal trường', () => {
  it('thêm trường Danh mục: bắt buộc chọn danh mục nguồn; POST đúng options', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /lookup-catalogs/20/fields': jsonResponse(201, field(9, 'xep_loai_2', 'Xếp loại 2', 'lookup')) });
    renderApp('/admin/catalogs?c=BAC_LUONG&tab=fields');
    const dialog = await openAdd(user);
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Xếp loại 2');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chọn một danh mục đang hoạt động.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await pick(user, dialog, /^Danh mục nguồn/, /Xếp loại lương/);
    expect(within(dialog).getByLabelText('Trường hiển thị')).toHaveValue('name');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ label: 'Xếp loại 2', type: 'lookup', showInList: true, options: { lookupType: 'XEP_LOAI_LUONG' } }));
    expect(await screen.findByText('Đã thêm trường')).toBeInTheDocument();
  });

  it('thêm trường "Bậc" lọc theo "Xếp loại": chỉ liệt kê trường hợp lệ, có diễn giải, POST kèm filter và displayFieldKey', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'GET /lookup-catalogs/30': jsonResponse(200, { ...LUONG, fields: [LUONG_FIELDS[0]] }),
      'POST /lookup-catalogs/30/fields': jsonResponse(201, field(50, 'bac_2', 'Bậc 2', 'lookup')),
    });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    const dialog = await openAdd(user);
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Bậc 2');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    await pick(user, dialog, /^Danh mục nguồn/, /Bậc lương/);
    await waitFor(() => expect(within(dialog).getByLabelText('Trường hiển thị')).toBeEnabled());
    await user.selectOptions(within(dialog).getByLabelText('Trường hiển thị'), 'he_so');
    await user.click(within(dialog).getByRole('switch', { name: 'Chỉ hiện lựa chọn thuộc giá trị của trường khác' }));
    expect(within(dialog).getByLabelText(/^Trường đối chiếu/)).toBeDisabled();
    expect(within(dialog).getByText('Chọn trường nguồn trước.')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Trường nguồn/), 'xep_loai');
    await waitFor(() => expect(within(dialog).getByLabelText(/^Trường đối chiếu/)).toBeEnabled());
    expect(within(within(dialog).getByLabelText(/^Trường đối chiếu/)).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chọn trường đối chiếu', 'Xếp loại']);
    await user.selectOptions(within(dialog).getByLabelText(/^Trường đối chiếu/), 'xep_loai');
    expect(within(dialog).getByText('Ô này chỉ hiện biểu ghi Bậc lương có Xếp loại trùng với giá trị đã chọn ở ô Xếp loại.')).toBeInTheDocument();
    const preview = within(dialog).getByRole('complementary');
    expect(within(preview).getByRole('heading', { name: 'Xem trước ô nhập' })).toBeInTheDocument();
    expect(within(preview).getByRole('combobox', { name: /Bậc 2/ })).toBeDisabled();
    expect(within(preview).getByText(/Chọn Xếp loại trước/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      label: 'Bậc 2', type: 'lookup', showInList: true,
      options: { lookupType: 'BAC_LUONG', displayFieldKey: 'he_so', filter: { sourceFieldKey: 'xep_loai', targetFieldKey: 'xep_loai' } },
    }));
  });

  it('bật Lọc theo mà chưa chọn đủ 2 trường bị chặn ở client; đổi danh mục nguồn bỏ cài đặt lọc kèm thông báo nhỏ', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /lookup-catalogs/30': jsonResponse(200, { ...LUONG, fields: [LUONG_FIELDS[0]] }) });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    const dialog = await openAdd(user);
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Bậc 2');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    await pick(user, dialog, /^Danh mục nguồn/, /Bậc lương/);
    await user.click(within(dialog).getByRole('switch', { name: 'Chỉ hiện lựa chọn thuộc giá trị của trường khác' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chọn trường nguồn và trường đối chiếu, hoặc tắt lọc.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await pick(user, dialog, /^Danh mục nguồn/, /Xếp loại lương/);
    expect(await within(dialog).findByText('Đã bỏ cài đặt lọc vì đổi danh mục nguồn')).toBeInTheDocument();
    expect(within(dialog).getByRole('switch', { name: 'Chỉ hiện lựa chọn thuộc giá trị của trường khác' })).not.toBeChecked();
  });

  it('không có trường Danh mục khác: công tắc Lọc theo khóa kèm giải thích; chính danh mục này chọn được (tự tham chiếu)', async () => {
    const user = userEvent.setup();
    setup({ 'GET /lookup-catalogs/20': jsonResponse(200, { ...BAC, fields: [] }) });
    renderApp('/admin/catalogs?c=BAC_LUONG&tab=fields');
    await screen.findByText('Danh mục chưa có trường thông tin');
    await user.click(screen.getAllByRole('button', { name: 'Thêm trường' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Thêm trường' });
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    expect(within(dialog).getByRole('switch', { name: 'Chỉ hiện lựa chọn thuộc giá trị của trường khác' })).toBeDisabled();
    expect(within(dialog).getByText(/Cần có trường Danh mục khác trong cùng nơi này/)).toBeInTheDocument();
    await pick(user, dialog, /^Danh mục nguồn/, /Bậc lương \(chính danh mục này\)/);
    expect(within(dialog).getByText('Một biểu ghi không được liên kết tới chính nó.')).toBeInTheDocument();
  });

  it('thêm "Thông tin theo liên kết": chọn trường liên kết, thông tin theo danh mục đích; POST đúng; hiện ghi chú P2', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'GET /lookup-catalogs/30': jsonResponse(200, { ...LUONG, fields: [field(41, 'bac', 'Bậc lương', 'lookup', { lookupType: 'BAC_LUONG' })] }),
      'POST /lookup-catalogs/30/fields': jsonResponse(201, field(60, 'he_so', 'Hệ số', 'lookup_attr')),
    });
    renderApp('/admin/catalogs?c=LUONG_CAN_BO&tab=fields');
    const dialog = await openAdd(user);
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Hệ số');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup_attr');
    expect(within(dialog).getByText('Trường này chỉ để xem, không bắt buộc và không dùng để lọc.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Đổi hệ số trong danh mục thì mọi bản ghi cũ hiện hệ số mới/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chọn trường liên kết.')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Lấy từ trường/), 'bac');
    await waitFor(() => expect(within(dialog).getByLabelText(/^Thông tin cần hiện/)).toBeEnabled());
    expect(within(within(dialog).getByLabelText(/^Thông tin cần hiện/)).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chọn thông tin', 'Tên', 'Mã', 'Xếp loại', 'Hệ số']);
    await user.selectOptions(within(dialog).getByLabelText(/^Thông tin cần hiện/), 'he_so');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      label: 'Hệ số', type: 'lookup_attr', showInList: true, options: { sourceFieldKey: 'bac', targetFieldKey: 'he_so' },
    }));
  });

  it('thêm trường Số: chặn Tối thiểu > Tối đa; gửi integer/min/max', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /lookup-catalogs/20/fields': jsonResponse(201, field(9, 'bac', 'Bậc', 'number')) });
    renderApp('/admin/catalogs?c=BAC_LUONG&tab=fields');
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Nhãn là bắt buộc')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Bậc');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'number');
    await user.click(within(dialog).getByLabelText('Số nguyên'));
    await user.type(within(dialog).getByLabelText('Tối thiểu'), '10');
    await user.type(within(dialog).getByLabelText('Tối đa'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Tối đa phải lớn hơn hoặc bằng tối thiểu')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Tối đa'));
    await user.type(within(dialog).getByLabelText('Tối đa'), '20');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ label: 'Bậc', type: 'number', showInList: true, options: { integer: true, min: 10, max: 20 } }));
  });

  it('lỗi backend: 400 theo khóa options.* hiện dưới ô; 409 FIELD_TYPE_LOCKED hiện Callout; sửa gửi type chỉ khi đổi', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'PATCH /lookup-fields/2': () => errorResponse(409, 'FIELD_TYPE_LOCKED', 'Trường đã có dữ liệu'),
      'POST /lookup-catalogs/20/fields': errorResponse(400, 'VALIDATION_ERROR', 'Sai', { 'options.lookupType': 'Danh mục đích đã bị ẩn' }),
    });
    renderApp('/admin/catalogs?c=BAC_LUONG&tab=fields');
    const el = await fieldsTable();
    await user.click(within(el).getByRole('button', { name: 'Sửa trường Hệ số' }));
    let dialog = await screen.findByRole('dialog', { name: 'Sửa trường' });
    expect(within(dialog).getByText('he_so')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText(/Trường đã có dữ liệu nên không đổi kiểu hoặc danh mục nguồn được/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ label: 'Hệ số', showInList: true, options: { min: 0, max: 20 } });
    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));

    dialog = await openAdd(user);
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Đích');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    await pick(user, dialog, /^Danh mục nguồn/, /Xếp loại lương/);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Danh mục đích đã bị ẩn')).toBeInTheDocument();
  });
});

describe('xóa trường', () => {
  it('409 FIELD_IN_USE mở UsageDialog chỉ có nút Đóng, liệt kê mô tả backend', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'POST /delete-requests': jsonResponse(409, { error: { code: 'FIELD_IN_USE', message: 'Đang được tham chiếu', details: { usages: ['Danh mục Lương cán bộ › Bậc (lọc theo trường này)'] } } }),
    });
    renderApp('/admin/catalogs?c=BAC_LUONG&tab=fields');
    const el = await fieldsTable();
    await user.click(within(el).getByRole('button', { name: 'Xóa trường Xếp loại' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Không thể xóa trường "Xếp loại"' });
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'lookupField', id: 1 });
    expect(within(dialog).getByText('Danh mục Lương cán bộ › Bậc (lọc theo trường này)')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Ẩn thay vì xóa' })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Hãy gỡ các liên kết rồi xóa lại/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toHaveClass('bg-primary-600');
  });
});

describe('filterSourceCandidates', () => {
  const mk = (key: string, type: string, source?: string): SiblingField => ({ key, label: key, type, options: source ? { filter: { sourceFieldKey: source, targetFieldKey: 't' } } : {} });
  it('chỉ trường lookup khác chính nó và loại trường tạo vòng (trực tiếp hoặc qua chuỗi)', () => {
    const siblings = [mk('a', 'lookup'), mk('b', 'lookup', 'a'), mk('c', 'lookup', 'b'), mk('d', 'text'), mk('e', 'lookup')];
    expect(filterSourceCandidates(siblings, 'a').map((f) => f.key)).toEqual(['e']);
    expect(filterSourceCandidates(siblings, 'e').map((f) => f.key)).toEqual(['a', 'b', 'c']);
    expect(filterSourceCandidates(siblings, null).map((f) => f.key)).toEqual(['a', 'b', 'c', 'e']);
  });
});
