import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FunctionDefinition } from '../../../api/functions';
import type { CriterionSource } from '../../../api/planning';
import type { MajorSource, PositionStandard, StandardGroup } from '../../../api/positionStandards';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const grp = (extra: Partial<StandardGroup> = {}): StandardGroup => ({
  id: null, isDefault: true, name: 'Các khoa/phòng còn lại', departments: [], proOptions: [], minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [],
  requireLowerExperience: false, minLowerYears: 0, note: null, configured: false, version: 0, updatedAt: null, ...extra,
});
/** `group` ghi đè nhóm mặc định; `custom` là các nhóm tự đặt. */
const std = (positionId: number, name: string, rankLevel: number, extra: { configured?: boolean; group?: Partial<StandardGroup>; custom?: StandardGroup[] } = {}): PositionStandard => ({
  positionId, code: name.toUpperCase().replace(/\s/g, ''), name, rankLevel, isActive: true, configured: extra.configured ?? false,
  groups: [grp({ configured: extra.configured ?? false, id: extra.configured ? positionId * 10 : null, ...extra.group }), ...(extra.custom ?? [])],
});
const standards = [
  std(1, 'Điều dưỡng trưởng', 1, { configured: true, group: { version: 2 } }),
  std(2, 'Phó trưởng khoa', 2, { configured: true, group: { version: 1 } }),
  std(3, 'Trưởng khoa', 3),
  std(4, 'Trưởng phòng', 3),
];

const item = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({ id, code, name, sortOrder: id, isActive: true, deleted: false, ...extra });
const field = (id: number, functionId: number, label: string, type: string, options: Record<string, unknown> = {}) => ({
  id, functionId, key: `k${id}`, label, type, required: false, sortOrder: id, filterable: false, showInList: true, options,
});
const fn = (id: number, name: string, fields: unknown[], catalogs: unknown[] = []) => ({ id, code: `fn${id}`, name, description: null, sortOrder: id, isActive: true, fields, catalogs });

const BANG = [item(70, 'TC', 'Trung cấp'), item(71, 'DH', 'Đại học'), item(72, 'THS', 'Thạc sĩ')];
const CHUNG_CHI = [item(80, 'QLNN', 'QLNN chuyên viên'), item(81, 'QLBV', 'Quản lý bệnh viện'), item(82, 'DUOC', 'Quản lý dược'), item(83, 'TCYT', 'Tài chính y tế'), item(84, 'HC', 'Hành chính', { isActive: false })];
const LOAI_QT = [item(90, 'NV', 'Nghỉ việc'), item(91, 'DH', 'Đi học')];
const catalogRow = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, description: null, sortOrder: id, isActive: true, isSystem: false, origin: 'CUSTOM', originFunction: null, version: 1, deleted: false, itemCount: 0, fieldCount: 0, ...extra,
});
const catalogRows = [catalogRow(1, 'LOAI_BANG', 'Loại bằng'), catalogRow(2, 'CHUNG_CHI_QL', 'Chứng chỉ quản lý'), catalogRow(3, 'LOAI_QT', 'Loại quá trình', { isActive: false }), catalogRow(4, 'POSITION', 'Chức vụ', { isSystem: true, origin: 'SYSTEM' })];

// Sau chuyển đổi danh mục (CATALOG_UNIFY_V1): trường nguồn là `lookup`, mục lấy từ GET /lookups/:mã.
const functions = [
  fn(1, 'Trình độ chuyên môn', [field(100, 1, 'Loại bằng', 'lookup', { lookupType: 'LOAI_BANG' })]),
  fn(2, 'Chứng chỉ quản lý', [field(200, 2, 'Chứng chỉ', 'lookup', { lookupType: 'CHUNG_CHI_QL' })]),
  fn(3, 'Quá trình công tác', [
    field(300, 3, 'Từ ngày', 'date'), field(301, 3, 'Đến ngày', 'date'), field(302, 3, 'Chức vụ', 'lookup', { lookupType: 'POSITION' }),
    field(303, 3, 'Loại', 'lookup', { lookupType: 'LOAI_QT' }), field(304, 3, 'Ghi chú', 'text'),
  ]),
] as FunctionDefinition[];

const src = (criterion: CriterionSource['criterion'], extra: Partial<CriterionSource> = {}): CriterionSource => ({
  criterion, functionId: null, fieldId: null, ranks: [], fieldMap: null, updatedAt: null, ...extra,
});
const sources = [
  src('PRO', { functionId: 1, fieldId: 100, ranks: [{ catalogItemId: 70, rankValue: 1 }, { catalogItemId: 71, rankValue: 3 }], updatedAt: '2026-12-04T01:00:00.000Z' }),
  src('POLITICAL'),
  src('EXPERIENCE'),
];

