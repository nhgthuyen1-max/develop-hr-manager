import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FunctionDefinition } from '../../../api/functions';
import type { CriterionSource } from '../../../api/planning';
import type { PositionStandard } from '../../../api/positionStandards';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const std = (positionId: number, name: string, rankLevel: number, extra: Partial<PositionStandard> = {}): PositionStandard => ({
  positionId, code: name.toUpperCase().replace(/\s/g, ''), name, rankLevel, isActive: true, configured: false,
  minProItemId: null, minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [], requireLowerExperience: false, minLowerYears: 0,
  note: null, version: 0, updatedAt: null, ...extra,
});
const standards = [
  std(1, 'Điều dưỡng trưởng', 1, { configured: true, version: 2 }),
  std(2, 'Phó trưởng khoa', 2, { configured: true, version: 1 }),
  std(3, 'Trưởng khoa', 3),
  std(4, 'Trưởng phòng', 3),
];

const item = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({ id, code, name, sortOrder: id, isActive: true, deleted: false, ...extra });
const field = (id: number, functionId: number, label: string, type: string, options: Record<string, unknown> = {}) => ({
  id, functionId, key: `k${id}`, label, type, required: false, sortOrder: id, filterable: false, showInList: true, options,
});
const fn = (id: number, name: string, fields: unknown[], catalogs: unknown[] = []) => ({ id, code: `fn${id}`, name, description: null, sortOrder: id, isActive: true, fields, catalogs });

const functions = [
  fn(1, 'Trình độ chuyên môn', [field(100, 1, 'Loại bằng', 'catalog', { catalogId: 7 })], [{ id: 7, name: 'Bằng', items: [item(70, 'TC', 'Trung cấp'), item(71, 'DH', 'Đại học'), item(72, 'THS', 'Thạc sĩ')] }]),
  fn(2, 'Chứng chỉ', [field(200, 2, 'Chứng chỉ', 'catalog', { catalogId: 8 })], [{ id: 8, name: 'CC', items: [item(80, 'QLNN', 'QLNN chuyên viên'), item(81, 'QLBV', 'Quản lý bệnh viện'), item(82, 'DUOC', 'Quản lý dược'), item(83, 'TCYT', 'Tài chính y tế'), item(84, 'HC', 'Hành chính', { isActive: false })] }]),
  fn(3, 'Quá trình công tác', [
    field(300, 3, 'Từ ngày', 'date'), field(301, 3, 'Đến ngày', 'date'), field(302, 3, 'Chức vụ', 'lookup', { lookupType: 'POSITION' }),
    field(303, 3, 'Loại', 'catalog', { catalogId: 9 }), field(304, 3, 'Ghi chú', 'text'),
  ], [{ id: 9, name: 'Loại QT', items: [item(90, 'NV', 'Nghỉ việc'), item(91, 'DH', 'Đi học')] }]),
] as FunctionDefinition[];

const src = (criterion: CriterionSource['criterion'], extra: Partial<CriterionSource> = {}): CriterionSource => ({
  criterion, functionId: null, fieldId: null, ranks: [], fieldMap: null, updatedAt: null, ...extra,
});
const sources = [
  src('PRO', { functionId: 1, fieldId: 100, ranks: [{ catalogItemId: 70, rankValue: 1 }, { catalogItemId: 71, rankValue: 3 }], updatedAt: '2026-12-04T01:00:00.000Z' }),
  src('POLITICAL'),
  src('MGMT_CERT', { functionId: 2, fieldId: 200, updatedAt: '2026-12-04T01:00:00.000Z' }),
  src('EXPERIENCE'),
];

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /planning/work-history/pending': errorResponse(409, 'CONFLICT', 'x'),
    'GET /position-standards': jsonResponse(200, { data: standards }),
    'GET /planning/criteria-sources': jsonResponse(200, { data: sources }),
    'GET /functions': jsonResponse(200, { data: functions }),
    ...extra,
  });

const open = (path = '/admin/position-standards') => renderApp(path);
const panel = async (name: string) => screen.findByRole('form', { name: `Tiêu chuẩn ${name}` });

