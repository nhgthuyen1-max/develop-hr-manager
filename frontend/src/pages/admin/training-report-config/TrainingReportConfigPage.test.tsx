import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportConfig } from '../../../api/trainingReports';
import { layoutHandlers, lookupItems } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser, type MockCall } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';
import { mapServerErrors, parseHeadcount, shortfalls, toDraft, toPutBody } from './configDraft';

afterEach(() => vi.unstubAllGlobals());

const CONFIG_PATH = '/admin/training-report-config';
const full = (over: Partial<ReportConfig> = {}): ReportConfig => ({
  typeGroups: [
    { typeItemId: 101, code: 'DAO_TAO_CM', name: 'Đào tạo chuyên môn', group: 'DT' },
    { typeItemId: 104, code: 'CHUNG_CHI_KHAC', name: 'Chứng chỉ khác', group: 'NONE' },
  ],
  titles: [
    { titleId: 1, name: 'Bác sĩ chính', rank: 2, jobGroup: 'CM', marker: 'DOCTOR' },
    { titleId: 2, name: 'Điều dưỡng hạng IV', rank: null, jobGroup: 'CM', marker: 'NURSE' },
    { titleId: 3, name: 'Kỹ thuật viên', rank: null, jobGroup: null, marker: null },
  ],
  civilServantTypeIds: [1], majorityEthnicityIds: [1], totalDoctors: 154, totalNurses: null, version: 3,
  unconfigured: { typeGroups: [], titlesWithoutRank: [], titlesWithoutJobGroup: [], civilServantTypes: false, majorityEthnicities: false },
  ...over,
});
const complete = (): ReportConfig => full({
  typeGroups: [{ typeItemId: 101, code: 'DAO_TAO_CM', name: 'Đào tạo chuyên môn', group: 'DT' }],
  titles: [{ titleId: 1, name: 'Bác sĩ chính', rank: 2, jobGroup: 'CM', marker: 'DOCTOR' }],
});

type Handlers = Parameters<typeof mockApi>[0];
function setup(config: ReportConfig = full(), extra: Handlers = {}) {
  return mockApi({
    ...layoutHandlers(),
    'GET /training-reports/config': jsonResponse(200, config),
    'GET /lookups/EMPLOYEE_TYPE': jsonResponse(200, lookupItems(['Viên chức', 'Nhân viên hợp đồng'])),
    'GET /lookups/ETHNICITY': jsonResponse(200, lookupItems(['Kinh', 'Tày'])),
    ...extra,
  });
}
const putBody = (calls: MockCall[]) => calls.find((c) => c.method === 'PUT' && c.path === '/training-reports/config')?.body as Record<string, unknown>;
const axeOptions = { rules: { 'color-contrast': { enabled: false } } };