/** Nguồn chứng chỉ do backend suy ra từ chức năng "Chứng chỉ quản lý" (id 2), không qua nguồn tiêu chí. */
const certSource = (itemsOf: ReturnType<typeof item>[] = CHUNG_CHI) => jsonResponse(200, {
  functionId: 2, fieldId: 200, items: itemsOf.map(({ id, code, name, isActive }) => ({ id, code, name, isActive })),
});
const MAJORS = [
  { id: 600, code: 'QLBV', name: 'Quản lý bệnh viện', isActive: true },
  { id: 601, code: 'YTCC', name: 'Y tế công cộng', isActive: true },
  { id: 602, code: 'NK', name: 'Nội khoa', isActive: true },
  { id: 603, code: 'CU', name: 'Ngoại khoa cũ', isActive: false },
];
/** Nguồn chuyên ngành do backend suy ra (`GET /position-standards/major-source`). */
const majorSource = (extra: Partial<MajorSource> = {}) => jsonResponse(200, {
  status: 'OK', functionId: 1, functionName: 'Trình độ chuyên môn', fieldId: 101, catalogId: 12, items: MAJORS, ...extra,
} satisfies MajorSource);
const NO_CERT_FUNCTION = jsonResponse(200, { functionId: null, fieldId: null, items: [] });

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /planning/work-history/pending': errorResponse(409, 'CONFLICT', 'x'),
    'GET /position-standards': jsonResponse(200, { data: standards }),
    'GET /position-standards/cert-source': certSource(),
    'GET /position-standards/major-source': majorSource(),
    'GET /planning/criteria-sources': jsonResponse(200, { data: sources }),
    'GET /functions': jsonResponse(200, { data: functions }),
    'GET /lookup-catalogs': jsonResponse(200, { data: catalogRows, total: catalogRows.length }),
    'GET /lookups/LOAI_BANG': jsonResponse(200, { data: BANG, total: BANG.length }),
    'GET /lookups/CHUNG_CHI_QL': jsonResponse(200, { data: CHUNG_CHI, total: CHUNG_CHI.length }),
    'GET /lookups/LOAI_QT': jsonResponse(200, { data: LOAI_QT, total: LOAI_QT.length }),
    ...extra,
  });

