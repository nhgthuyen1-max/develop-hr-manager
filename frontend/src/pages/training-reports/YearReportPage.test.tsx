import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BnvReport, BoiDuongList, CheckResult, CheckRow, ChuyenMonList } from '../../api/trainingReports';
import { layoutHandlers, referenceHandlers, sampleFunctions } from '../../test/fixtures';
import { course, linkConfig, targetFunctions, typeLookup } from '../../test/trainingFixtures';
import { errorResponse, jsonResponse, mockApi, normalUser, type MockCall } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

const COLUMNS = [
  ['C', 'Tổng số'], ['1', 'Viên chức giữ vị trí việc làm lãnh đạo, quản lý'], ['4', 'Hạng I'], ['6', 'Hạng II'], ['8', 'Hạng III'], ['9', 'Hạng IV'], ['10', 'Hạng V'],
  ['11', 'Từ 30 trở xuống'], ['12', 'Từ 31 đến 40'], ['13', 'Từ 41 đến 50'], ['14', 'Từ 51 đến 60'], ['15', 'Trên 60 tuổi'],
].map(([code, label]) => ({ code, label }));

const bnv = (over: Partial<BnvReport> = {}): BnvReport => ({
  year: 2026, status: 'OK', blockingCount: 0, configIncomplete: false, configReasons: [], columns: COLUMNS,
  rows: [
    { code: '01', label: 'A. Đào tạo viên chức', indent: 0, isCost: false, cells: Array(12).fill(null) },
    { code: '02', label: 'I. Đào tạo trong nước', indent: 1, isCost: false, cells: [12, 3, 1, 4, 2, 2, 0, 1, 5, 4, 2, 0] },
    { code: '03', label: '- Chức danh nghề nghiệp chuyên\nngành', indent: 3, isCost: false, cells: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    { code: '04', label: 'Kinh phí ngân sách', indent: 2, isCost: true, cells: [1245.5, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  ],
  balance: [
    { rule: 'AGE_GROUPS', code: '02', label: 'I. Đào tạo trong nước', expected: 12, actual: 12, ok: true },
    { rule: 'LEADERSHIP_RANKS', code: '02', label: 'I. Đào tạo trong nước', expected: 12, actual: 12, ok: true },
  ],
  balanced: true, ...over,
});

const row = (over: Partial<CheckRow> = {}): CheckRow => ({
  courseId: 5, staffCode: 'NV004', fullName: 'Hoàng Văn D', departmentName: 'Khoa Nội', className: 'Bồi dưỡng QLNN CV', startDate: '2026-03-05', reasons: ['Thiếu dân tộc trong hồ sơ nhân sự'], ...over,
});
const SCOPE = 'Thiếu phạm vi học (trong nước/nước ngoài)';
const ETHNIC = 'Thiếu dân tộc trong hồ sơ nhân sự';
const NO_COST = 'Chưa nhập kinh phí (cả nguồn NSNN và nguồn khác) — tính bằng 0';
const check = (over: Partial<CheckResult> = {}): CheckResult => ({
  year: 2026,
  blocking: [row(), row({ courseId: 6, staffCode: 'NV005', fullName: 'Lý Thị E', reasons: [ETHNIC, SCOPE] }), row({ courseId: 7, staffCode: 'NV006', fullName: 'Mai Văn F', reasons: [SCOPE] })],
  warnings: [row({ courseId: 8, staffCode: 'NV007', fullName: 'Vũ Thị G', reasons: [NO_COST] })],
  byReason: { [ETHNIC]: 2, [SCOPE]: 2, [NO_COST]: 1 },
  configIncomplete: false, configReasons: [], ...over,
});

const boiDuong = (over: Partial<BoiDuongList> = {}): BoiDuongList => ({
  year: 2026,
  rows: [
    { stt: 1, courseId: 5, employeeId: 7, staffCode: 'NV001', fullName: 'Lê Thị C', departmentName: 'Khoa Nội', titleOrPosition: 'Bác sĩ chính', className: 'Cao cấp LLCT', startDate: '2026-03-02', endDate: '2026-06-30', schoolName: 'Học viện CTQG', scope: 'DOMESTIC', cost: 45000000, typeName: 'Lý luận chính trị', professionalTitleName: 'Bác sĩ chính' },
    { stt: 2, courseId: 6, employeeId: 8, staffCode: 'NV002', fullName: 'Trần Văn B', departmentName: 'Khoa Mắt', titleOrPosition: null, className: 'Tập huấn Nhật Bản', startDate: '2026-04-01', endDate: null, schoolName: null, scope: null, cost: null, typeName: 'Chứng chỉ khác', professionalTitleName: null },
  ],
  doctorCount: 12, nurseCount: 30, totalDoctors: 154, totalNurses: 451, doctorPercent: 7.79, nursePercent: 6.65, ...over,
});

const chuyenMon = (): ChuyenMonList => ({
  year: 2026,
  rows: [
    { stt: 1, courseId: 5, employeeId: 7, staffCode: 'NV001', fullName: 'Lê Thị C', departmentName: 'Khoa Nội', titleOrPosition: 'Bác sĩ', className: 'Cao học QLBV', startDate: '2026-01-05', endDate: '2027-12-31', schoolName: 'ĐH Y Hà Nội', scope: 'DOMESTIC', cost: 1, degreeColumn: 'SAU_DAI_HOC' },
    { stt: 2, courseId: 6, employeeId: 8, staffCode: 'NV002', fullName: 'Trần Văn B', departmentName: 'Khoa Mắt', titleOrPosition: null, className: 'Thạc sĩ ở Pháp', startDate: '2026-02-01', endDate: null, schoolName: 'Université Paris', scope: 'FOREIGN', cost: 1, degreeColumn: 'KHAC' },
  ],
});

type Handlers = Parameters<typeof mockApi>[0];
const calls = (all: MockCall[], path: string) => all.filter((c) => c.method === 'GET' && c.path === path);

function setup(extra: Handlers = {}) {
  return mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /functions': jsonResponse(200, { data: [...(sampleFunctions as object[]), ...targetFunctions()] }),
    'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
    'GET /training/link-config': jsonResponse(200, { data: linkConfig() }),
    'GET /training-reports/bnv': jsonResponse(200, bnv()),
    'GET /training-reports/check': jsonResponse(200, check({ blocking: [], warnings: [], byReason: {} })),
    'GET /training-reports/lists/boi-duong': jsonResponse(200, boiDuong()),
    'GET /training-reports/lists/chuyen-mon': jsonResponse(200, chuyenMon()),
    ...extra,
  });
}
const xlsx = (name: string) => new Response('x', { status: 200, headers: { 'Content-Disposition': `attachment; filename="${name}"` } });
const axeOptions = { rules: { 'color-contrast': { enabled: false } } };

describe('Báo cáo năm: tab Biểu BNV', () => {
  it('đủ dữ liệu: nhãn "Đầy đủ", Xuất chính thức bật và không có Xuất bản nháp; xuất không gửi draft', async () => {
    const { calls: all } = setup({ 'GET /training-reports/bnv/export': xlsx('bieu-0208b-dao-tao-boi-duong-2026.xlsx') });
    const user = userEvent.setup();
    renderApp('/training/reports?year=2026');
    expect(await screen.findByText('Đầy đủ — có thể xuất chính thức')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xuất bản nháp' })).not.toBeInTheDocument();
    const official = screen.getByRole('button', { name: 'Xuất chính thức' });
    expect(official).not.toHaveAttribute('aria-disabled');
    await user.click(official);
    expect(await screen.findByText('Đã tải tệp bieu-0208b-dao-tao-boi-duong-2026.xlsx')).toBeInTheDocument();
    expect(all.find((c) => c.path === '/training-reports/bnv/export')?.query).toEqual({ year: '2026' });
  });

  it('INCOMPLETE: "Xuất chính thức" khóa kèm lý do, bấm không gọi API; "Xuất bản nháp" dùng được (draft=1, toast bản nháp)', async () => {
    const { calls: all } = setup({
      'GET /training-reports/bnv': jsonResponse(200, bnv({ status: 'INCOMPLETE', blockingCount: 7, balanced: false })),
      'GET /training-reports/bnv/export': xlsx('bieu-0208b-dao-tao-boi-duong-2026-NHAP.xlsx'),
    });
    const user = userEvent.setup();
    renderApp('/training/reports?year=2026');
    expect(await screen.findByText('Chưa đầy đủ — còn 7 lượt thiếu thông tin')).toBeInTheDocument();
    const official = screen.getByRole('button', { name: 'Xuất chính thức' });
    expect(official).toHaveAttribute('aria-disabled', 'true');
    const reason = 'Chưa xuất chính thức được: còn 7 lượt thiếu thông tin. Sửa ở tab "Kiểm tra dữ liệu", hoặc xuất bản nháp.';
    expect(official).toHaveAccessibleDescription(reason);
    await user.click(official);
    expect(screen.getByText(reason)).toHaveFocus();
    expect(all.some((c) => c.path === '/training-reports/bnv/export')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Xuất bản nháp' }));
    expect(await screen.findByText(/Đã tải tệp bieu-0208b-dao-tao-boi-duong-2026-NHAP\.xlsx\. Đây là bản nháp, chưa gửi Sở\./)).toBeInTheDocument();
    expect(all.find((c) => c.path === '/training-reports/bnv/export')?.query).toEqual({ year: '2026', draft: '1' });
  });

  it('thiếu cấu hình (không có lượt thiếu): nhãn cấu hình + lý do; ADMIN có liên kết, USER được nhắc báo quản trị viên', async () => {
    const config = bnv({ status: 'INCOMPLETE', configIncomplete: true, configReasons: ['Chưa cấu hình dân tộc đa số'] });
    setup({ 'GET /training-reports/bnv': jsonResponse(200, config) });
    const admin = renderApp('/training/reports?year=2026');
    expect(await screen.findByText('Chưa đầy đủ — cấu hình báo cáo chưa đủ')).toBeInTheDocument();
    expect(screen.getByText(/Chưa xuất chính thức được: Chưa cấu hình dân tộc đa số\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Cấu hình báo cáo đào tạo' })).toHaveAttribute('href', '/admin/training-report-config');
    admin.unmount();

    setup({ 'GET /training-reports/bnv': jsonResponse(200, config), 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/training/reports?year=2026');
    expect(await screen.findByText(/Hãy báo quản trị viên bổ sung cấu hình\./)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mở Cấu hình báo cáo đào tạo' })).not.toBeInTheDocument();
  });

  it('409 khi xuất: Callout với message máy chủ và làm mới biểu; không toast lỗi chung', async () => {
    const { calls: all } = setup({
      'GET /training-reports/bnv/export': errorResponse(409, 'TRAINING_REPORT_INCOMPLETE', 'Còn 2 lượt thiếu thông tin — xem Kiểm tra dữ liệu'),
    });
    const user = userEvent.setup();
    renderApp('/training/reports?year=2026');
    await user.click(await screen.findByRole('button', { name: 'Xuất chính thức' }));
    expect(await screen.findByText('Còn 2 lượt thiếu thông tin — xem Kiểm tra dữ liệu')).toBeInTheDocument();
    expect(screen.queryByText('Không xuất được tệp. Hãy thử lại.')).not.toBeInTheDocument();
    await waitFor(() => expect(calls(all, '/training-reports/bnv').length).toBeGreaterThan(1));
  });

  it('bảng: vùng cuộn có nhãn, đầu 3 tầng, dòng tiêu đề nhóm để trống, số 0 hiện "0", kinh phí 3 chữ số thập phân, xuống dòng giữ nguyên', async () => {
    setup();
    renderApp('/training/reports?year=2026');
    const region = await screen.findByRole('region', { name: 'Biểu 0208b' });
    expect(region).toHaveAttribute('tabindex', '0');
    const table = within(region).getByRole('table', { name: 'Biểu 0208b số lượt viên chức được đào tạo, bồi dưỡng năm 2026' });
    for (const text of ['Nội dung', 'Mã số', 'Tổng số', 'Trong đó', 'Chia theo nhóm tuổi', 'Hạng I', 'Hạng V', 'Từ 30 trở xuống', 'Trên 60 tuổi']) {
      expect(within(table).getAllByText(text).length).toBeGreaterThan(0);
    }
    const groupRow = within(table).getByText('A. Đào tạo viên chức').closest('tr') as HTMLElement;
    expect(within(groupRow).getAllByRole('cell').slice(1).every((cell) => cell.textContent === '')).toBe(true);
    const zeroRow = within(table).getByText(/Chức danh nghề nghiệp chuyên/).closest('tr') as HTMLElement;
    expect(within(zeroRow).getAllByText('0').length).toBe(12);
    expect(within(table).getByText('1.245,500')).toBeInTheDocument();
    expect(within(table).getByText('100,000')).toBeInTheDocument();
    expect(within(table).getByText('A. Đào tạo viên chức').closest('th')).toHaveClass('sticky');
  });

  it('dòng lệch cân đối có biểu tượng cảnh báo; khối đối chiếu: Khớp, mở ra chỉ liệt kê phép lệch, "Hiện cả phép khớp"', async () => {
    const lech = bnv({
      balanced: false,
      balance: [
        { rule: 'AGE_GROUPS', code: '02', label: 'I. Đào tạo trong nước', expected: 12, actual: 11, ok: false },
        { rule: 'PARENT_CHILDREN', code: '03', label: 'x', expected: 0, actual: 0, ok: true },
      ],
    });
    setup({ 'GET /training-reports/bnv': jsonResponse(200, lech) });
    const user = userEvent.setup();
    renderApp('/training/reports?year=2026');
    expect(await screen.findByRole('img', { name: 'Dòng này lệch phép kiểm cân đối' })).toBeInTheDocument();
    expect(screen.getByText('Lệch 1/2 phép kiểm')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Đối chiếu cân đối/ }));
    expect(screen.getByText('Tổng số = Σ nhóm tuổi')).toBeInTheDocument();
    expect(screen.queryByText('Dòng cha = Σ dòng con')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Hiện cả phép khớp' }));
    expect(screen.getByText('Dòng cha = Σ dòng con')).toBeInTheDocument();
  });

  it('năm không có lượt nào (toàn 0, đủ dữ liệu): vẫn hiện bảng, Callout "biểu toàn số 0", xuất chính thức dùng được', async () => {
    const zero = bnv({ rows: [{ code: '02', label: 'I. Đào tạo trong nước', indent: 1, isCost: false, cells: Array(12).fill(0) }] });
    setup({ 'GET /training-reports/bnv': jsonResponse(200, zero) });
    renderApp('/training/reports?year=2026');
    expect(await screen.findByText(/Năm 2026 chưa có lớp nào có ngày bắt đầu trong năm — biểu toàn số 0\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xuất chính thức' })).not.toHaveAttribute('aria-disabled');
  });

  it('lỗi tải biểu: ErrorState "Không tải được biểu 0208b." + Thử lại', async () => {
    setup({ 'GET /training-reports/bnv': errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') });
    renderApp('/training/reports?year=2026');
    expect(await screen.findByText('Không tải được biểu 0208b.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('axe: tab biểu BNV', async () => {
    setup();
    const view = renderApp('/training/reports?year=2026');
    await screen.findByRole('region', { name: 'Biểu 0208b' });
    expect(await axe(view.container, axeOptions)).toHaveNoViolations();
  });
});

describe('Báo cáo năm: tab, năm và danh sách', () => {
  it('bnv và check tải ngay, danh sách tải lười khi mở tab; tab lên URL; số lượt thiếu ở nhãn tab', async () => {
    const { calls: all } = setup({ 'GET /training-reports/check': jsonResponse(200, check()) });
    const user = userEvent.setup();
    const { router } = renderApp('/training/reports?year=2026');
    expect(await screen.findByRole('tab', { name: 'Kiểm tra dữ liệu (3)' })).toBeInTheDocument();
    expect(calls(all, '/training-reports/lists/boi-duong')).toHaveLength(0);
    expect(calls(all, '/training-reports/lists/chuyen-mon')).toHaveLength(0);
    await user.click(screen.getByRole('tab', { name: 'Danh sách bồi dưỡng' }));
    await screen.findByText('Cao cấp LLCT', { selector: 'button' });
    expect(router.state.location.search).toBe('?year=2026&tab=boi-duong');
    expect(calls(all, '/training-reports/lists/boi-duong')).toHaveLength(1);
    expect(calls(all, '/training-reports/lists/chuyen-mon')).toHaveLength(0);
  });

  it('tab và năm đọc từ URL; đổi năm gửi lại các truy vấn', async () => {
    const { calls: all } = setup();
    const user = userEvent.setup();
    renderApp('/training/reports?year=2026&tab=kiem-tra');
    expect(await screen.findByRole('tab', { name: 'Kiểm tra dữ liệu', selected: true })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Năm báo cáo' }), '2025');
    await waitFor(() => expect(calls(all, '/training-reports/bnv').at(-1)?.query).toEqual({ year: '2025' }));
    expect(calls(all, '/training-reports/check').at(-1)?.query).toEqual({ year: '2025' });
  });

  it('Danh sách bồi dưỡng: KPI bác sĩ/điều dưỡng "12/154 … 7,79%", phạm vi chưa xác định, tìm không dấu, xuất', async () => {
    const { calls: all } = setup({ 'GET /training-reports/lists/boi-duong/export': xlsx('danh-sach-boi-duong-2026.xlsx') });
    const user = userEvent.setup();
    renderApp('/training/reports?year=2026&tab=boi-duong');
    expect(await screen.findByText('Bác sĩ đã cử đi học')).toBeInTheDocument();
    expect(screen.getByText('Bác sĩ, đạt 7,79%')).toBeInTheDocument();
    expect(screen.getByText('Điều dưỡng, đạt 6,65%')).toBeInTheDocument();
    expect(screen.getByText('Đếm người, không đếm lượt; theo chức danh nghề nghiệp đang ghi ở hồ sơ.')).toBeInTheDocument();
    expect(screen.getByText('Chưa xác định')).toBeInTheDocument();
    expect(screen.getByText('Trong nước')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Tìm trong danh sách' }), 'nhat ban');
    expect(screen.queryByText('Cao cấp LLCT')).not.toBeInTheDocument();
    expect(screen.getByText('Tập huấn Nhật Bản')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    expect(await screen.findByText('Đã tải tệp danh-sach-boi-duong-2026.xlsx')).toBeInTheDocument();
    expect(all.find((c) => c.path === '/training-reports/lists/boi-duong/export')?.query).toEqual({ year: '2026' });
  });

  it('chưa nhập tổng số bác sĩ: chỉ hiện số người và nhắc nhập (ADMIN có liên kết, USER "Báo quản trị viên nhập.")', async () => {
    const noTotals = boiDuong({ totalDoctors: null, doctorPercent: null, totalNurses: 0, nursePercent: null });
    setup({ 'GET /training-reports/lists/boi-duong': jsonResponse(200, noTotals) });
    const admin = renderApp('/training/reports?year=2026&tab=boi-duong');
    expect((await screen.findAllByText(/Chưa nhập tổng số/)).length).toBe(2);
    expect(screen.getAllByRole('link', { name: 'Nhập ở Cấu hình báo cáo đào tạo' })[0]).toHaveAttribute('href', '/admin/training-report-config#tong-so');
    admin.unmount();
    setup({ 'GET /training-reports/lists/boi-duong': jsonResponse(200, noTotals), 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/training/reports?year=2026&tab=boi-duong');
    expect((await screen.findAllByText(/Báo quản trị viên nhập\./)).length).toBe(2);
  });

  it('danh sách rỗng: EmptyState và Xuất Excel tắt', async () => {
    setup({ 'GET /training-reports/lists/boi-duong': jsonResponse(200, boiDuong({ rows: [] })) });
    renderApp('/training/reports?year=2026&tab=boi-duong');
    expect(await screen.findByText('Năm 2026 chưa có lượt bồi dưỡng nào')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toBeDisabled();
  });

  it('Danh sách đào tạo chuyên môn: tên lớp đúng cột trình độ, tên trường theo phạm vi', async () => {
    setup();
    renderApp('/training/reports?year=2026&tab=chuyen-mon');
    const table = await screen.findByRole('table', { name: /Danh sách viên chức được cử đi đào tạo chuyên môn năm 2026/ });
    const first = (await within(table).findByText('Cao học QLBV')).closest('tr') as HTMLElement;
    const cells = within(first).getAllByRole('cell');
    // STT là ô đầu; cột: [rowheader tên], khoa, chức danh, ĐH, SĐH, Khác, bắt đầu, kết thúc, trường TN, trường NN.
    expect(cells[3].textContent).toBe('');
    expect(cells[4]).toHaveTextContent('Cao học QLBV');
    expect(cells[5].textContent).toBe('');
    expect(cells[8]).toHaveTextContent('ĐH Y Hà Nội');
    expect(cells[9].textContent).toBe('');
    const second = within(table).getByText('Thạc sĩ ở Pháp').closest('tr') as HTMLElement;
    const foreign = within(second).getAllByRole('cell');
    expect(foreign[5]).toHaveTextContent('Thạc sĩ ở Pháp');
    expect(foreign[8].textContent).toBe('');
    expect(foreign[9]).toHaveTextContent('Université Paris');
  });

  it('axe: tab danh sách và tab chuyên môn', async () => {
    setup();
    const bd = renderApp('/training/reports?year=2026&tab=boi-duong');
    await screen.findByText('Bác sĩ đã cử đi học');
    expect(await axe(bd.container, axeOptions)).toHaveNoViolations();
    bd.unmount();
    const cm = renderApp('/training/reports?year=2026&tab=chuyen-mon');
    await screen.findByText('Cao học QLBV');
    expect(await axe(cm.container, axeOptions)).toHaveNoViolations();
  });
});

describe('Báo cáo năm: tab Kiểm tra dữ liệu', () => {
  const open = () => renderApp('/training/reports?year=2026&tab=kiem-tra');

  it('nhóm theo lý do với số lượt = byReason, nhóm đầu bung; một lượt nhiều lý do nằm ở nhiều nhóm; KPI', async () => {
    setup({ 'GET /training-reports/check': jsonResponse(200, check()) });
    open();
    expect(await screen.findByText('Cần sửa trước khi xuất chính thức')).toBeInTheDocument();
    const ethnic = screen.getByRole('button', { name: new RegExp(ETHNIC) });
    const scope = screen.getByRole('button', { name: new RegExp(SCOPE.replace(/[()/]/g, '\\$&')) });
    expect(ethnic).toHaveTextContent('2 lượt');
    expect(scope).toHaveTextContent('2 lượt');
    // Hòa số lượt → theo tên: "Thiếu dân tộc…" đứng trước "Thiếu phạm vi…" và là nhóm bung.
    expect(ethnic).toHaveAttribute('aria-expanded', 'true');
    expect(scope).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByText('Lý Thị E').length).toBe(1);
    await userEvent.setup().click(scope);
    expect(screen.getAllByText('Lý Thị E').length).toBe(2);
    expect(screen.getByText('Một lượt có thể thuộc nhiều lý do.')).toBeInTheDocument();
    expect(screen.getByText('Cảnh báo (không chặn xuất)')).toBeInTheDocument();
    expect(screen.getByText('Lượt thiếu thông tin').closest('div')).toHaveTextContent('3');
  });

  it('lý do ở hồ sơ: chỉ "Mở hồ sơ" (tab mới, theo Mã CBVC), không có "Mở lớp"', async () => {
    setup({ 'GET /training-reports/check': jsonResponse(200, check({ blocking: [row()], warnings: [], byReason: { [ETHNIC]: 1 } })) });
    open();
    const link = await screen.findByRole('link', { name: 'Mở hồ sơ NV004 trong tab mới' });
    expect(link).toHaveAttribute('href', '/employees/code/NV004');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.queryByRole('button', { name: /Mở lớp/ })).not.toBeInTheDocument();
  });

  it('lý do ở lớp: "Mở lớp" mở Drawer tại chỗ; lưu xong làm mới check/bnv/danh sách', async () => {
    const reasons = [SCOPE];
    const { calls: all } = setup({
      'GET /training-reports/check': jsonResponse(200, check({ blocking: [row({ reasons })], warnings: [], byReason: { [SCOPE]: 1 } })),
      'GET /training-courses/5': jsonResponse(200, course({ linkData: { chuyen_nganh: 'QL bệnh viện', loai_bang: 601 } })),
      'PATCH /training-courses/5': jsonResponse(200, course({ version: 2, className: 'Bồi dưỡng mới' })),
    });
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Mở lớp "Bồi dưỡng QLNN CV" của NV004 để sửa' }));
    expect(await screen.findByRole('dialog', { name: 'Sửa lớp đào tạo, bồi dưỡng' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Mở hồ sơ/ })).not.toBeInTheDocument();
    const before = { check: calls(all, '/training-reports/check').length, bnv: calls(all, '/training-reports/bnv').length };
    await screen.findByDisplayValue('NV001 — Lê Thị C');
    await user.clear(screen.getByRole('textbox', { name: 'Tên lớp' }));
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Bồi dưỡng mới');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(calls(all, '/training-reports/check').length).toBeGreaterThan(before.check));
    expect(calls(all, '/training-reports/bnv').length).toBeGreaterThan(before.bnv);
  });

  it('lý do cấu hình: ADMIN thấy "Mở Cấu hình" (neo #chuc-danh), USER chỉ thấy "Báo quản trị viên"; chức danh chưa có hạng: USER chỉ có Mở hồ sơ', async () => {
    const NO_JOB = 'Chức danh nghề nghiệp chưa có nhóm vị trí việc làm (Cấu hình báo cáo)';
    const NO_RANK = 'Chức danh nghề nghiệp chưa có hạng (hồ sơ nhân sự hoặc Cấu hình báo cáo)';
    const result = check({ blocking: [row({ reasons: [NO_JOB, NO_RANK] })], warnings: [], byReason: { [NO_JOB]: 1, [NO_RANK]: 1 } });
    setup({ 'GET /training-reports/check': jsonResponse(200, result) });
    const admin = open();
    const links = await screen.findAllByRole('link', { name: 'Mở Cấu hình (mở tab mới)' });
    expect(links[0]).toHaveAttribute('href', '/admin/training-report-config#chuc-danh');
    admin.unmount();

    setup({ 'GET /training-reports/check': jsonResponse(200, result), 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    open();
    await screen.findByText('Cần sửa trước khi xuất chính thức');
    // Nhóm "chưa có hạng" (đứng trước theo tên) đang bung: USER chỉ có "Mở hồ sơ", không có chữ báo quản trị viên.
    expect(screen.getByRole('link', { name: 'Mở hồ sơ NV004 trong tab mới' })).toBeInTheDocument();
    expect(screen.queryByText('Báo quản trị viên')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: new RegExp('Chức danh nghề nghiệp chưa có nhóm vị trí việc làm') }));
    expect(screen.getAllByText('Báo quản trị viên')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: /Mở Cấu hình/ })).not.toBeInTheDocument();
  });

  it('lý do lạ: hiện cả "Mở lớp" và "Mở hồ sơ"; xem thêm 20 dòng', async () => {
    const many = Array.from({ length: 45 }, (_, i) => row({ courseId: 100 + i, staffCode: `NV${String(100 + i)}`, reasons: ['Lý do mới'] }));
    setup({ 'GET /training-reports/check': jsonResponse(200, check({ blocking: many, warnings: [], byReason: { 'Lý do mới': 45 } })) });
    const user = userEvent.setup();
    open();
    expect(await screen.findByText('Hiện 20/45 lượt')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Mở lớp/ })).toHaveLength(20);
    expect(screen.getAllByRole('link', { name: /Mở hồ sơ/ })).toHaveLength(20);
    await user.click(screen.getByRole('button', { name: 'Xem thêm dòng của nhóm Lý do mới' }));
    expect(screen.getByText('Hiện 40/45 lượt')).toBeInTheDocument();
  });

  it('đủ dữ liệu: EmptyState "Không có lượt nào thiếu thông tin" + Về tab Biểu BNV; chỉ có cảnh báo: dòng "Không có lượt nào chặn xuất chính thức."', async () => {
    setup();
    const clean = open();
    expect(await screen.findByText('Không có lượt nào thiếu thông tin')).toBeInTheDocument();
    expect(screen.getByText('Biểu BNV năm 2026 có thể xuất chính thức.')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Về tab Biểu BNV' }));
    expect(await screen.findByRole('region', { name: 'Biểu 0208b' })).toBeInTheDocument();
    clean.unmount();

    setup({ 'GET /training-reports/check': jsonResponse(200, check({ blocking: [], byReason: { [NO_COST]: 1 } })) });
    open();
    expect(await screen.findByText('Không có lượt nào chặn xuất chính thức.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: new RegExp('Chưa nhập kinh phí') })).toBeInTheDocument();
  });

  it('thiếu cấu hình: Callout liệt kê lý do kèm liên kết cấu hình', async () => {
    setup({ 'GET /training-reports/check': jsonResponse(200, check({ blocking: [], warnings: [], byReason: {}, configIncomplete: true, configReasons: ['Chưa cấu hình dân tộc đa số'] })) });
    open();
    expect(await screen.findByText('Chưa cấu hình dân tộc đa số')).toBeInTheDocument();
    expect(screen.getByText('Không có lượt thiếu, nhưng cấu hình báo cáo chưa đủ.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Cấu hình báo cáo đào tạo (mở tab mới)' })).toBeInTheDocument();
  });

  it('Kiểm tra lại gọi lại API; xuất Excel; lỗi tải có Thử lại', async () => {
    const { calls: all } = setup({ 'GET /training-reports/check/export': xlsx('kiem-tra-du-lieu-dao-tao-2026.xlsx') });
    const user = userEvent.setup();
    open();
    await screen.findByText('Không có lượt nào thiếu thông tin');
    const before = calls(all, '/training-reports/check').length;
    await user.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
    await waitFor(() => expect(calls(all, '/training-reports/check').length).toBeGreaterThan(before));
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    expect(await screen.findByText('Đã tải tệp kiem-tra-du-lieu-dao-tao-2026.xlsx')).toBeInTheDocument();
  });

  it('lỗi tải: "Không tải được kết quả kiểm tra."', async () => {
    setup({ 'GET /training-reports/check': errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') });
    open();
    expect(await screen.findByText('Không tải được kết quả kiểm tra.')).toBeInTheDocument();
  });

  it('axe: có nhóm lỗi và rỗng', async () => {
    setup({ 'GET /training-reports/check': jsonResponse(200, check()) });
    const full = open();
    await screen.findByText('Cần sửa trước khi xuất chính thức');
    expect(await axe(full.container, axeOptions)).toHaveNoViolations();
    full.unmount();
    setup();
    const empty = open();
    await screen.findByText('Không có lượt nào thiếu thông tin');
    expect(await axe(empty.container, axeOptions)).toHaveNoViolations();
  });
});
