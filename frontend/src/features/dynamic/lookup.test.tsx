import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FunctionDefinition } from '../../api/functions';
import { describeFieldFilters } from './FunctionFilter';
import { buildZod, toFormValues, toRecordData } from './buildZod';
import { detail, layoutHandlers, referenceHandlers, sampleFunctions } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const posItem = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, sortOrder: id, isActive: true, deleted: false, rankLevel: null, isSystem: false, ...extra,
});

const positions = [
  posItem(2, 'TRUONGKHOA', 'Trưởng khoa', { rankLevel: 3 }),
  posItem(3, 'PHOTRUONGKHOA', 'Phó trưởng khoa', { rankLevel: 2 }),
  posItem(1, 'KHONG', 'Không', { isSystem: true, sortOrder: 0 }),
  posItem(4, 'CU', 'Chức vụ cũ', { isActive: false, rankLevel: 1 }),
];

const qtct: FunctionDefinition = {
  id: 7, code: 'qua_trinh_cong_tac', name: 'Quá trình công tác', description: null, sortOrder: 3, isActive: true,
  fields: [
    { id: 70, functionId: 7, key: 'chuc_vu', label: 'Chức vụ', type: 'lookup', required: true, sortOrder: 1, filterable: true, showInList: true, options: { lookupType: 'POSITION' } },
    { id: 71, functionId: 7, key: 'chuc_danh', label: 'Chức danh', type: 'lookup', required: false, sortOrder: 2, filterable: false, showInList: true, options: { lookupType: 'PROFESSIONAL_TITLE' } },
  ],
  catalogs: [],
};
const definitions = [...sampleFunctions, qtct];

const record = (data: Record<string, unknown>) => ({ id: 500, functionId: 7, employeeId: 1, staffCode: 'CB001', data, version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });

const setup = (extra: Handlers = {}, records: unknown[] = []) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /functions': jsonResponse(200, { data: definitions }),
    'GET /lookups/POSITION': jsonResponse(200, { data: positions, total: positions.length }),
    'GET /employees/1': jsonResponse(200, detail()),
    'GET /employees/1/records': jsonResponse(200, { data: records }),
    'GET /lookup-catalogs': jsonResponse(200, { data: [
      { id: 1, code: 'POSITION', name: 'Chức vụ', description: null, sortOrder: 1, isActive: true, isSystem: true, origin: 'SYSTEM', originFunction: null, version: 1, deleted: false, itemCount: 4, fieldCount: 0 },
    ], total: 1 }),
    'GET /lookup-catalogs/1': jsonResponse(200, { id: 1, code: 'POSITION', name: 'Chức vụ', description: null, sortOrder: 1, isActive: true, isSystem: true, origin: 'SYSTEM', originFunction: null, version: 1, deleted: false, itemCount: 4, fieldCount: 0, fields: [] }),
    'GET /lookups/types': jsonResponse(200, { data: [{ type: 'POSITION', label: 'Chức vụ' }, { type: 'PROFESSIONAL_TITLE', label: 'Chức danh nghề nghiệp' }] }),
    ...extra,
  });

const openQtct = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('tab', { name: /^Quá trình công tác/ }));
};
const qtctTable = () => screen.findByRole('table', { name: 'Bản ghi Quá trình công tác' });

describe('buildZod / chuyển đổi giá trị kiểu lookup', () => {
  it('lookup bắt buộc: trống → "là bắt buộc"; id số hợp lệ; đưa id vào data, bỏ trường trống', () => {
    const schema = buildZod(qtct.fields);
    const empty = schema.safeParse(toFormValues(qtct.fields));
    expect(empty.success).toBe(false);
    expect(!empty.success && empty.error.issues.map((i) => i.message)).toEqual(['Chức vụ là bắt buộc']);
    expect(schema.safeParse({ chuc_vu: 2, chuc_danh: null }).success).toBe(true);
    expect(toFormValues(qtct.fields, { chuc_vu: 2 })).toEqual({ chuc_vu: 2, chuc_danh: null });
    expect(toRecordData(qtct.fields, { chuc_vu: 2, chuc_danh: null })).toEqual({ chuc_vu: 2 });
  });
});