describe('tab Tiêu chuẩn chức vụ', () => {
  it('liệt kê chức vụ có cấp kèm trạng thái, mặc định chọn chức vụ đầu tiên chưa khai báo, banner thiếu nguồn', async () => {
    setup();
    open();
    const list = await screen.findByRole('listbox', { name: 'Chức vụ có cấp bậc' });
    const options = within(list).getAllByRole('option');
    expect(options).toHaveLength(4);
    expect(options[0]).toHaveTextContent('Đã khai báo');
    expect(options[2]).toHaveTextContent('Chưa khai báo');
    expect(options[2]).toHaveAttribute('aria-selected', 'true');
    await panel('Trưởng khoa');
    expect(screen.getByRole('status')).toHaveTextContent('Chưa chọn nguồn dữ liệu cho một số tiêu chí');
  });

  it('ô Trình độ chỉ liệt kê mục đã xếp bậc kèm "bậc N"; Lý luận chính trị chưa có nguồn thì khóa kèm hướng dẫn', async () => {
    setup();
    const user = userEvent.setup();
    open();
    await panel('Trưởng khoa');
    await user.click(screen.getByRole('combobox', { name: /Trình độ chuyên môn tối thiểu/ }));
    const names = (await screen.findAllByRole('option')).map((o) => o.textContent ?? '').filter((text) => /bậc \d/.test(text));
    expect(names).toEqual(['TCTrung cấpbậc 1', 'DHĐại họcbậc 3']);
    expect(names.join()).not.toContain('Thạc sĩ');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('combobox', { name: /Lý luận chính trị tối thiểu/ })).toBeDisabled();
    expect(screen.getByText('Chưa chọn nguồn dữ liệu — cấu hình ở tab Nguồn tiêu chí.')).toBeInTheDocument();
  });

  it('hồi quy lỗi 9.2: nguồn chứng chỉ chưa xếp bậc mục nào, tick nhóm vẫn hiện 3 ô chọn được; mục đã chọn biến khỏi ô khác', async () => {
    setup();
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    expect(form.queryByRole('combobox', { name: /Chứng chỉ 1/ })).not.toBeInTheDocument();
    await user.click(form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' }));
    await user.click(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    expect(form.getAllByRole('combobox', { name: /Chứng chỉ \d – nhóm/ })).toHaveLength(6);
    await user.click(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ }));
    const names = within(await screen.findByRole('listbox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ })).getAllByRole('option').map((o) => o.textContent ?? '');
    expect(names).toHaveLength(4);
    expect(names.join()).not.toContain('bậc');
    await user.click(screen.getByRole('option', { name: /QLNN chuyên viên/ }));
    await user.click(form.getByRole('combobox', { name: /Chứng chỉ 2 – nhóm Có 1 trong/ }));
    expect(screen.queryByRole('option', { name: /QLNN chuyên viên/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Hành chính/ })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Phải có đủ/ }));
    expect(screen.queryByRole('option', { name: /QLNN chuyên viên/ })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Quản lý bệnh viện/ })).toBeInTheDocument();
  });

  it('bỏ tick nhóm: ẩn ô và xóa lựa chọn', async () => {
    setup();
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    const any = form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' });
    await user.click(any);
    await user.click(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ }));
    await user.click(await screen.findByRole('option', { name: /Quản lý bệnh viện/ }));
    await user.click(any);
    expect(form.queryByRole('combobox', { name: /Chứng chỉ 1/ })).not.toBeInTheDocument();
    await user.click(any);
    expect(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ })).toHaveValue('');
  });

  it('tick nhóm mà không chọn: báo lỗi tại nhóm, không gọi PUT', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.click(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Chọn ít nhất 1 chứng chỉ')).toBeInTheDocument();
    expect(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Phải có đủ/ })).toHaveFocus();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('lỗi 400 của backend hiện dưới đúng nhóm', async () => {
    setup({ 'PUT /position-standards/3': errorResponse(400, 'VALIDATION_ERROR', 'x', { certAllItemIds: 'Chứng chỉ không còn trong danh mục nguồn, hãy chọn lại' }) });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.click(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    await user.click(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Phải có đủ/ }));
    await user.click(await screen.findByRole('option', { name: /Quản lý dược/ }));
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    const message = await form.findByText('Chứng chỉ không còn trong danh mục nguồn, hãy chọn lại');
    expect(message.closest('fieldset')).toContainElement(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    expect(form.queryByText('Chọn ít nhất 1 chứng chỉ')).not.toBeInTheDocument();
  });

  it('chưa đặt nguồn hoặc danh mục rỗng: ô bị khóa kèm thông báo và link', async () => {
    setup({ 'GET /planning/criteria-sources': jsonResponse(200, { data: sources.map((s) => (s.criterion === 'MGMT_CERT' ? src('MGMT_CERT') : s)) }) });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.click(form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' }));
    expect(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ })).toBeDisabled();
    expect(form.getByText(/Chưa chọn nguồn Chứng chỉ quản lý\./)).toBeInTheDocument();
    expect(form.getByRole('link', { name: 'Cấu hình nguồn' })).toHaveAttribute('href', '/admin/position-standards?tab=sources');
  });

  it('danh mục chứng chỉ không có mục: thông báo kèm link Mở chức năng', async () => {
    const emptyFns = functions.map((f) => (f.id === 2 ? { ...f, catalogs: [{ ...f.catalogs[0], items: [] }] } : f));
    setup({ 'GET /functions': jsonResponse(200, { data: emptyFns }) });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.click(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    expect(form.getByText(/Danh mục chứng chỉ chưa có mục nào\./)).toBeInTheDocument();
    expect(form.getByRole('link', { name: 'Mở chức năng' })).toHaveAttribute('href', '/admin/functions/2');
  });

  it('dữ liệu cũ 4 chứng chỉ: hiện đủ 4 ô, báo "Tối đa 3 chứng chỉ" và chặn lưu', async () => {
    const legacy = [std(1, 'Điều dưỡng trưởng', 1), std(3, 'Trưởng khoa', 3, { configured: true, version: 1, certAnyItemIds: [80, 81, 82, 83] })];
    const { calls } = setup({ 'GET /position-standards': jsonResponse(200, { data: legacy }) });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=3');
    const form = within(await panel('Trưởng khoa'));
    expect(form.getAllByRole('combobox', { name: /nhóm Có 1 trong/ })).toHaveLength(4);
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Tối đa 3 chứng chỉ')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('"Hủy thay đổi" khôi phục cả 2 nhóm', async () => {
    const saved = [std(3, 'Trưởng khoa', 3, { configured: true, version: 1, certAnyItemIds: [80], certAllItemIds: [81] })];
    setup({ 'GET /position-standards': jsonResponse(200, { data: saved }) });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=3');
    const form = within(await panel('Trưởng khoa'));
    expect(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ })).toHaveValue('QLNN chuyên viên');
    await user.click(form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' }));
    await user.click(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    await user.click(form.getByRole('button', { name: 'Hủy thay đổi' }));
    expect(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ })).toHaveValue('QLNN chuyên viên');
    expect(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Phải có đủ/ })).toHaveValue('Quản lý bệnh viện');
  });

  it('lưu: PUT đúng body kèm version, toast và danh sách được tải lại', async () => {
    let saved = false;
    const { calls } = setup({
      'GET /position-standards': () => jsonResponse(200, { data: saved ? standards.map((s) => (s.positionId === 3 ? { ...s, configured: true, version: 1 } : s)) : standards }),
      'PUT /position-standards/3': () => {
        saved = true;
        return jsonResponse(200, { ...standards[2], configured: true, version: 1 });
      },
    });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.click(form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' }));
    await user.click(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ }));
    await user.click(await screen.findByRole('option', { name: /Quản lý bệnh viện/ }));
    await user.click(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    await user.click(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Phải có đủ/ }));
    await user.click(await screen.findByRole('option', { name: /Quản lý dược/ }));
    await user.type(form.getByRole('textbox', { name: 'Ghi chú' }), 'Ghi chú');
    await user.clear(form.getByRole('textbox', { name: /Tối thiểu/ }));
    await user.type(form.getByRole('textbox', { name: /Tối thiểu/ }), '2,5');
    await user.click(form.getByRole('switch', { name: 'Yêu cầu' }));
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await screen.findByText('Đã lưu tiêu chuẩn chức vụ Trưởng khoa')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      minProItemId: null, minPoliticalItemId: null, certAnyItemIds: [81], certAllItemIds: [82], requireLowerExperience: true, minLowerYears: 2.5, note: 'Ghi chú', version: 0,
    });
    await waitFor(() => expect(calls.filter((c) => c.path === '/position-standards' && c.method === 'GET').length).toBeGreaterThan(1));
  });

  it('chức vụ cấp thấp nhất: khóa tiêu chí kinh nghiệm; chức vụ khác: gợi ý cấp liền kề tính ở client', async () => {
    setup();
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=1');
    const low = within(await panel('Điều dưỡng trưởng'));
    expect(low.getByRole('switch', { name: 'Yêu cầu' })).toBeDisabled();
    expect(low.getByText('Chức vụ này đang ở cấp thấp nhất — tiêu chí kinh nghiệm không áp dụng.')).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Trưởng phòng/ }));
    const high = within(await panel('Trưởng phòng'));
    expect(high.getByText(/Cấp liền kề thấp hơn: cấp 2 \(Phó trưởng khoa\)/)).toBeInTheDocument();
  });

  it('ánh xạ lỗi: 400 minProItemId dưới ô; 409 POSITION_NO_RANK khối lỗi; số năm ngoài 0–40 báo ở client', async () => {
    let mode = 'field';
    const { calls } = setup({
      'PUT /position-standards/3': () =>
        mode === 'field'
          ? errorResponse(400, 'VALIDATION_ERROR', 'Có mục chưa được xếp bậc', { minProItemId: 'Chỉ chọn mục đã được xếp bậc' })
          : errorResponse(409, 'POSITION_NO_RANK', 'Chức vụ chưa có cấp bậc'),
    });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.clear(form.getByRole('textbox', { name: /Tối thiểu/ }));
    await user.type(form.getByRole('textbox', { name: /Tối thiểu/ }), '41');
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Số năm từ 0 đến 40')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await user.clear(form.getByRole('textbox', { name: /Tối thiểu/ }));
    await user.type(form.getByRole('textbox', { name: /Tối thiểu/ }), '1');
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Chỉ chọn mục đã được xếp bậc')).toBeInTheDocument();
    mode = 'rank';
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText(/Chức vụ chưa có cấp bậc, hãy gán cấp bậc trước/)).toBeInTheDocument();
    expect(form.getByRole('link', { name: 'Mở Danh mục › Chức vụ' })).toHaveAttribute('href', '/admin/lookups');
  });

  it('409 VERSION_CONFLICT: hộp "Tiêu chuẩn đã được người khác cập nhật"; tải lại nạp phiên bản mới', async () => {
    let fresh = false;
    setup({
      'GET /position-standards': () => jsonResponse(200, { data: fresh ? standards.map((s) => (s.positionId === 3 ? { ...s, configured: true, version: 5, note: 'Mới' } : s)) : standards }),
      'PUT /position-standards/3': errorResponse(409, 'VERSION_CONFLICT', 'Đã đổi', { version: '5' }),
    });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.type(form.getByRole('textbox', { name: 'Ghi chú' }), 'x');
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await screen.findByRole('alertdialog', { name: 'Tiêu chuẩn đã được người khác cập nhật' })).toBeInTheDocument();
    fresh = true;
    await user.click(screen.getByRole('button', { name: 'Tải lại tiêu chuẩn' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Mới'));
  });

  it('đổi chức vụ khi đang có thay đổi chưa lưu: hỏi xác nhận', async () => {
    setup();
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.type(form.getByRole('textbox', { name: 'Ghi chú' }), 'x');
    await user.click(screen.getByRole('option', { name: /Phó trưởng khoa/ }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Bạn có thay đổi chưa lưu' });
    await user.click(within(dialog).getByRole('button', { name: 'Ở lại' }));
    expect(screen.getByRole('form', { name: 'Tiêu chuẩn Trưởng khoa' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Phó trưởng khoa/ }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Bỏ thay đổi' }));
    expect(await screen.findByRole('form', { name: 'Tiêu chuẩn Phó trưởng khoa' })).toBeInTheDocument();
  });

  it('không có chức vụ nào có cấp: trạng thái rỗng dẫn tới Danh mục', async () => {
    setup({ 'GET /position-standards': jsonResponse(200, { data: [] }) });
    open();
    expect(await screen.findByText('Chưa có chức vụ nào có cấp bậc')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Danh mục › Chức vụ' })).toBeInTheDocument();
  });

  it('lỗi tải: ErrorState có Thử lại', async () => {
    let fail = true;
    setup({ 'GET /position-standards': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi') : jsonResponse(200, { data: standards })) });
    const user = userEvent.setup();
    open();
    expect(await screen.findByText('Không tải được tiêu chuẩn chức vụ')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('listbox', { name: 'Chức vụ có cấp bậc' })).toBeInTheDocument();
  });
});

describe('tab Nguồn tiêu chí', () => {
  const card = async (name: string) => within(await screen.findByRole('region', { name: new RegExp(name) }));

  it('4 thẻ với chip trạng thái; thẻ đã đặt nạp bậc hiện có', async () => {
    setup();
    open('/admin/position-standards?tab=sources');
    const pro = await card('Trình độ chuyên môn');
    expect(pro.getByText('Đã cấu hình')).toBeInTheDocument();
    expect(pro.getByRole('textbox', { name: 'Bậc của Đại học' })).toHaveValue('3');
    expect(pro.getByRole('textbox', { name: 'Bậc của Thạc sĩ' })).toHaveValue('');
    expect((await card('Lý luận chính trị')).getByText('Chưa cấu hình')).toBeInTheDocument();
    expect((await card('Kinh nghiệm giữ chức vụ')).getByText('Chưa cấu hình')).toBeInTheDocument();
  });

  it('lưu thẻ PRO: gửi chỉ các mục có bậc; đổi bậc không đổi nguồn thì không hỏi xác nhận', async () => {
    const { calls } = setup({ 'PUT /planning/criteria-sources/PRO': jsonResponse(200, sources[0]) });
    const user = userEvent.setup();
    open('/admin/position-standards?tab=sources');
    const pro = await card('Trình độ chuyên môn');
    await user.type(pro.getByRole('textbox', { name: 'Bậc của Thạc sĩ' }), '4');
    await user.click(pro.getByRole('button', { name: 'Lưu nguồn Trình độ chuyên môn' }));
    expect(await screen.findByText('Đã lưu nguồn Trình độ chuyên môn')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      functionId: 1, fieldId: 100, ranks: [{ catalogItemId: 70, rankValue: 1 }, { catalogItemId: 71, rankValue: 3 }, { catalogItemId: 72, rankValue: 4 }],
    });
  });

  it('bậc ngoài 1–20 báo lỗi tại dòng, không gọi PUT', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    open('/admin/position-standards?tab=sources');
    const pro = await card('Trình độ chuyên môn');
    await user.type(pro.getByRole('textbox', { name: 'Bậc của Thạc sĩ' }), '25');
    await user.click(pro.getByRole('button', { name: 'Lưu nguồn Trình độ chuyên môn' }));
    expect(await pro.findByText('Bậc từ 1 đến 20')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('chứng chỉ quản lý: không còn cột xếp bậc, chỉ xem số mục; lưu không gửi ranks', async () => {
    const { calls } = setup({ 'PUT /planning/criteria-sources/MGMT_CERT': jsonResponse(200, sources[2]) });
    const user = userEvent.setup();
    open('/admin/position-standards?tab=sources');
    const cert = await card('Chứng chỉ quản lý');
    expect(cert.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(cert.queryByText('Dùng cho tiêu chuẩn')).not.toBeInTheDocument();
    expect(cert.getByText('Danh mục có 5 mục — tất cả dùng được làm yêu cầu chứng chỉ.')).toBeInTheDocument();
    await user.click(cert.getByRole('button', { name: 'Lưu nguồn Chứng chỉ quản lý' }));
    await screen.findByText('Đã lưu nguồn Chứng chỉ quản lý');
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ functionId: 2, fieldId: 200 });
  });

  it('409 SOURCE_IN_USE hiện khối lỗi trong thẻ kèm link Tiêu chuẩn chức vụ', async () => {
    setup({ 'PUT /planning/criteria-sources/MGMT_CERT': errorResponse(409, 'SOURCE_IN_USE', 'Chưa đổi được: 2 chức vụ đang dùng chứng chỉ của nguồn hiện tại.') });
    const user = userEvent.setup();
    open('/admin/position-standards?tab=sources');
    const cert = await card('Chứng chỉ quản lý');
    await user.click(cert.getByRole('button', { name: 'Lưu nguồn Chứng chỉ quản lý' }));
    expect(await cert.findByText(/Chưa đổi được: 2 chức vụ đang dùng chứng chỉ/)).toBeInTheDocument();
    expect(cert.getByRole('link', { name: 'Mở Tiêu chuẩn chức vụ' })).toHaveAttribute('href', '/admin/position-standards');
  });

  it('đổi trường của nguồn đã cấu hình: hỏi xác nhận trước khi lưu', async () => {
    const { calls } = setup({
      'PUT /planning/criteria-sources/POLITICAL': jsonResponse(200, sources[1]),
      'PUT /planning/criteria-sources/PRO': jsonResponse(200, sources[0]),
    });
    const user = userEvent.setup();
    open('/admin/position-standards?tab=sources');
    const pro = await card('Trình độ chuyên môn');
    await user.click(pro.getByRole('combobox', { name: /Chức năng/ }));
    await user.click(await screen.findByRole('option', { name: /Chứng chỉ/ }));
    await user.click(pro.getByRole('combobox', { name: /Trường/ }));
    await user.click(await screen.findByRole('option', { name: 'Chứng chỉ' }));
    await user.click(pro.getByRole('button', { name: 'Lưu nguồn Trình độ chuyên môn' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Đổi nguồn tiêu chí' });
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu nguồn' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ functionId: 2, fieldId: 200, ranks: [] }));
  });

  it('thẻ chưa cấu hình: bắt buộc chọn chức năng/trường; lỗi 400 của backend hiện dưới ô', async () => {
    const { calls } = setup({ 'PUT /planning/criteria-sources/POLITICAL': errorResponse(400, 'VALIDATION_ERROR', 'x', { fieldId: 'Trường phải là trường danh mục riêng (catalog)' }) });
    const user = userEvent.setup();
    open('/admin/position-standards?tab=sources');
    const political = await card('Lý luận chính trị');
    await user.click(political.getByRole('button', { name: 'Lưu nguồn Lý luận chính trị' }));
    expect(await political.findByText('Chọn chức năng')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await user.click(political.getByRole('combobox', { name: /Chức năng/ }));
    await user.click(await screen.findByRole('option', { name: /Trình độ chuyên môn/ }));
    await user.click(political.getByRole('combobox', { name: /Trường/ }));
    await user.click(await screen.findByRole('option', { name: 'Loại bằng' }));
    await user.click(political.getByRole('button', { name: 'Lưu nguồn Lý luận chính trị' }));
    expect(await political.findByText('Trường phải là trường danh mục riêng (catalog)')).toBeInTheDocument();
  });

  it('thẻ Kinh nghiệm: mỗi ô chỉ cho chọn trường đúng kiểu; lưu gửi fieldMap', async () => {
    const { calls } = setup({ 'PUT /planning/criteria-sources/EXPERIENCE': jsonResponse(200, sources[3]) });
    const user = userEvent.setup();
    open('/admin/position-standards?tab=sources');
    const exp = await card('Kinh nghiệm giữ chức vụ');
    await user.click(exp.getByRole('combobox', { name: /Chức năng/ }));
    await user.click(await screen.findByRole('option', { name: /Quá trình công tác/ }));

    await user.click(exp.getByRole('combobox', { name: /Ngày bắt đầu/ }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Từ ngày', 'Đến ngày']);
    await user.click(screen.getByRole('option', { name: 'Từ ngày' }));
    await user.click(exp.getByRole('combobox', { name: /Ngày kết thúc/ }));
    await user.click(await screen.findByRole('option', { name: 'Đến ngày' }));
    await user.click(exp.getByRole('combobox', { name: /Chức vụ/ }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Chức vụ']);
    await user.click(screen.getByRole('option', { name: 'Chức vụ' }));
    expect(exp.queryByRole('checkbox', { name: 'Nghỉ việc' })).not.toBeInTheDocument();
    expect(exp.getByText('Chọn trường Loại để chọn các loại bị loại.')).toBeInTheDocument();
    await user.click(exp.getByRole('combobox', { name: /Loại \(tùy chọn\)/ }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Loại']);
    await user.click(screen.getByRole('option', { name: 'Loại' }));
    await user.click(exp.getByRole('checkbox', { name: 'Nghỉ việc' }));
    await user.click(exp.getByRole('button', { name: 'Lưu nguồn Kinh nghiệm giữ chức vụ' }));
    await screen.findByText('Đã lưu nguồn Kinh nghiệm giữ chức vụ');
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      functionId: 3, fieldMap: { fromFieldId: 300, toFieldId: 301, positionFieldId: 302, typeFieldId: 303, excludedTypeItemIds: [90] },
    });
  });

  it('nguồn Kinh nghiệm đang hỏng (trường đã bị xóa): banner vàng', async () => {
    setup({
      'GET /planning/criteria-sources': jsonResponse(200, {
        data: [...sources.slice(0, 3), src('EXPERIENCE', { functionId: 3, fieldMap: { fromFieldId: 300, toFieldId: 999, positionFieldId: 302, typeFieldId: null, excludedTypeItemIds: [] }, updatedAt: '2026-12-04T01:00:00.000Z' })],
      }),
    });
    open('/admin/position-standards?tab=sources');
    expect(await screen.findByText(/Nguồn dữ liệu đang không dùng được — rà soát sẽ báo/)).toBeInTheDocument();
  });

  it('lỗi tải nguồn: ErrorState có Thử lại', async () => {
    setup({ 'GET /planning/criteria-sources': errorResponse(500, 'INTERNAL', 'Lỗi') });
    open('/admin/position-standards?tab=sources');
    expect(await screen.findByText('Không tải được nguồn tiêu chí')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