describe('trang Cấu hình báo cáo đào tạo', () => {
  it('cấu hình đủ: Callout "Cấu hình đã đủ.", chưa có thanh lưu; hiện 4 khối với giá trị đã lưu', async () => {
    setup(complete());
    renderApp(CONFIG_PATH);
    expect(await screen.findByText('Cấu hình đã đủ.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Cấu hình báo cáo đào tạo' })).toBeInTheDocument();
    for (const name of ['1. Loại hình → nhóm trong biểu', '2. Chức danh nghề nghiệp', '3. Nhân sự', '4. Tổng số bác sĩ, điều dưỡng']) expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Nhóm biểu của loại hình Đào tạo chuyên môn' })).toHaveValue('DT');
    expect(screen.getByRole('combobox', { name: 'Hạng của Bác sĩ chính' })).toHaveValue('2');
    expect(screen.getByRole('checkbox', { name: 'Viên chức' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Nhân viên hợp đồng' })).not.toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Tổng số bác sĩ của đơn vị' })).toHaveValue('154');
    expect(screen.queryByRole('region', { name: 'Lưu cấu hình' })).not.toBeInTheDocument();
  });

  it('Callout còn thiếu theo bản đang sửa: đếm lại ngay khi chọn hạng, kèm liên kết "Đi tới"', async () => {
    setup();
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    expect(await screen.findByText('1 loại hình chưa xếp nhóm')).toBeInTheDocument();
    expect(screen.getByText('2 chức danh chưa có hạng')).toBeInTheDocument();
    expect(screen.getByText('1 chức danh chưa có nhóm vị trí việc làm')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Đi tới' })[0]).toHaveAttribute('href', '#loai-hinh');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Hạng của Điều dưỡng hạng IV' }), '4');
    expect(screen.getByText('1 chức danh chưa có hạng')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Nhóm biểu của loại hình Chứng chỉ khác' }), 'VTVL');
    expect(screen.queryByText('1 loại hình chưa xếp nhóm')).not.toBeInTheDocument();
  });

  it('chưa chọn loại nhân viên/dân tộc: lỗi tại nhóm, Callout đỏ nêu biểu bị chặn, vẫn cho lưu', async () => {
    const { calls } = setup(full({ civilServantTypeIds: [], majorityEthnicityIds: [] }), { 'PUT /training-reports/config': jsonResponse(200, full({ version: 4 })) });
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    expect(await screen.findByText('Chưa chọn loại nhân viên "Viên chức"')).toBeInTheDocument();
    expect(screen.getByText('Chưa chọn dân tộc đa số')).toBeInTheDocument();
    expect(screen.getByText('Hãy chọn ít nhất một loại nhân viên')).toBeInTheDocument();
    expect(screen.getByText('Hãy chọn ít nhất một dân tộc')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Tày' }));
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    await waitFor(() => expect(putBody(calls)).toMatchObject({ civilServantTypeIds: [], majorityEthnicityIds: [2] }));
  });

  it('sửa → hiện thanh lưu dính; Lưu gửi TOÀN BỘ cấu hình theo thứ tự đã tải kèm version; thành công: toast, nạp lại, thanh biến mất', async () => {
    const saved = full({ version: 4, titles: full().titles.map((t) => (t.titleId === 2 ? { ...t, rank: 4 } : t)) });
    const { calls } = setup(full(), { 'PUT /training-reports/config': jsonResponse(200, saved) });
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Hạng của Điều dưỡng hạng IV' }), '4');
    // lọc/tìm không được làm đổi thứ tự mảng gửi đi
    await user.type(screen.getByRole('searchbox', { name: 'Tìm chức danh' }), 'dieu duong');
    const bar = screen.getByRole('region', { name: 'Lưu cấu hình' });
    expect(within(bar).getByText('Có thay đổi chưa lưu')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Lưu cấu hình' }));
    expect(await screen.findByText('Đã lưu cấu hình báo cáo.')).toBeInTheDocument();
    expect(putBody(calls)).toEqual({
      typeGroups: [{ typeItemId: 101, group: 'DT' }, { typeItemId: 104, group: 'NONE' }],
      titles: [
        { titleId: 1, rank: 2, jobGroup: 'CM', marker: 'DOCTOR' },
        { titleId: 2, rank: 4, jobGroup: 'CM', marker: 'NURSE' },
        { titleId: 3, rank: null, jobGroup: null, marker: null },
      ],
      civilServantTypeIds: [1], majorityEthnicityIds: [1], totalDoctors: 154, totalNurses: null, version: 3,
    });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Lưu cấu hình' })).not.toBeInTheDocument());
  });

  it('máy chủ trả cùng version → toast "Không có thay đổi."', async () => {
    setup(full(), { 'PUT /training-reports/config': jsonResponse(200, full()) });
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    await user.type(await screen.findByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' }), '451');
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    expect(await screen.findByText('Không có thay đổi.')).toBeInTheDocument();
  });

  it('Hoàn tác thay đổi đưa form về bản đã tải', async () => {
    setup();
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    await user.type(await screen.findByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' }), '451');
    await user.click(screen.getByRole('button', { name: 'Hoàn tác thay đổi' }));
    expect(screen.getByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' })).toHaveValue('');
    expect(screen.queryByRole('region', { name: 'Lưu cấu hình' })).not.toBeInTheDocument();
  });

  it('400 theo khóa: lỗi ngay dưới ô đúng hàng, Callout "Có N lỗi cần sửa", ô lỗi nhận focus', async () => {
    setup(full(), {
      'PUT /training-reports/config': errorResponse(400, 'VALIDATION', 'Dữ liệu không hợp lệ', {
        'titles.1.rank': 'Hạng từ 1 đến 5', 'typeGroups.1.group': 'Nhóm ANQP đối tượng 1 không có loại hình nào', 'civilServantTypeIds.0': 'Loại nhân viên bị trùng', totalNurses: 'Tổng số điều dưỡng tối đa 1000000',
      }),
    });
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    await user.type(await screen.findByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' }), '5');
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    expect(await screen.findByText('Có 4 lỗi cần sửa')).toBeInTheDocument();
    const nurseRow = screen.getByRole('rowheader', { name: 'Điều dưỡng hạng IV' }).closest('tr') as HTMLElement;
    expect(within(nurseRow).getByText('Hạng từ 1 đến 5')).toBeInTheDocument();
    const typeRow = screen.getByRole('rowheader', { name: /Chứng chỉ khác/ }).closest('tr') as HTMLElement;
    expect(within(typeRow).getByText('Nhóm ANQP đối tượng 1 không có loại hình nào')).toBeInTheDocument();
    expect(screen.getByText('Loại nhân viên bị trùng')).toBeInTheDocument();
    expect(screen.getByText('Tổng số điều dưỡng tối đa 1000000')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Hạng của Điều dưỡng hạng IV' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('số tổng sai (chữ): báo lỗi tại ô, không gửi PUT', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    const box = await screen.findByRole('textbox', { name: 'Tổng số bác sĩ của đơn vị' });
    await user.clear(box);
    await user.type(box, '2000000');
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    expect(await screen.findByText('Tổng số bác sĩ phải là số nguyên không âm, tối đa 1.000.000')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('409 phiên bản cũ: hộp xung đột; "Tải lại cấu hình" nạp bản mới và bỏ thay đổi', async () => {
    let reads = 0;
    const { calls } = setup(full(), {
      'GET /training-reports/config': () => jsonResponse(200, reads++ === 0 ? full() : full({ version: 9, totalNurses: 77 })),
      'PUT /training-reports/config': errorResponse(409, 'VERSION_CONFLICT', 'Cấu hình báo cáo đã được người khác cập nhật, vui lòng tải lại'),
    });
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    await user.type(await screen.findByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' }), '5');
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    const box = await screen.findByRole('alertdialog');
    expect(within(box).getByText(/Có người vừa lưu thay đổi cho cấu hình này/)).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Tải lại cấu hình' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' })).toHaveValue('77'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'GET' && c.path === '/training-reports/config').length).toBe(2);
  });

  it('cổng ghi đóng (503): toast báo chưa lưu, dữ liệu còn trên màn hình', async () => {
    setup(full(), { 'PUT /training-reports/config': errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang nhập') });
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    await user.type(await screen.findByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' }), '5');
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    expect(await screen.findByText(/Chưa lưu được: hệ thống đang nhập dữ liệu/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' })).toHaveValue('5');
  });

  it('lọc bảng chức danh: tìm không dấu, "Chỉ chưa có hạng", đếm "Hiện X/Y"', async () => {
    setup();
    const user = userEvent.setup();
    renderApp(CONFIG_PATH);
    expect(await screen.findByText('Hiện 3/3 chức danh')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Chỉ chưa có hạng' }));
    expect(screen.getByText('Hiện 2/3 chức danh')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Hạng của Bác sĩ chính' })).not.toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Tìm chức danh' }), 'ky thuat');
    expect(screen.getByText('Hiện 1/3 chức danh')).toBeInTheDocument();
  });

  it('hơn 100 chức danh: phân trang 50 dòng/trang', async () => {
    const titles = Array.from({ length: 120 }, (_, i) => ({ titleId: i + 1, name: `Chức danh ${i + 1}`, rank: 1, jobGroup: 'CM' as const, marker: null }));
    setup(full({ titles }));
    renderApp(CONFIG_PATH);
    expect(await screen.findByText('Hiện 120/120 chức danh')).toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: /^Hạng của / })).toHaveLength(50);
  });

  it('USER vào trang bị chuyển sang /403', async () => {
    setup(full(), { 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    const { router } = renderApp(CONFIG_PATH);
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'));
  });

  it('lỗi tải: ErrorState "Không tải được cấu hình báo cáo." + Thử lại', async () => {
    setup(full(), { 'GET /training-reports/config': errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') });
    renderApp(CONFIG_PATH);
    expect(await screen.findByText('Không tải được cấu hình báo cáo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('axe: có thiếu cấu hình và có lỗi 400', async () => {
    setup(full(), { 'PUT /training-reports/config': errorResponse(400, 'VALIDATION', 'Dữ liệu không hợp lệ', { 'titles.0.rank': 'Hạng từ 1 đến 5' }) });
    const user = userEvent.setup();
    const view = renderApp(CONFIG_PATH);
    await screen.findByText('1 loại hình chưa xếp nhóm');
    expect(await axe(view.container, axeOptions)).toHaveNoViolations();
    await user.type(screen.getByRole('textbox', { name: 'Tổng số điều dưỡng của đơn vị' }), '5');
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    await screen.findByText('Có 1 lỗi cần sửa');
    expect(await axe(view.container, axeOptions)).toHaveNoViolations();
  });
});

describe('configDraft', () => {
  it('parseHeadcount: trống → null, số hợp lệ, sai/quá lớn → undefined', () => {
    expect(parseHeadcount('')).toBeNull();
    expect(parseHeadcount(' 154 ')).toBe(154);
    expect(parseHeadcount('1.000')).toBe(1000);
    expect(parseHeadcount('1000001')).toBeUndefined();
    expect(parseHeadcount('-1')).toBeUndefined();
    expect(parseHeadcount('abc')).toBeUndefined();
  });

  it('toPutBody giữ thứ tự của dữ liệu đã tải; shortfalls đếm theo bản nháp', () => {
    const config = full();
    const draft = toDraft(config);
    expect(toPutBody(config, draft).titles.map((t) => t.titleId)).toEqual([1, 2, 3]);
    expect(shortfalls(draft).map((s) => s.id)).toEqual(['loai-hinh', 'rank', 'job-group']);
    expect(shortfalls({ ...draft, civilServantTypeIds: [] }).at(-1)).toMatchObject({ id: 'civil', blocking: true });
  });

  it('mapServerErrors ánh xạ chỉ số mảng sang khóa UI; mục đã xóa vào danh sách "stale"', () => {
    const config = full();
    const body = toPutBody(config, toDraft(config));
    const mapped = mapServerErrors({ 'titles.2.jobGroup': 'x', 'titles.1.titleId': 'đã xóa', 'typeGroups.0.group': 'y', 'majorityEthnicityIds.0': 'z', lạ: 'w' }, body);
    expect(mapped.fields).toMatchObject({ 'title:3:jobGroup': 'x', 'title:2:titleId': 'đã xóa', 'type:101': 'y', 'majority:1': 'z' });
    expect(mapped.stale).toEqual(['đã xóa']);
    expect(mapped.general).toEqual(['w']);
  });
});

