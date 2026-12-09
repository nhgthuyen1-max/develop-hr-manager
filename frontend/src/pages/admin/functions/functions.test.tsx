import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FunctionDefinition } from '../../../api/functions';
import { layoutHandlers, sampleFunctions as legacySamples } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

// Sau chuyển đổi danh mục (DM-B06): chức năng không còn danh mục riêng, trường chọn danh mục là kiểu `lookup`.
const sampleFunctions: FunctionDefinition[] = [
  {
    ...legacySamples[0],
    fields: [
      { id: 10, functionId: 1, key: 'hinh_thuc', label: 'Hình thức', type: 'lookup', required: true, sortOrder: 1, filterable: true, showInList: true, options: { lookupType: 'HINH_THUC' } },
      legacySamples[0].fields[1],
    ],
    catalogs: [],
  },
  legacySamples[1],
];

const list = (data: unknown[]) => jsonResponse(200, { data, total: data.length });
const catalogRow = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, description: null, sortOrder: id, isActive: true, isSystem: false, origin: 'CUSTOM', originFunction: null, version: 1, deleted: false, itemCount: 0, fieldCount: 0, ...extra,
});
const HINH_THUC = catalogRow(5, 'HINH_THUC', 'Hình thức khen thưởng', { origin: 'FUNCTION', originFunction: { id: 1, code: 'khen_thuong', name: 'Khen thưởng' } });
const XEP_LOAI = catalogRow(6, 'XEP_LOAI', 'Xếp loại');

const withDefinitions = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /functions': jsonResponse(200, { data: sampleFunctions }),
    'GET /lookups/types': list([{ type: 'HINH_THUC', label: 'Hình thức khen thưởng' }]),
    'GET /lookup-catalogs': list([HINH_THUC, XEP_LOAI]),
    'GET /lookup-catalogs/5': jsonResponse(200, { ...HINH_THUC, fields: [] }),
    'GET /lookup-catalogs/6': jsonResponse(200, { ...XEP_LOAI, fields: [] }),
    'GET /lookups/HINH_THUC': list([]),
    'GET /lookups/XEP_LOAI': list([]),
    ...extra,
  });