describe('tab Quá trình công tác với trường lookup', () => {
  it('hiện tên chức vụ kèm "(đã ẩn)"; dòng chờ (chưa chọn) hiện —', async () => {
    setup({}, [record({ chuc_vu: 4 }), record({ chuc_vu: 2, chuc_danh: 1 })].map((r, i) => ({ ...r, id: 500 + i })));
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openQtct(user);
    const table = await qtctTable();
    expect(await within(table).findByText('Chức vụ cũ')).toBeInTheDocument();
    expect(within(table).getByText('(đã ẩn)')).toBeInTheDocument();
    expect(within(table).getByText('Trưởng khoa')).toBeInTheDocument();
    expect(within(table).getByText('Điều dưỡng hạng III')).toBeInTheDocument();
  });

  it('thêm bản ghi: chức vụ bắt buộc (lỗi client), combobox ghim "Không" đầu, phụ đề cấp, ẩn mục đã ẩn; gửi id', async () => {
    const { calls } = setup({ 'POST /employees/1/records': jsonResponse(201, record({ chuc_vu: 3 })) });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openQtct(user);
    await user.click((await screen.findAllByRole('button', { name: 'Thêm bản ghi' }))[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Thêm Quá trình công tác' });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chức vụ là bắt buộc')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.click(within(dialog).getByRole('combobox', { name: /Chức vụ/ }));
    const options = within(screen.getByRole('listbox', { name: /Chức vụ/ })).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['KHONGKhông', 'TRUONGKHOATrưởng khoaCấp 3', 'PHOTRUONGKHOAPhó trưởng khoaCấp 2']);
    await user.click(options[2]);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ functionId: 7, data: { chuc_vu: 3 } });
  });

  it('sửa dòng có chức vụ đã ẩn: giữ nguyên giá trị "(đã ẩn)" khi đổi trường khác; lỗi 400 theo key vào ô', async () => {
    const { calls } = setup(
      { 'PATCH /employees/1/records/500': errorResponse(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { chuc_danh: 'Mục danh mục không hợp lệ hoặc đã bị ẩn' }) },
      [record({ chuc_vu: 4 })],
    );
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openQtct(user);
    await user.click(await screen.findByRole('button', { name: /Sửa bản ghi Quá trình công tác #500/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa Quá trình công tác' });
    await user.keyboard('{Escape}'); // ô đầu tiên tự nhận focus nên đang mở danh sách
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: /Chức vụ/ })).toHaveValue('Chức vụ cũ (đã ẩn)'));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ data: { chuc_vu: 4 }, version: 1 });
    expect(await within(dialog).findByText('Mục danh mục không hợp lệ hoặc đã bị ẩn')).toBeInTheDocument();
  });

  it('không tải được danh mục: hiện "Không tải được danh sách" + Thử lại', async () => {
    let fail = true;
    setup({ 'GET /lookups/POSITION': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi') : jsonResponse(200, { data: positions, total: 4 })) });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openQtct(user);
    await user.click((await screen.findAllByRole('button', { name: 'Thêm bản ghi' }))[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Thêm Quá trình công tác' });
    expect(await within(dialog).findByText('Không tải được danh sách', {}, { timeout: 4000 })).toBeInTheDocument();
    fail = false;
    await user.click(within(dialog).getByRole('button', { name: 'Thử lại' }));
    expect(await within(dialog).findByRole('combobox', { name: /Chức vụ/ })).toBeInTheDocument();
  });
});

describe('lọc, thống kê và thiết kế trường lookup', () => {
  it('chip lọc ghi tên mục: "Quá trình công tác › Chức vụ: Trưởng khoa"', () => {
    const chips = describeFieldFilters({ 'ff.70': '2' }, definitions, new Map([['POSITION:2', 'Trưởng khoa']]));
    expect(chips[0].label).toBe('Quá trình công tác › Chức vụ: Trưởng khoa');
  });

  it('danh sách nhân sự: lọc theo trường lookup gửi ff.<fieldId>=<id> và hiện chip', async () => {
    const { calls } = setup({ 'GET /employees': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 50 }) });
    renderApp('/employees?ff.70=2');
    expect(await screen.findByText(/Quá trình công tác › Chức vụ: Trưởng khoa/)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/employees' && c.query['ff.70'] === '2')).toBe(true));
  });

  it('thống kê theo trường: liệt kê trường lookup lọc được', async () => {
    setup({
      'GET /units': jsonResponse(200, { data: [], total: 0 }),
      'GET /stats/summary': jsonResponse(200, { total: 0, byDepartment: [], byEmployeeType: [], byGender: [], byAgeGroup: [] }),
      'GET /stats/function-field/70': jsonResponse(200, { field: { id: 70, key: 'chuc_vu', label: 'Chức vụ', functionId: 7, functionName: 'Quá trình công tác' }, totalEmployees: 3, items: [{ id: 2, code: 'TRUONGKHOA', name: 'Trưởng khoa', count: 3 }] }),
      'GET /stats/function-field/10': jsonResponse(200, { field: { id: 10, key: 'hinh_thuc', label: 'Hình thức', functionId: 1, functionName: 'Khen thưởng' }, totalEmployees: 0, items: [] }),
    });
    renderApp('/stats');
    const card = await screen.findByRole('region', { name: 'Thống kê theo trường của chức năng' });
    await waitFor(() => expect(within(within(card).getByLabelText('Chức năng')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Khen thưởng', 'Quá trình công tác']));
  });

  it('modal trường: kiểu "Danh mục" bắt chọn danh mục nguồn, gửi options.lookupType', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /functions/7/fields': jsonResponse(201, { ...qtct.fields[0], id: 99 }) });
    renderApp('/admin/functions/7');
    await user.click(await screen.findByRole('button', { name: 'Thêm trường' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm trường' });
    await user.type(within(dialog).getByLabelText(/^Nhãn/), 'Chức vụ phụ');
    await user.selectOptions(within(dialog).getByLabelText(/^Kiểu/), 'lookup');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chọn một danh mục đang hoạt động.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.click(within(dialog).getByRole('combobox', { name: /Danh mục nguồn/ }));
    await user.keyboard('{ArrowDown}');
    await user.click(await screen.findByRole('option', { name: /Chức vụ/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      label: 'Chức vụ phụ', type: 'lookup', required: false, filterable: false, showInList: true, options: { lookupType: 'POSITION' },
    });
  });

  it('bảng trường hiện "Danh mục · Chức vụ"; xem trước dùng được ô lookup', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/admin/functions/7');
    const table = await screen.findByRole('table', { name: 'Trường của chức năng' });
    expect(await within(table).findByText('Danh mục · Chức vụ')).toBeInTheDocument();
    expect(within(table).getByText('Danh mục · Chức danh nghề nghiệp')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Xem trước' }));
    expect(await screen.findByRole('combobox', { name: /Chức vụ/ })).toBeInTheDocument();
  });
});