/** Mở ô chọn một và chọn mục có tên khớp `option`. */
const pick = async (user: ReturnType<typeof userEvent.setup>, form: ReturnType<typeof within>, label: RegExp, option: RegExp) => {
  await user.click(form.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
};

const open = (path = '/admin/position-standards') => renderApp(path);
const panel = async (name: string) => screen.findByRole('form', { name: `Tiêu chuẩn ${name}` });

describe('trang Tiêu chuẩn chức vụ', () => {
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
    expect(screen.getByText(/Chưa chọn nguồn dữ liệu cho một số tiêu chí/).closest('[role="status"]')).toHaveTextContent('Chưa chọn nguồn dữ liệu cho một số tiêu chí');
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
    expect(screen.getByText('Chưa chọn nguồn dữ liệu — cấu hình ở Quản trị › Nguồn dữ liệu tiêu chí.')).toBeInTheDocument();
  });

  it('hồi quy lỗi 9.2: chứng chỉ không cần xếp bậc, tick nhóm vẫn hiện 3 ô chọn được; mục đã chọn biến khỏi ô khác', async () => {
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
    setup({ 'PUT /position-standards/3/groups/default': errorResponse(400, 'VALIDATION_ERROR', 'x', { certAllItemIds: 'Chứng chỉ không còn trong danh mục nguồn, hãy chọn lại' }) });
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

  it('chưa có chức năng "Chứng chỉ quản lý": ô bị khóa kèm thông báo và link tạo ở Chức năng', async () => {
    setup({ 'GET /position-standards/cert-source': NO_CERT_FUNCTION });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.click(form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' }));
    expect(form.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ })).toBeDisabled();
    expect(form.getByText(/Chưa có chức năng "Chứng chỉ quản lý"\./)).toBeInTheDocument();
    expect(form.getByRole('link', { name: 'Tạo ở Chức năng' })).toHaveAttribute('href', '/admin/functions');
  });

  it('danh mục chứng chỉ không có mục: thông báo kèm link Mở chức năng', async () => {
    setup({ 'GET /position-standards/cert-source': certSource([]) });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await user.click(form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }));
    expect(form.getByText(/Danh mục chứng chỉ của chức năng "Chứng chỉ quản lý" chưa có mục nào\./)).toBeInTheDocument();
    expect(form.getByRole('link', { name: 'Mở chức năng' })).toHaveAttribute('href', '/admin/functions/2');
  });

  it('dữ liệu cũ 4 chứng chỉ: hiện đủ 4 ô, báo "Tối đa 3 chứng chỉ" và chặn lưu', async () => {
    const legacy = [std(1, 'Điều dưỡng trưởng', 1), std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1, certAnyItemIds: [80, 81, 82, 83] } })];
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
    const saved = [std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1, certAnyItemIds: [80], certAllItemIds: [81] } })];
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
      'GET /position-standards': () => jsonResponse(200, { data: saved ? standards.map((s) => (s.positionId === 3 ? std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1 } }) : s)) : standards }),
      'PUT /position-standards/3/groups/default': () => {
        saved = true;
        return jsonResponse(200, std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1 } }));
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
    expect(await screen.findByText("Đã lưu tiêu chuẩn nhóm 'Các khoa/phòng còn lại' của Trưởng khoa")).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      proOptions: [], minPoliticalItemId: null, certAnyItemIds: [81], certAllItemIds: [82], requireLowerExperience: true, minLowerYears: 2.5, note: 'Ghi chú', version: 0,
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

  it('ánh xạ lỗi: 400 proOptions.0.minItemId dưới ô trình độ; 409 POSITION_NO_RANK khối lỗi; số năm ngoài 0–40 báo ở client', async () => {
    let mode = 'field';
    const { calls } = setup({
      'PUT /position-standards/3/groups/default': () =>
        mode === 'field'
          ? errorResponse(400, 'VALIDATION_ERROR', 'Có mục chưa được xếp bậc', { 'proOptions.0.minItemId': 'Chỉ chọn mục đã được xếp bậc' })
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
    await pick(user, form, /Trình độ chuyên môn tối thiểu/, /Đại học/);
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Trình độ này chưa được xếp bậc. Hãy xếp bậc ở Nguồn dữ liệu tiêu chí.')).toBeInTheDocument();
    expect(form.getByRole('link', { name: 'Nguồn dữ liệu tiêu chí' })).toHaveAttribute('href', '/admin/criteria-sources');
    mode = 'rank';
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText(/Chức vụ chưa có cấp bậc, hãy gán cấp bậc trước/)).toBeInTheDocument();
    expect(form.getByRole('link', { name: 'Mở Danh mục › Chức vụ' })).toHaveAttribute('href', '/admin/catalogs?c=POSITION');
  });

  it('409 VERSION_CONFLICT: hộp "Tiêu chuẩn đã được người khác cập nhật"; tải lại nạp phiên bản mới', async () => {
    let fresh = false;
    setup({
      'GET /position-standards': () => jsonResponse(200, { data: fresh ? standards.map((s) => (s.positionId === 3 ? std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 5, note: 'Mới' } }) : s)) : standards }),
      'PUT /position-standards/3/groups/default': errorResponse(409, 'VERSION_CONFLICT', 'Đã đổi', { version: '5' }),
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

describe('khối Trình độ chuyên môn: 2 phương án + chuyên ngành', () => {
  const ALT = 'Thêm trình độ thay thế (chỉ cần đạt 1 trong 2)';
  const MAJOR_LABEL = 'Chuyên ngành';
  const MAJOR2_LABEL = 'Chuyên ngành của trình độ thay thế';

  it('ô tick khóa khi trình độ thứ nhất trống; tick hiện khung thay thế, bỏ tick xóa lựa chọn của nó', async () => {
    setup();
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    expect(form.getByRole('checkbox', { name: ALT })).toBeDisabled();
    expect(form.getByText('Chọn trình độ thứ nhất trước')).toBeInTheDocument();
    expect(form.getByRole('combobox', { name: MAJOR_LABEL })).toBeDisabled();
    await pick(user, form, /Trình độ chuyên môn tối thiểu/, /Trung cấp/);
    expect(form.getByRole('checkbox', { name: ALT })).toBeEnabled();
    await user.click(form.getByRole('checkbox', { name: ALT }));
    await pick(user, form, /Trình độ thay thế – trình độ tối thiểu/, /Đại học/);
    expect(form.getByRole('combobox', { name: /Trình độ thay thế – trình độ tối thiểu/ })).toHaveValue('Đại học');
    await user.click(form.getByRole('checkbox', { name: ALT }));
    expect(form.queryByRole('combobox', { name: /Trình độ thay thế/ })).not.toBeInTheDocument();
    await user.click(form.getByRole('checkbox', { name: ALT }));
    expect(form.getByRole('combobox', { name: /Trình độ thay thế – trình độ tối thiểu/ })).toHaveValue('');
  });

  it('mục đã chọn ở một phương án bị loại khỏi danh sách phương án kia', async () => {
    setup();
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await pick(user, form, /Trình độ chuyên môn tối thiểu/, /Trung cấp/);
    await user.click(form.getByRole('checkbox', { name: ALT }));
    await user.click(form.getByRole('combobox', { name: /Trình độ thay thế – trình độ tối thiểu/ }));
    const names = (await screen.findAllByRole('option')).map((o) => o.textContent ?? '');
    expect(names.join()).not.toContain('Trung cấp');
    expect(names.join()).toContain('Đại học');
  });

  it('tick mà trình độ thứ hai trống, hoặc xóa trình độ thứ nhất khi đang tick: báo lỗi, không gọi PUT', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await pick(user, form, /Trình độ chuyên môn tối thiểu/, /Trung cấp/);
    await user.click(form.getByRole('checkbox', { name: ALT }));
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Chọn trình độ thứ hai hoặc bỏ tick')).toBeInTheDocument();
    expect(form.getByRole('combobox', { name: /Trình độ thay thế – trình độ tối thiểu/ })).toHaveFocus();
    await user.click(form.getByRole('button', { name: 'Xóa lựa chọn Trình độ chuyên môn tối thiểu' }));
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Chọn trình độ thứ nhất hoặc bỏ tick trình độ thứ hai')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('lưu 2 phương án kèm chuyên ngành: payload proOptions đúng', async () => {
    const { calls } = setup({ 'PUT /position-standards/3/groups/default': () => jsonResponse(200, std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1 } })) });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await pick(user, form, /Trình độ chuyên môn tối thiểu/, /Trung cấp/);
    await pick(user, form, /^Chuyên ngành$/, /Quản lý bệnh viện/);
    await user.click(screen.getByRole('option', { name: /Y tế công cộng/ }));
    expect(screen.queryByRole('option', { name: /Ngoại khoa cũ/ })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(form.getByRole('checkbox', { name: ALT }));
    await pick(user, form, /Trình độ thay thế – trình độ tối thiểu/, /Đại học/);
    await pick(user, form, new RegExp(`^${MAJOR2_LABEL}$`), /Nội khoa/);
    await user.keyboard('{Escape}');
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await screen.findByText("Đã lưu tiêu chuẩn nhóm 'Các khoa/phòng còn lại' của Trưởng khoa")).toBeInTheDocument();
    expect((calls.find((c) => c.method === 'PUT')?.body as { proOptions: unknown }).proOptions).toEqual([
      { minItemId: 70, majorItemIds: [600, 601] },
      { minItemId: 71, majorItemIds: [602] },
    ]);
  });

  it('chuyên ngành: bỏ từng chip, "Bỏ hết"; "Hủy thay đổi" khôi phục cả phương án thay thế và chuyên ngành', async () => {
    const saved = [std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1, proOptions: [{ minItemId: 70, majorItemIds: [600, 601] }, { minItemId: 71, majorItemIds: [602] }] } })];
    setup({ 'GET /position-standards': jsonResponse(200, { data: saved }) });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=3');
    const form = within(await panel('Trưởng khoa'));
    expect(form.getByRole('checkbox', { name: ALT })).toBeChecked();
    expect(form.getByText('Quản lý bệnh viện')).toBeInTheDocument();
    await user.click(form.getByRole('button', { name: 'Bỏ Quản lý bệnh viện' }));
    expect(form.queryByText('Quản lý bệnh viện')).not.toBeInTheDocument();
    await user.click(form.getByRole('button', { name: `Bỏ hết ${MAJOR2_LABEL}` }));
    await user.click(form.getByRole('checkbox', { name: ALT }));
    expect(form.queryByText('Nội khoa')).not.toBeInTheDocument();
    await user.click(form.getByRole('button', { name: 'Hủy thay đổi' }));
    expect(form.getByRole('checkbox', { name: ALT })).toBeChecked();
    expect(form.getByText('Quản lý bệnh viện')).toBeInTheDocument();
    expect(form.getByText('Nội khoa')).toBeInTheDocument();
  });

  it.each([
    ['NO_PRO_SOURCE', { status: 'NO_PRO_SOURCE', functionId: null, functionName: null, fieldId: null, catalogId: null, items: [] }, 'Chưa đặt nguồn Trình độ chuyên môn', 'Cấu hình nguồn', '/admin/criteria-sources'],
    ['NO_MAJOR_FIELD', { status: 'NO_MAJOR_FIELD', catalogId: null, fieldId: null, items: [] }, 'Chưa có danh mục "Chuyên ngành" trong chức năng "Trình độ chuyên môn".', 'Tạo ở Chức năng', '/admin/functions/1'],
    ['danh mục rỗng', { items: [] }, 'Danh mục Chuyên ngành chưa có mục nào.', 'Mở chức năng', '/admin/functions/1'],
  ] as Array<[string, Partial<MajorSource>, string, string, string]>)('chưa có danh mục chuyên ngành (%s): thông báo kèm link, ô khóa, vẫn lưu được tiêu chí khác', async (_name, source, message, linkName, href) => {
    const { calls } = setup({
      'GET /position-standards/major-source': majorSource(source),
      'PUT /position-standards/3/groups/default': () => jsonResponse(200, std(3, 'Trưởng khoa', 3, { configured: true })),
    });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await pick(user, form, /Trình độ chuyên môn tối thiểu/, /Đại học/);
    expect(await form.findByText(message)).toBeInTheDocument();
    expect(form.getByRole('link', { name: linkName })).toHaveAttribute('href', href);
    expect(form.getByRole('combobox', { name: MAJOR_LABEL })).toBeDisabled();
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    await screen.findByText("Đã lưu tiêu chuẩn nhóm 'Các khoa/phòng còn lại' của Trưởng khoa");
    expect((calls.find((c) => c.method === 'PUT')?.body as { proOptions: unknown }).proOptions).toEqual([{ minItemId: 71, majorItemIds: [] }]);
  });

  it('đã lưu chuyên ngành nhưng nguồn mất: chip chỉ đọc "Mục #id", "Bỏ hết" vẫn dùng được', async () => {
    const saved = [std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1, proOptions: [{ minItemId: 71, majorItemIds: [600] }] } })];
    setup({
      'GET /position-standards': jsonResponse(200, { data: saved }),
      'GET /position-standards/major-source': majorSource({ status: 'NO_MAJOR_FIELD', catalogId: null, fieldId: null, items: [] }),
    });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=3');
    const form = within(await panel('Trưởng khoa'));
    expect(form.getByText('Mục #600')).toBeInTheDocument();
    expect(form.queryByRole('button', { name: 'Bỏ Mục #600' })).not.toBeInTheDocument();
    await user.click(form.getByRole('button', { name: `Bỏ hết ${MAJOR_LABEL}` }));
    expect(form.queryByText('Mục #600')).not.toBeInTheDocument();
  });

  it('mục chuyên ngành đang ẩn đã có trong tiêu chuẩn hiện chip "(đã ẩn)"', async () => {
    const saved = [std(3, 'Trưởng khoa', 3, { configured: true, group: { version: 1, proOptions: [{ minItemId: 71, majorItemIds: [603] }] } })];
    setup({ 'GET /position-standards': jsonResponse(200, { data: saved }) });
    open('/admin/position-standards?positionId=3');
    const form = within(await panel('Trưởng khoa'));
    expect(form.getByText('Ngoại khoa cũ (đã ẩn)')).toBeInTheDocument();
  });

  it('lỗi 400 proOptions.* hiện đúng ô', async () => {
    let mode = 0;
    const replies: Array<Record<string, string>> = [
      { 'proOptions.1': 'x' },
      { 'proOptions.0.majorItemIds': 'x' },
      { proOptions: 'x' },
    ];
    setup({ 'PUT /position-standards/3/groups/default': () => errorResponse(400, 'VALIDATION_ERROR', 'x', replies[mode]) });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    await pick(user, form, /Trình độ chuyên môn tối thiểu/, /Trung cấp/);
    await user.click(form.getByRole('checkbox', { name: ALT }));
    await pick(user, form, /Trình độ thay thế – trình độ tối thiểu/, /Đại học/);
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Trình độ thay thế đang trùng trình độ thứ nhất. Hãy đổi trình độ hoặc chuyên ngành.')).toBeInTheDocument();
    mode = 1;
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText(/Chuyên ngành không còn trong danh mục/)).toBeInTheDocument();
    mode = 2;
    await user.click(form.getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await form.findByText('Chỉ được đặt tối đa 2 trình độ')).toBeInTheDocument();
  });

  it('lỗi tải nguồn chuyên ngành: banner kèm Thử lại', async () => {
    let fail = true;
    setup({ 'GET /position-standards/major-source': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi') : majorSource()) });
    const user = userEvent.setup();
    open();
    const form = within(await panel('Trưởng khoa'));
    expect(await form.findByText('Không tải được danh mục Chuyên ngành')).toBeInTheDocument();
    fail = false;
    await user.click(form.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(form.queryByText('Không tải được danh mục Chuyên ngành')).not.toBeInTheDocument());
  });
});