describe('danh sách chức năng (admin)', () => {
  it('hiện cột Thứ tự/Tên/Mã/Trường/Danh mục/Trạng thái và lấy cả chức năng tắt', async () => {
    const { calls } = withDefinitions();
    renderApp('/admin/functions');
    const table = await screen.findByRole('table', { name: 'Danh sách chức năng' });
    const row = (await within(table).findByText('Khen thưởng')).closest('tr') as HTMLElement;
    expect(within(row).getByText('khen_thuong')).toBeInTheDocument();
    expect(within(row).getByText('Đang dùng')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/functions')?.query.includeInactive).toBe('true');
  });

  it('rỗng: "Chưa có chức năng nào" kèm nút thêm', async () => {
    withDefinitions({ 'GET /functions': jsonResponse(200, { data: [] }) });
    renderApp('/admin/functions');
    expect(await screen.findByText('Chưa có chức năng nào')).toBeInTheDocument();
  });

  it('thêm chức năng: mã tự sinh không dấu từ tên, sửa được trước khi lưu, 201 → vào trang chi tiết', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({
      'POST /functions': jsonResponse(201, { id: 9, code: 'chung_chi_hanh_nghe', name: 'Chứng chỉ hành nghề', description: null, sortOrder: 3, isActive: true }),
    });
    const { router } = renderApp('/admin/functions');
    await user.click((await screen.findAllByRole('button', { name: 'Thêm chức năng' }))[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Thêm chức năng' });
    await user.type(within(dialog).getByLabelText(/^Tên chức năng/), 'Chứng chỉ hành nghề');
    expect(within(dialog).getByLabelText('Mã chức năng')).toHaveValue('chung_chi_hanh_nghe');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/functions/9'));
    expect(calls.find((c) => c.method === 'POST' && c.path === '/functions')?.body).toMatchObject({ name: 'Chứng chỉ hành nghề', code: 'chung_chi_hanh_nghe' });
  });

  it('409 trùng tên hiện lỗi ngay dưới ô', async () => {
    const user = userEvent.setup();
    withDefinitions({ 'POST /functions': errorResponse(409, 'CONFLICT', 'Tên chức năng đã tồn tại', { name: 'Tên chức năng đã tồn tại' }) });
    renderApp('/admin/functions');
    await user.click((await screen.findAllByRole('button', { name: 'Thêm chức năng' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Tên chức năng/), 'Khen thưởng');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Tên chức năng đã tồn tại')).toBeInTheDocument();
  });

  it('xóa chức năng: gọi delete-request entity function (2 bước)', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({ 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'khen_thuong', impact: 'Chức năng có 4 bản ghi của 2 nhân sự' }) });
    renderApp('/admin/functions');
    await user.click(await screen.findByRole('button', { name: 'Xóa Khen thưởng' }));
    expect(await screen.findByText(/4 bản ghi của 2 nhân sự/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'function', id: 1 });
  });

  it('USER vào /admin/functions → /403', async () => {
    mockApi({ ...layoutHandlers(), 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    const { router } = renderApp('/admin/functions');
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'));
  });
});

describe('chi tiết chức năng — tab Trường', () => {
  it('hiện bảng trường và bộ đếm n/40, m/8', async () => {
    withDefinitions();
    renderApp('/admin/functions/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Khen thưởng' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Trường của chức năng' });
    expect(within(table).getByText('hinh_thuc')).toBeInTheDocument();
    expect(await within(table).findByText('Danh mục · Hình thức khen thưởng')).toBeInTheDocument();
    expect(screen.getByText('2/40 trường, 2/8 trường lọc')).toBeInTheDocument();
  });

  it('modal trường đổi theo kiểu: số hiện Nhỏ nhất/Lớn nhất, Danh mục hiện ô Danh mục nguồn và xem trước, không còn kiểu Danh mục riêng', async () => {
    const user = userEvent.setup();
    withDefinitions();
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm trường' });
    expect(within(dialog).getByLabelText(/^Độ dài tối đa/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'number');
    expect(within(dialog).getByLabelText('Nhỏ nhất')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Độ dài tối đa/)).not.toBeInTheDocument();
    const kinds = within(within(dialog).getByLabelText(/^Kiểu/)).getAllByRole('option').map((option) => option.textContent);
    expect(kinds).toEqual(['Văn bản', 'Số', 'Ngày', 'Có/không', 'Danh mục', 'Thông tin theo liên kết', 'Tệp đính kèm']);
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    expect(within(dialog).getByRole('combobox', { name: /Danh mục nguồn/ })).toBeInTheDocument();
    expect(within(dialog).getByText(/Kiểu "Danh mục riêng" đã gộp vào Danh mục/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Quản trị › Danh mục' })).toHaveAttribute('href', '/admin/catalogs');
    expect(within(dialog).getByRole('heading', { name: 'Xem trước ô nhập' })).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'file');
    expect(within(dialog).queryByLabelText('Cho phép lọc')).not.toBeInTheDocument();
  });

  it('thêm trường: gửi đúng body (key tự sinh ở backend), kiểu số gửi options', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({ 'POST /functions/1/fields': jsonResponse(201, { ...sampleFunctions[0].fields[1], id: 99 }) });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Số quyết định');
    expect(within(dialog).getByLabelText('Khóa (key)')).toHaveValue('so_quyet_dinh');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'number');
    await user.click(within(dialog).getByLabelText('Số nguyên'));
    await user.type(within(dialog).getByLabelText('Nhỏ nhất'), '1');
    await user.click(within(dialog).getByLabelText('Bắt buộc'));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/functions/1/fields')).toBe(true));
    expect(calls.find((c) => c.method === 'POST' && c.path === '/functions/1/fields')?.body).toEqual({
      label: 'Số quyết định', type: 'number', required: true, filterable: false, showInList: true, options: { integer: true, min: 1 },
    });
    expect(await screen.findByText(/Đã lưu trường/)).toBeInTheDocument();
  });

  it('409 FIELD_TYPE_LOCKED hiện thành khối lỗi và modal vẫn mở', async () => {
    const user = userEvent.setup();
    withDefinitions({
      'PATCH /fields/11': errorResponse(409, 'FIELD_TYPE_LOCKED', 'Trường đã có dữ liệu, không đổi kiểu được. Hãy tạo trường mới', { type: 'Hãy tạo trường mới' }),
    });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Sửa trường Năm' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Không đổi được kiểu khi trường đã có dữ liệu/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'text');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText(/Trường đã có dữ liệu, không đổi kiểu được/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('bật Bắt buộc: toast nêu số bản ghi đang thiếu giá trị từ warnings', async () => {
    const user = userEvent.setup();
    withDefinitions({ 'PATCH /fields/11': jsonResponse(200, { ...sampleFunctions[0].fields[1], required: true, warnings: ['12 bản ghi đang thiếu giá trị'] }) });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Sửa trường Năm' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByLabelText('Bắt buộc'));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/12 bản ghi đang thiếu giá trị/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('đổi thứ tự bằng nút ↓ lưu ngay PUT fieldIds đủ mọi trường; lỗi → toast và giữ thứ tự cũ', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({ 'PUT /functions/1/fields/order': jsonResponse(200, { data: [] }) });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Chuyển xuống: Hình thức' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ fieldIds: [11, 10] }));
  });

  it('kéo thả hàng lên vị trí khác cũng lưu thứ tự', async () => {
    const { calls } = withDefinitions({ 'PUT /functions/1/fields/order': jsonResponse(200, { data: [] }) });
    renderApp('/admin/functions/1');
    const table = await screen.findByRole('table', { name: 'Trường của chức năng' });
    const rows = within(table).getAllByRole('row');
    fireEvent.dragStart(rows[2]);
    fireEvent.drop(rows[1]);
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ fieldIds: [11, 10] }));
  });

  it('đổi thứ tự thất bại: toast lỗi và bảng trở lại thứ tự cũ', async () => {
    const user = userEvent.setup();
    withDefinitions({ 'PUT /functions/1/fields/order': errorResponse(400, 'VALIDATION_ERROR', 'Danh sách trường không khớp') });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Chuyển xuống: Hình thức' }));
    expect(await screen.findByText(/Không lưu được thứ tự trường/)).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: 'Trường của chức năng' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Hình thức');
  });

  it('xóa trường: delete-request entity field', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({ 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'nam', impact: 'Trường "Năm" có giá trị ở 3 bản ghi' }) });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Xóa trường Năm' }));
    expect(await screen.findByText(/có giá trị ở 3 bản ghi/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'field', id: 11 });
  });

  it('id lạ → "Không tìm thấy chức năng"', async () => {
    withDefinitions();
    renderApp('/admin/functions/999');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy chức năng' })).toBeInTheDocument();
  });

  it('switch "Đang dùng" gửi PATCH isActive', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({ 'PATCH /functions/1': jsonResponse(200, { ...sampleFunctions[0], isActive: false }) });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('switch', { name: 'Đang dùng' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false }));
  });
});

