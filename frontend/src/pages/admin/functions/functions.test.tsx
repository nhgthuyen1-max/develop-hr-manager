import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, sampleFunctions } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const withDefinitions = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /functions': jsonResponse(200, { data: sampleFunctions }),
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
    expect(within(table).getByText('Danh mục')).toBeInTheDocument();
    expect(screen.getByText('2/40 trường, 2/8 trường lọc')).toBeInTheDocument();
  });

  it('modal trường đổi theo kiểu: số hiện Nhỏ nhất/Lớn nhất, danh mục hiện hộp chọn danh mục của chức năng', async () => {
    const user = userEvent.setup();
    withDefinitions();
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm trường' });
    expect(within(dialog).getByLabelText(/^Độ dài tối đa/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'number');
    expect(within(dialog).getByLabelText('Nhỏ nhất')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Độ dài tối đa/)).not.toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'catalog');
    expect(within(dialog).getByRole('option', { name: 'Hình thức khen thưởng' })).toBeInTheDocument();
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
    expect(within(dialog).getByText(/không đổi được kiểu hoặc danh mục/)).toBeInTheDocument();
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

describe('chi tiết chức năng — tab Danh mục và Xem trước', () => {
  it('chưa có danh mục: thông điệp rỗng', async () => {
    const user = userEvent.setup();
    withDefinitions();
    renderApp('/admin/functions/2');
    await user.click(await screen.findByRole('tab', { name: /^Danh mục/ }));
    expect(await screen.findByText(/Chưa có danh mục/)).toBeInTheDocument();
  });

  it('thêm mục: mã trùng 409 hiện dưới ô; mục ẩn có chip "Đã ẩn"; switch gửi isActive', async () => {
    const user = userEvent.setup();
    const hidden = { ...sampleFunctions[0], catalogs: [{ ...sampleFunctions[0].catalogs[0], items: [{ id: 50, code: 'BK', name: 'Bằng khen', sortOrder: 1, isActive: false, deleted: false }] }] };
    const { calls } = withDefinitions({
      'GET /functions': jsonResponse(200, { data: [hidden] }),
      'POST /catalogs/5/items': errorResponse(409, 'CONFLICT', 'Mã đã tồn tại', { code: 'Mã đã tồn tại' }),
      'PATCH /catalog-items/50': jsonResponse(200, {}),
    });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('tab', { name: /^Danh mục/ }));
    expect(await screen.findByText('Đã ẩn')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Hiển thị Bằng khen' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/catalog-items/50')?.body).toEqual({ isActive: true }));

    await user.click(screen.getByRole('button', { name: 'Thêm mục' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Mã/), 'BK');
    await user.type(within(dialog).getByLabelText(/^Tên/), 'Bằng khen 2');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Mã đã tồn tại')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/catalogs/5/items')?.body).toMatchObject({ code: 'BK', name: 'Bằng khen 2' });
  });

  it('xóa mục danh mục: delete-request entity catalogItem', async () => {
    const user = userEvent.setup();
    const { calls } = withDefinitions({ 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'M50', impact: 'Đang được 2 bản ghi dùng' }) });
    renderApp('/admin/functions/1');
    await user.click(await screen.findByRole('tab', { name: /^Danh mục/ }));
    await user.click(await screen.findByRole('button', { name: 'Xóa mục Bằng khen' }));
    expect(await screen.findByText(/Đang được 2 bản ghi dùng/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'catalogItem', id: 50 });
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

