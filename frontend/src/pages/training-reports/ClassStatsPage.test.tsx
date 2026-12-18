import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClassRow, ClassesResult } from '../../api/trainingReports';
import { layoutHandlers } from '../../test/fixtures';
import { typeLookup } from '../../test/trainingFixtures';
import { errorResponse, jsonResponse, mockApi, type MockCall } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';
import { currentYearVN } from './reportCommon';

afterEach(() => vi.unstubAllGlobals());

const classRow = (over: Partial<ClassRow> = {}): ClassRow => ({
  className: 'Cao cấp LLCT', typeName: 'Lý luận chính trị', startDate: '2026-03-02', endDate: '2026-06-30', schoolName: 'Học viện CTQG',
  vcql: 3, vcqh: 1, vc: 5, nld: 0, total: 9, turns: 9, costVc: 45000000, ...over,
});
const result = (rows: ClassRow[], over: Partial<ClassesResult['totals']> = {}): ClassesResult => ({
  year: 2026, rows, totals: { vcql: 40, vcqh: 22, vc: 310, nld: 55, total: 427, turns: 412, costVc: 1245000000, ...over },
});

const STATS = 'GET /training-reports/classes';
const statCalls = (calls: MockCall[]) => calls.filter((c) => c.method === 'GET' && c.path === '/training-reports/classes');
const lastStat = (calls: MockCall[]) => statCalls(calls).at(-1)?.query ?? {};

function setup(extra: Record<string, Parameters<typeof mockApi>[0][string]> = {}) {
  return mockApi({
    ...layoutHandlers(),
    'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
    [STATS]: jsonResponse(200, result([classRow(), classRow({ className: 'Bồi dưỡng QLNN', typeName: 'Chứng chỉ quản lý', startDate: '2026-05-01', endDate: null, schoolName: null, vcql: 0, vcqh: 0, vc: 2, nld: 1, total: 3, turns: 2, costVc: 6000000 })])),
    ...extra,
  });
}