describe('chi tiết chức năng — danh mục đã gộp và Xem trước', () => {
  it('không còn tab Danh mục; đầu tab Trường có Callout trỏ trang Danh mục và liệt kê danh mục chuyển từ chức năng', async () => {
    withDefinitions();
    renderApp('/admin/functions/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Khen thưởng' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^Danh mục/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Danh mục dùng cho các trường được quản lý ở Quản trị › Danh mục/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở trang Danh mục' })).toHaveAttribute('href', '/admin/catalogs');
    expect(await screen.findByRole('link', { name: 'Hình thức khen thưởng' })).toHaveAttribute('href', '/admin/catalogs?c=HINH_THUC');
  });

  it('chức năng không có danh mục chuyển từ cũ: không hiện dòng "Danh mục chuyển từ chức năng này"', async () => {
    withDefinitions();
    renderApp('/admin/functions/2');
    expect(await screen.findByText(/Danh mục dùng cho các trường/)).toBeInTheDocument();
    expect(screen.queryByText(/Danh mục chuyển từ chức năng này/)).not.toBeInTheDocument();
  });

  it('thêm trường Danh mục: chọn mọi danh mục, hiển thị theo Mã, POST options.lookupType/displayFieldKey; ô xem trước vẽ đúng', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({ 'POST /functions/1/fields': jsonResponse(201, { ...sampleFunctions[0].fields[0], id: 99 }) });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm trường' });
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Xếp loại thi đua');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    expect(within(dialog).getByText('Chọn đủ cài đặt của kiểu này để xem trước.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('combobox', { name: /Danh mục nguồn/ }));
    await user.keyboard('{ArrowDown}');
    await user.click(await screen.findByRole('option', { name: /Xếp loại/ }));
    await user.selectOptions(within(dialog).getByLabelText('Trường hiển thị'), 'code');
    const preview = within(dialog).getByRole('complementary');
    expect(within(preview).getByRole('combobox', { name: /Xếp loại thi đua/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      label: 'Xếp loại thi đua', type: 'lookup', required: false, filterable: false, showInList: true, options: { lookupType: 'XEP_LOAI', displayFieldKey: 'code' },
    }));
  });

  it('Danh mục chưa chọn nguồn bị chặn ở client, không gọi API', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions();
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Loại');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chọn một danh mục đang hoạt động.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('"Thông tin theo liên kết": chọn trường liên kết + thông tin, ẩn Bắt buộc/Lọc, gửi required=false, filterable=false', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({
      'GET /lookup-catalogs/5': jsonResponse(200, { ...HINH_THUC, fields: [{ id: 1, key: 'diem', label: 'Điểm thưởng', type: 'number', sortOrder: 1, showInList: true, options: {} }] }),
      'POST /functions/1/fields': jsonResponse(201, { ...sampleFunctions[0].fields[0], id: 99 }),
    });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Điểm');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup_attr');
    expect(within(dialog).queryByLabelText('Bắt buộc')).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Cho phép lọc')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/chỉ để xem, không bắt buộc và không dùng để lọc/)).toBeInTheDocument();
    expect(within(dialog).getByText(/mọi bản ghi cũ hiện hệ số mới/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Lấy từ trường/), 'hinh_thuc');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Điểm thưởng' })).toBeInTheDocument());
    await user.selectOptions(within(dialog).getByLabelText(/^Thông tin cần hiện/), 'diem');
    expect(within(within(dialog).getByRole('complementary')).getByLabelText(/Điểm/)).toHaveAttribute('readonly');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      label: 'Điểm', type: 'lookup_attr', required: false, filterable: false, showInList: true, options: { sourceFieldKey: 'hinh_thuc', targetFieldKey: 'diem' },
    }));
  });

  it('Lọc theo: ô xem trước khóa khi chưa chọn trường nguồn và hiện gợi ý', async () => {
    const user = userEvent.setup();
    const withSource: FunctionDefinition = {
      ...sampleFunctions[0],
      fields: [{ ...sampleFunctions[0].fields[0], key: 'xep_loai', label: 'Xếp loại', options: { lookupType: 'XEP_LOAI' } }, sampleFunctions[0].fields[1]],
    };
    withDefinitions({
      'GET /functions': jsonResponse(200, { data: [withSource] }),
      'GET /lookup-catalogs/5': jsonResponse(200, { ...HINH_THUC, fields: [{ id: 1, key: 'xep_loai', label: 'Xếp loại', type: 'lookup', sortOrder: 1, showInList: true, options: { lookupType: 'XEP_LOAI' } }] }),
    });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Hình thức');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    await user.click(within(dialog).getByRole('combobox', { name: /Danh mục nguồn/ }));
    await user.keyboard('{ArrowDown}');
    await user.click(await screen.findByRole('option', { name: /Hình thức khen thưởng/ }));
    await user.click(within(dialog).getByRole('switch', { name: /Chỉ hiện lựa chọn thuộc giá trị của trường khác/ }));
    await user.selectOptions(within(dialog).getByLabelText(/^Trường nguồn/), 'xep_loai');
    await waitFor(() => expect(within(dialog).getByLabelText(/^Trường đối chiếu/)).toBeEnabled());
    await user.selectOptions(within(dialog).getByLabelText(/^Trường đối chiếu/), 'xep_loai');
    const preview = within(dialog).getByRole('complementary');
    expect(within(preview).getByRole('combobox', { name: /Hình thức/ })).toBeDisabled();
    expect(within(preview).getByText(/Chọn Xếp loại trước/)).toBeInTheDocument();
  });

  it('trường cũ kiểu Danh mục riêng bị backend từ chối (400 type): hiện thông báo đã gộp vào Danh mục', async () => {
    const user = userEvent.setup();
    const legacy: FunctionDefinition = {
      ...legacySamples[0],
      fields: [legacySamples[0].fields[0]],
    };
    withDefinitions({
      'GET /functions': jsonResponse(200, { data: [legacy] }),
      'PATCH /fields/10': errorResponse(400, 'VALIDATION_ERROR', 'Kiểu không hợp lệ', { type: 'Kiểu không hợp lệ' }),
    });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Sửa trường Hình thức' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Kiểu Danh mục riêng đã gộp vào Danh mục — hãy chọn kiểu Danh mục.')).toBeInTheDocument();
  });

  it('xem trước dùng FieldInput: có ô đúng nhãn từng trường và ghi chú không lưu', async () => {
    const user = userEvent.setup();
    withDefinitions();
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('tab', { name: 'Xem trước' }));
    const form = await screen.findByRole('form', { name: 'Xem trước form bản ghi' });
    expect(within(form).getByLabelText(/^Hình thức/)).toBeInTheDocument();
    expect(within(form).getByLabelText(/^Năm/)).toBeInTheDocument();
    expect(screen.getByText(/giao diện cán bộ sẽ thấy/)).toBeInTheDocument();
  });
});