describe('nhóm khoa/phòng của chức vụ', () => {
  const dept = (id: number, name: string, extra: Record<string, unknown> = {}) => ({ id, code: `K${id}`, name, sortOrder: id, isActive: true, deleted: false, unitId: 1, ...extra });
  const DEPARTMENTS = [dept(1, 'Khoa Xét nghiệm'), dept(2, 'Khoa CĐHA'), dept(3, 'Khoa Nội'), dept(4, 'Khoa Dược', { isActive: false })];
  const groupDept = (id: number, name: string, extra: Record<string, unknown> = {}) => ({ id, name, unitName: 'Bệnh viện A', isActive: true, deleted: false, ...extra });
  const custom = (extra: Partial<StandardGroup> = {}) => grp({
    id: 55, isDefault: false, name: 'Khối Cận lâm sàng', configured: true, version: 3, departments: [groupDept(1, 'Khoa Xét nghiệm'), groupDept(2, 'Khoa CĐHA')],
    note: 'Riêng', ...extra,
  });
  const withGroup = [
    std(1, 'Điều dưỡng trưởng', 1, { configured: true, group: { version: 2 } }),
    std(2, 'Phó trưởng khoa', 2, { configured: true, group: { version: 1, note: 'Mặc định' }, custom: [custom()] }),
    std(3, 'Trưởng khoa', 3),
  ];
  const setupGroups = (extra: Handlers = {}) => setup({
    'GET /position-standards': jsonResponse(200, { data: withGroup }),
    'GET /units': jsonResponse(200, { data: [{ id: 1, code: 'BVA', name: 'Bệnh viện A', sortOrder: 1, isActive: true, deleted: false }] }),
    'GET /departments': jsonResponse(200, { data: DEPARTMENTS, total: 4 }),
    ...extra,
  });
  /** Biểu mẫu hiện tại (biểu mẫu được dựng lại khi đổi nhóm nên không giữ tham chiếu cũ). */
  const live = () => within(screen.getByRole('form', { name: /^Tiêu chuẩn / }));
  const tab = (name: string | RegExp) => screen.findByRole('tab', { name });

  it('tab nhóm: nhóm mặc định đứng đầu (tên chỉ đọc, không có nút xóa), nhóm tự đặt kèm số khoa; chip "+1 nhóm" ở danh sách trái', async () => {
    setupGroups();
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2');
    await panel('Phó trưởng khoa');
    const tabs = within(await screen.findByRole('tablist', { name: 'Nhóm tiêu chuẩn' })).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Các khoa/phòng còn lại', 'Khối Cận lâm sàng (2)']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(live().getByRole('textbox', { name: 'Tên nhóm' })).toHaveAttribute('readonly');
    expect(live().queryByRole('button', { name: 'Xóa nhóm' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('option', { name: /Phó trưởng khoa/ })).getByText('+1 nhóm')).toBeInTheDocument();
    expect(within(screen.getByRole('option', { name: /Điều dưỡng trưởng/ })).queryByText(/nhóm/)).not.toBeInTheDocument();
    await user.click(tabs[1]);
    expect(await live().findByRole('textbox', { name: /Tên nhóm/ })).toHaveValue('Khối Cận lâm sàng');
    expect(live().getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Riêng');
    expect(live().getByText('Khoa Xét nghiệm')).toBeInTheDocument();
    expect(live().getByRole('button', { name: 'Xóa nhóm' })).toBeInTheDocument();
  });

  it('mở thẳng bằng ?groupId=; groupId lạ → về nhóm mặc định kèm thông báo', async () => {
    setupGroups();
    const { unmount } = open('/admin/position-standards?positionId=2&groupId=55');
    expect(await screen.findByRole('textbox', { name: /Tên nhóm/ })).toHaveValue('Khối Cận lâm sàng');
    expect(await tab(/Khối Cận lâm sàng/)).toHaveAttribute('aria-selected', 'true');
    unmount();
    open('/admin/position-standards?positionId=2&groupId=999');
    expect(await screen.findByText('Không tìm thấy nhóm')).toBeInTheDocument();
    expect(await tab('Các khoa/phòng còn lại')).toHaveAttribute('aria-selected', 'true');
  });

  it('thêm nhóm: tiêu chí sao chép từ nhóm mặc định; thiếu tên/khoa báo lỗi không gửi; khoa thuộc nhóm khác bị khóa; lưu gửi POST và chuyển sang nhóm mới', async () => {
    let created = false;
    const newGroup = custom({ id: 77, name: 'Khối Nội', version: 1, departments: [groupDept(3, 'Khoa Nội')], note: 'Mặc định' });
    const { calls } = setupGroups({
      'GET /position-standards': () => jsonResponse(200, { data: created ? [withGroup[0], std(2, 'Phó trưởng khoa', 2, { configured: true, group: { version: 1, note: 'Mặc định' }, custom: [custom(), newGroup] }), withGroup[2]] : withGroup }),
      'POST /position-standards/2/groups': () => {
        created = true;
        return jsonResponse(201, { ...withGroup[1], groupId: 77 });
      },
    });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2');
    await panel('Phó trưởng khoa');
    await user.click(await screen.findByRole('button', { name: '+ Thêm nhóm khoa/phòng' }));
    expect(await tab('Nhóm mới')).toHaveAttribute('aria-selected', 'true');
    expect(live().getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Mặc định');
    expect(live().getByRole('textbox', { name: /Tên nhóm/ })).toHaveFocus();
    await user.click(live().getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await live().findByText('Nhập tên nhóm (tối đa 100 ký tự)')).toBeInTheDocument();
    expect(live().getByText('Chọn ít nhất 1 khoa/phòng')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await user.type(live().getByRole('textbox', { name: /Tên nhóm/ }), 'Khối Nội');
    await user.click(live().getByRole('combobox', { name: /Khoa\/phòng/ }));
    const locked = await screen.findByRole('option', { name: /Khoa Xét nghiệm/ });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).toHaveTextContent('thuộc nhóm Khối Cận lâm sàng');
    expect(screen.queryByRole('option', { name: /Khoa Dược/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Khoa Nội/ }));
    await user.keyboard('{Escape}');
    await user.click(live().getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await screen.findByText("Đã lưu tiêu chuẩn nhóm 'Khối Nội' của Phó trưởng khoa")).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: 'Khối Nội', departmentIds: [3], proOptions: [], minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [],
      requireLowerExperience: false, minLowerYears: 0, note: 'Mặc định',
    });
    expect(await tab(/Khối Nội/)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('textbox', { name: /Tên nhóm/ })).toHaveValue('Khối Nội');
  });

  it('khoa đã ẩn trong nhóm hiện chip "(đã ẩn)"; sửa nhóm gửi PUT kèm tên, khoa, version', async () => {
    const hidden = custom({ departments: [groupDept(1, 'Khoa Xét nghiệm'), groupDept(4, 'Khoa Dược', { isActive: false })] });
    const { calls } = setupGroups({
      'GET /position-standards': jsonResponse(200, { data: [withGroup[0], std(2, 'Phó trưởng khoa', 2, { configured: true, custom: [hidden] }), withGroup[2]] }),
      'PUT /position-standards/2/groups/55': () => jsonResponse(200, withGroup[1]),
    });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2&groupId=55');
    await panel('Phó trưởng khoa');
    expect(await live().findByText('Khoa Dược (đã ẩn)')).toBeInTheDocument();
    await user.click(live().getByRole('button', { name: 'Bỏ Khoa Dược' }));
    await user.type(live().getByRole('textbox', { name: 'Ghi chú' }), '!');
    await user.click(live().getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    await screen.findByText(/Đã lưu tiêu chuẩn nhóm 'Khối Cận lâm sàng'/);
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ name: 'Khối Cận lâm sàng', departmentIds: [1], note: 'Riêng!', version: 3 });
  });

  it('409 DEPARTMENT_IN_OTHER_GROUP: lỗi dưới ô khoa/phòng nêu khoa và nhóm, giữ dữ liệu đang nhập, tải lại danh sách nhóm', async () => {
    const { calls } = setupGroups({
      'PUT /position-standards/2/groups/55': errorResponse(409, 'DEPARTMENT_IN_OTHER_GROUP', 'x', { departmentIds: 'x', departmentName: 'Khoa Xét nghiệm', groupName: 'Khối Lâm sàng' }),
    });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2&groupId=55');
    await panel('Phó trưởng khoa');
    await user.type(await live().findByRole('textbox', { name: 'Ghi chú' }), '!');
    const before = calls.filter((c) => c.path === '/position-standards' && c.method === 'GET').length;
    await user.click(live().getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await live().findByText("Khoa 'Khoa Xét nghiệm' vừa được thêm vào nhóm 'Khối Lâm sàng' (người khác vừa lưu). Hãy bỏ khoa này khỏi danh sách rồi lưu lại.")).toBeInTheDocument();
    expect(live().getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Riêng!');
    await waitFor(() => expect(calls.filter((c) => c.path === '/position-standards' && c.method === 'GET').length).toBeGreaterThan(before));
    expect(live().getByRole('combobox', { name: /Khoa\/phòng/ })).toHaveFocus();
  });

  it('lỗi 400 tên trùng hiện dưới ô tên', async () => {
    setupGroups({ 'PUT /position-standards/2/groups/55': errorResponse(400, 'VALIDATION_ERROR', 'x', { name: 'Tên nhóm đã tồn tại trong chức vụ này' }) });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2&groupId=55');
    await panel('Phó trưởng khoa');
    await user.type(await live().findByRole('textbox', { name: 'Ghi chú' }), '!');
    await user.click(live().getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await live().findByText('Đã có nhóm tên này trong chức vụ. Hãy đặt tên khác.')).toBeInTheDocument();
  });

  it('xóa nhóm: hộp xác nhận nêu số khoa; DELETE kèm version; xong về nhóm mặc định', async () => {
    let deleted = false;
    const { calls } = setupGroups({
      'GET /position-standards': () => jsonResponse(200, { data: deleted ? [withGroup[0], std(2, 'Phó trưởng khoa', 2, { configured: true }), withGroup[2]] : withGroup }),
      'DELETE /position-standards/2/groups/55': () => {
        deleted = true;
        return jsonResponse(200, { id: 55, deleted: true });
      },
    });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2&groupId=55');
    await panel('Phó trưởng khoa');
    await user.click(await live().findByRole('button', { name: 'Xóa nhóm' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Xóa nhóm 'Khối Cận lâm sàng'?" });
    expect(dialog).toHaveTextContent("2 khoa/phòng sẽ dùng tiêu chuẩn nhóm 'Các khoa/phòng còn lại'.");
    await user.click(within(dialog).getByRole('button', { name: 'Xóa nhóm' }));
    expect(await screen.findByText("Đã xóa nhóm 'Khối Cận lâm sàng'")).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ version: 3 });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Các khoa/phòng còn lại' })).toHaveAttribute('aria-selected', 'true'));
    expect(screen.queryByRole('tab', { name: /Khối Cận lâm sàng/ })).not.toBeInTheDocument();
  });

  it('chuyển nhóm khi còn thay đổi chưa lưu: hộp cảnh báo; Ở lại giữ nguyên, Bỏ thay đổi mới chuyển', async () => {
    setupGroups();
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2');
    await panel('Phó trưởng khoa');
    await user.type(await live().findByRole('textbox', { name: 'Ghi chú' }), 'x');
    await user.click(await tab(/Khối Cận lâm sàng/));
    const dialog = await screen.findByRole('alertdialog', { name: 'Bạn có thay đổi chưa lưu' });
    await user.click(within(dialog).getByRole('button', { name: 'Ở lại' }));
    expect(live().getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Mặc địnhx');
    await user.click(await tab(/Khối Cận lâm sàng/));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Bỏ thay đổi' }));
    expect(await screen.findByRole('textbox', { name: /Tên nhóm/ })).toHaveValue('Khối Cận lâm sàng');
  });

  it('409 VERSION_CONFLICT khi sửa nhóm: mở hộp xung đột phiên bản', async () => {
    setupGroups({ 'PUT /position-standards/2/groups/55': errorResponse(409, 'VERSION_CONFLICT', 'Đã đổi', { version: '4' }) });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2&groupId=55');
    await panel('Phó trưởng khoa');
    await user.type(await live().findByRole('textbox', { name: 'Ghi chú' }), '!');
    await user.click(live().getByRole('button', { name: 'Lưu tiêu chuẩn' }));
    expect(await screen.findByRole('alertdialog', { name: 'Tiêu chuẩn đã được người khác cập nhật' })).toBeInTheDocument();
  });

  it('chức vụ chưa khai báo nhóm mặc định mà có nhóm tự đặt: banner vàng; chức vụ không có nhóm riêng: chú thích', async () => {
    const onlyCustom = std(2, 'Phó trưởng khoa', 2, { custom: [custom()] });
    setupGroups({ 'GET /position-standards': jsonResponse(200, { data: [onlyCustom, std(3, 'Trưởng khoa', 3)] }) });
    const user = userEvent.setup();
    open('/admin/position-standards?positionId=2');
    expect(await screen.findByText(/Chưa khai báo nhóm "Các khoa\/phòng còn lại", nên các khoa\/phòng ngoài nhóm tự đặt chưa được xét tiêu chuẩn/)).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Trưởng khoa/ }));
    expect(await screen.findByText('Chưa có nhóm riêng. Mọi khoa/phòng dùng nhóm "Các khoa/phòng còn lại".')).toBeInTheDocument();
  });
});