describe('trang Thống kê theo lớp', () => {
  it('hiện bảng đủ cột, dòng tổng của toàn bộ lớp (không theo trang), dòng tóm tắt và chú thích', async () => {
    const { calls } = setup();
    renderApp('/training/classes?year=2026');
    const table = await screen.findByRole('table', { name: 'Thống kê số lượt học theo lớp năm 2026' });
    expect(await within(table).findByText('Cao cấp LLCT')).toBeInTheDocument();
    expect(within(table).getByText('Học viện CTQG')).toBeInTheDocument();
    expect(within(table).getByText('02/03/2026 – 30/06/2026')).toBeInTheDocument();
    expect(within(table).getByText('01/05/2026 – …')).toBeInTheDocument();
    expect(within(table).getByText('45.000.000')).toBeInTheDocument();
    // Dòng tổng lấy từ `totals` (40/22/310/55/427/412) dù chỉ hiện 2 lớp.
    const footer = within(table).getAllByRole('row').at(-1) as HTMLElement;
    expect(within(footer).getByText('Tổng cộng (toàn bộ 2 lớp)')).toBeInTheDocument();
    for (const value of ['40', '22', '310', '55', '427', '412', '1.245.000.000']) expect(within(footer).getByText(value)).toBeInTheDocument();
    expect(screen.getByText(/Tổng kinh phí viên chức \(NSNN\)/)).toHaveTextContent('2 lớp · 412 lượt');
    expect(screen.getByText(/Tổng = VCQL \+ VCQH \+ VC \+ NLĐ/)).toBeInTheDocument();
    expect(screen.getByText(/Thông tin nhân sự lấy theo hồ sơ hiện tại/)).toBeInTheDocument();
    expect(lastStat(calls)).toEqual({ year: '2026' });
    expect(within(table).getByRole('link', { name: 'Xem người học của lớp Cao cấp LLCT' })).toHaveAttribute('href', '/training?q=Cao%20c%E1%BA%A5p%20LLCT&year=2026');
  });

  it('đổi năm và loại hình gửi lại tham số; tìm tên lớp có debounce; năm lên URL', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    const { router } = renderApp('/training/classes?year=2026');
    await screen.findByText('Cao cấp LLCT');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Năm báo cáo' }), '2025');
    await waitFor(() => expect(lastStat(calls)).toEqual({ year: '2025' }));
    expect(router.state.location.search).toBe('?year=2025');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Loại hình' }), '102');
    await waitFor(() => expect(lastStat(calls)).toEqual({ year: '2025', typeItemId: '102' }));
    const before = statCalls(calls).length;
    await user.type(screen.getByRole('searchbox', { name: 'Tên lớp' }), 'cao');
    expect(statCalls(calls)).toHaveLength(before);
    await waitFor(() => expect(lastStat(calls)).toEqual({ year: '2025', typeItemId: '102', q: 'cao' }));
  });

  it('sắp xếp ở client không đổi dòng tổng', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/training/classes?year=2026');
    await screen.findByText('Cao cấp LLCT');
    const names = () => within(screen.getByRole('table')).getAllByRole('rowheader').map((cell) => cell.textContent).filter((text) => !text?.startsWith('Tổng'));
    expect(names()[0]).toContain('Cao cấp LLCT');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sắp xếp' }), 'name');
    expect(names()[0]).toContain('Bồi dưỡng QLNN');
    expect(screen.getByText('Tổng cộng (toàn bộ 2 lớp)')).toBeInTheDocument();
  });

  it('xuất Excel dùng cùng bộ lọc và báo tên tệp', async () => {
    const { calls } = setup({ 'GET /training-reports/classes/export': new Response('x', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="thong-ke-theo-lop-2026.xlsx"' } }) });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const user = userEvent.setup();
    renderApp('/training/classes?year=2026&typeItemId=101&q=cao');
    await screen.findByText('Cao cấp LLCT');
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    expect(await screen.findByText('Đã tải tệp thong-ke-theo-lop-2026.xlsx')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/training-reports/classes/export')?.query).toEqual({ year: '2026', typeItemId: '101', q: 'cao' });
  });

  it('năm không có lớp: EmptyState có liên kết, nút xuất tắt', async () => {
    setup({ [STATS]: jsonResponse(200, result([], { vcql: 0, vcqh: 0, vc: 0, nld: 0, total: 0, turns: 0, costVc: 0 })) });
    renderApp('/training/classes?year=2026');
    expect(await screen.findByText('Năm 2026 chưa có lớp nào')).toBeInTheDocument();
    expect(screen.getByText('Lớp hiện ở đây khi có ngày bắt đầu trong năm.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Thêm lớp' })).toHaveAttribute('href', '/training?course=new');
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toBeDisabled();
  });

  it('có lọc mà rỗng: "Không tìm thấy lớp phù hợp" + Xóa bộ lọc', async () => {
    const { calls } = setup({ [STATS]: jsonResponse(200, result([], { total: 0, turns: 0 })) });
    const user = userEvent.setup();
    const { router } = renderApp('/training/classes?year=2026&q=zzz');
    expect(await screen.findByText('Không tìm thấy lớp phù hợp')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    await waitFor(() => expect(router.state.location.search).toBe('?year=2026'));
    expect(lastStat(calls).q).toBeUndefined();
  });

  it('lỗi tải: ErrorState có mã lỗi và Thử lại', async () => {
    setup({ [STATS]: errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') });
    renderApp('/training/classes?year=2026');
    expect(await screen.findByText('Không tải được thống kê theo lớp.')).toBeInTheDocument();
    expect(screen.getByText('Mã lỗi: INTERNAL')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('năm sai trên URL: dùng năm hiện tại và báo role=status', async () => {
    const { calls } = setup();
    renderApp('/training/classes?year=1800');
    const year = currentYearVN();
    expect(await screen.findByText(`Năm không hợp lệ, đã chuyển về năm ${year}.`)).toBeInTheDocument();
    await waitFor(() => expect(lastStat(calls)).toEqual({ year: String(year) }));
  });

  it('axe: có dữ liệu', async () => {
    setup();
    const view = renderApp('/training/classes?year=2026');
    await screen.findByText('Cao cấp LLCT');
    expect(await axe(view.container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