describe('trang Nguồn dữ liệu tiêu chí (/admin/criteria-sources)', () => {
  const card = async (name: string) => within(await screen.findByRole('region', { name: new RegExp(name) }));

  it('3 thẻ (không có thẻ Chứng chỉ quản lý) với chip trạng thái; thẻ đã đặt nạp bậc hiện có', async () => {
    setup();
    open('/admin/criteria-sources');
    const pro = await card('Trình độ chuyên môn');
    expect(pro.getByText('Đã cấu hình')).toBeInTheDocument();
    expect(await pro.findByRole('textbox', { name: 'Bậc của Đại học' })).toHaveValue('3');
    expect(pro.getByRole('textbox', { name: 'Bậc của Thạc sĩ' })).toHaveValue('');
    expect((await card('Lý luận chính trị')).getByText('Chưa cấu hình')).toBeInTheDocument();
    expect((await card('Kinh nghiệm giữ chức vụ')).getByText('Chưa cấu hình')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Chứng chỉ quản lý/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Chứng chỉ quản lý không cần cấu hình/)).toBeInTheDocument();
  });

  it('lưu thẻ PRO: gửi chỉ các mục có bậc; đổi bậc không đổi nguồn thì không hỏi xác nhận', async () => {
    const { calls } = setup({ 'PUT /planning/criteria-sources/PRO': jsonResponse(200, sources[0]) });
    const user = userEvent.setup();
    open('/admin/criteria-sources');
    const pro = await card('Trình độ chuyên môn');
    await user.type(await pro.findByRole('textbox', { name: 'Bậc của Thạc sĩ' }), '4');
    await user.click(pro.getByRole('button', { name: 'Lưu nguồn Trình độ chuyên môn' }));
    expect(await screen.findByText('Đã lưu nguồn Trình độ chuyên môn')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      functionId: 1, fieldId: 100, ranks: [{ catalogItemId: 70, rankValue: 1 }, { catalogItemId: 71, rankValue: 3 }, { catalogItemId: 72, rankValue: 4 }],
    });
  });

  it('bậc ngoài 1–20 báo lỗi tại dòng, không gọi PUT', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    open('/admin/criteria-sources');
    const pro = await card('Trình độ chuyên môn');
    await user.type(await pro.findByRole('textbox', { name: 'Bậc của Thạc sĩ' }), '25');
    await user.click(pro.getByRole('button', { name: 'Lưu nguồn Trình độ chuyên môn' }));
    expect(await pro.findByText('Bậc từ 1 đến 20')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('đổi trường của nguồn đã cấu hình: hỏi xác nhận trước khi lưu', async () => {
    const { calls } = setup({
      'PUT /planning/criteria-sources/POLITICAL': jsonResponse(200, sources[1]),
      'PUT /planning/criteria-sources/PRO': jsonResponse(200, sources[0]),
    });
    const user = userEvent.setup();
    open('/admin/criteria-sources');
    const pro = await card('Trình độ chuyên môn');
    await user.click(pro.getByRole('combobox', { name: /Chức năng/ }));
    await user.click(await screen.findByRole('option', { name: /Chứng chỉ/ }));
    await user.click(pro.getByRole('combobox', { name: /Trường/ }));
    await user.click(await screen.findByRole('option', { name: /^Chứng chỉ/ }));
    await user.click(pro.getByRole('button', { name: 'Lưu nguồn Trình độ chuyên môn' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Đổi nguồn tiêu chí' });
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu nguồn' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ functionId: 2, fieldId: 200, ranks: [] }));
  });

  it('thẻ chưa cấu hình: bắt buộc chọn chức năng/trường; lỗi 400 của backend hiện dưới ô', async () => {
    const { calls } = setup({ 'PUT /planning/criteria-sources/POLITICAL': errorResponse(400, 'VALIDATION_ERROR', 'x', { fieldId: 'Trường phải là trường kiểu Danh mục (lookup)' }) });
    const user = userEvent.setup();
    open('/admin/criteria-sources');
    const political = await card('Lý luận chính trị');
    await user.click(political.getByRole('button', { name: 'Lưu nguồn Lý luận chính trị' }));
    expect(await political.findByText('Chọn chức năng')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await user.click(political.getByRole('combobox', { name: /Chức năng/ }));
    await user.click(await screen.findByRole('option', { name: /Trình độ chuyên môn/ }));
    await user.click(political.getByRole('combobox', { name: /Trường/ }));
    await user.click(await screen.findByRole('option', { name: /^Loại bằng/ }));
    await user.click(political.getByRole('button', { name: 'Lưu nguồn Lý luận chính trị' }));
    expect(await political.findByText('Trường phải là trường kiểu Danh mục (lookup)')).toBeInTheDocument();
  });

  it('thẻ Kinh nghiệm: mỗi ô chỉ cho chọn trường đúng kiểu; lưu gửi fieldMap', async () => {
    const { calls } = setup({ 'PUT /planning/criteria-sources/EXPERIENCE': jsonResponse(200, sources[2]) });
    const user = userEvent.setup();
    open('/admin/criteria-sources');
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

  it('ô Trường chỉ liệt kê trường kiểu Danh mục (không POSITION), kèm dòng phụ "Danh mục: <tên>"', async () => {
    setup();
    const user = userEvent.setup();
    open('/admin/criteria-sources');
    const political = await card('Lý luận chính trị');
    await user.click(political.getByRole('combobox', { name: /Chức năng/ }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([
      expect.stringContaining('Trình độ chuyên môn'), expect.stringContaining('Chứng chỉ quản lý'), expect.stringContaining('Quá trình công tác'),
    ]);
    await user.click(screen.getByRole('option', { name: /Quá trình công tác/ }));
    await user.click(political.getByRole('combobox', { name: /Trường/ }));
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Loại');
    expect(options[0]).toHaveTextContent('Danh mục: Loại quá trình (đã ẩn)');
    expect(political.getByText(/Chỉ trường kiểu Danh mục\. Đổi trường sẽ xóa các bậc đang nhập/)).toBeInTheDocument();
  });

  it('chức năng chỉ có trường POSITION hoặc không có trường Danh mục: hiện hướng dẫn và liên kết thiết kế chức năng', async () => {
    setup({
      'GET /functions': jsonResponse(200, { data: [...functions, fn(9, 'Chỉ có chức vụ', [field(900, 9, 'Chức vụ', 'lookup', { lookupType: 'POSITION' })])] }),
    });
    const user = userEvent.setup();
    open('/admin/criteria-sources');
    const political = await card('Lý luận chính trị');
    await user.click(political.getByRole('combobox', { name: /Chức năng/ }));
    expect(screen.queryByRole('option', { name: /Chỉ có chức vụ/ })).not.toBeInTheDocument();
  });

  it('cấu hình cũ sau chuyển đổi (trường trỏ danh mục đã ẩn): vẫn chọn sẵn đúng và hiện tên mục', async () => {
    setup({
      'GET /planning/criteria-sources': jsonResponse(200, {
        data: [src('PRO', { functionId: 3, fieldId: 303, ranks: [{ catalogItemId: 90, rankValue: 2 }], updatedAt: '2026-12-04T01:00:00.000Z' }), sources[1], sources[2]],
      }),
    });
    open('/admin/criteria-sources');
    const pro = await card('Trình độ chuyên môn');
    expect(await pro.findByRole('textbox', { name: 'Bậc của Nghỉ việc' })).toHaveValue('2');
    expect(pro.getByRole('combobox', { name: /Trường/ })).toHaveValue('Loại');
    expect(pro.queryByText(/Nguồn dữ liệu đang không dùng được/)).not.toBeInTheDocument();
  });

  it('không tải được danh mục của trường: báo lỗi nhỏ có Thử lại', async () => {
    setup({ 'GET /lookups/LOAI_BANG': errorResponse(500, 'INTERNAL', 'Lỗi') });
    open('/admin/criteria-sources');
    const pro = await card('Trình độ chuyên môn');
    expect(await pro.findByText('Không tải được danh mục của trường.')).toBeInTheDocument();
    expect(pro.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('nguồn Kinh nghiệm đang hỏng (trường đã bị xóa): banner vàng', async () => {
    setup({
      'GET /planning/criteria-sources': jsonResponse(200, {
        data: [...sources.slice(0, 2), src('EXPERIENCE', { functionId: 3, fieldMap: { fromFieldId: 300, toFieldId: 999, positionFieldId: 302, typeFieldId: null, excludedTypeItemIds: [] }, updatedAt: '2026-12-04T01:00:00.000Z' })],
      }),
    });
    open('/admin/criteria-sources');
    expect(await screen.findByText(/Nguồn dữ liệu đang không dùng được — rà soát sẽ báo/)).toBeInTheDocument();
  });

  it('lỗi tải nguồn: ErrorState có Thử lại', async () => {
    setup({ 'GET /planning/criteria-sources': errorResponse(500, 'INTERNAL', 'Lỗi') });
    open('/admin/criteria-sources');
    expect(await screen.findByText('Không tải được nguồn tiêu chí')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
