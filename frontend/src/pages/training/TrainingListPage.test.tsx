import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, referenceHandlers } from '../../test/fixtures';
import { course, coursePage, courseRow, linkConfig, targetFunctions, typeLookup } from '../../test/trainingFixtures';
import { errorResponse, jsonResponse, mockApi, normalUser, type MockCall } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const LIST = 'GET /training-courses';
const listCalls = (calls: MockCall[]) => calls.filter((c) => c.method === 'GET' && c.path === '/training-courses');
const lastList = (calls: MockCall[]) => listCalls(calls).at(-1)?.query ?? {};

const rows = [
  courseRow(),
  courseRow({
    id: 6, employeeId: 8, staffCode: 'NV002', fullName: 'Trần Văn B', status: 'LEFT', className: 'Bồi dưỡng QLNN chuyên viên', schoolName: null,
    startDate: null, endDate: '2024-01-31', cost: null, completed: false, linkStatus: 'NOT_COMPLETED', levelName: null,
    type: { id: 103, code: 'CHUNG_CHI_QUAN_LY', name: 'Chứng chỉ quản lý' },
  }),
];

function setup(extra: Record<string, Parameters<typeof mockApi>[0][string]> = {}) {
  return mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
    'GET /training/link-config': jsonResponse(200, { data: linkConfig() }),
    [LIST]: jsonResponse(200, coursePage(rows, { total: 1250, totalCost: 12345000000 })),
    ...extra,
  });
}

describe('trang Thông tin đào tạo, bồi dưỡng', () => {
  it('hiện bảng đủ cột, dòng tóm tắt có tổng kinh phí toàn bộ, nhãn có chữ', async () => {
    const { calls } = setup();
    renderApp('/training');

    const table = await screen.findByRole('table', { name: 'Danh sách lớp đào tạo, bồi dưỡng' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Nhân sự', 'Tên lớp / Trường', 'Loại hình', 'Thời gian', 'Mức', 'Kinh phí (VND)', 'Hoàn thành', 'Liên kết hồ sơ', 'Thao tác',
    ]);
    expect(await within(table).findByText('Cao học Quản lý bệnh viện')).toBeInTheDocument();
    expect(within(table).getByText('ĐH Y tế công cộng')).toBeInTheDocument();
    expect(within(table).getByText('01/09/2022 – 30/06/2024')).toBeInTheDocument();
    expect(within(table).getByText('… – 31/01/2024')).toBeInTheDocument();
    expect(within(table).getByText('45.000.000')).toBeInTheDocument();
    expect(within(table).getByText('Thạc sĩ')).toBeInTheDocument();
    expect(within(table).getByText('Đã hoàn thành')).toBeInTheDocument();
    expect(within(table).getByText('Chưa hoàn thành')).toBeInTheDocument();
    // Có 2 nhãn (cột riêng ≥ 1280 và bản xếp dưới "Hoàn thành" ở 1024–1279; CSS ẩn một trong hai).
    for (const badge of within(table).getAllByText('Đã liên kết')) expect(badge).toHaveAttribute('title', 'Đã ghi vào Trình độ chuyên môn của hồ sơ');
    expect(within(table).getAllByText('Chờ hoàn thành').length).toBeGreaterThan(0);
    expect(within(table).getByText('Đã nghỉ việc')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Mở hồ sơ NV001' })).toHaveAttribute('href', '/employees/7');
    expect(screen.getByText('1.250', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('12.345.000.000 VND')).toBeInTheDocument();
    expect(screen.getByText('Lớp chưa có ngày bắt đầu nằm cuối.')).toBeInTheDocument();
    expect(lastList(calls)).toMatchObject({ sort: '-startDate' });
    expect(lastList(calls).includeLeft).toBeUndefined();
  });

  it('1 lớp, chưa lớp nào có kinh phí → "Tổng kinh phí 0 VND"', async () => {
    setup({ [LIST]: jsonResponse(200, coursePage([rows[1]], { totalCost: 0 })) });
    renderApp('/training');
    await screen.findByText('Bồi dưỡng QLNN chuyên viên');
    expect(screen.getByText('1', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('0 VND')).toBeInTheDocument();
  });

  it('bộ lọc đọc từ URL, đổi bộ lọc gửi tham số và về trang 1; sắp xếp giữ trang', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    const { router } = renderApp('/training?typeItemId=101&completed=false&linkStatus=NOT_COMPLETED&page=3&includeLeft=true&startFrom=2022-01-01');
    await waitFor(() => expect(lastList(calls)).toMatchObject({ typeItemId: '101', completed: 'false', linkStatus: 'NOT_COMPLETED', page: '3', includeLeft: 'true', startFrom: '2022-01-01' }));
    expect(await screen.findByLabelText('Loại hình')).toHaveValue('101');
    // Panel nâng cao tự mở vì URL có điều kiện trong panel.
    expect(screen.getByRole('button', { name: /Bộ lọc nâng cao \(4\)/ })).toHaveAttribute('aria-expanded', 'true');
    // < 640px: khối gập "Bộ lọc (n)" (n = số điều kiện, không tính ô tìm), mặc định gập.
    const mobileToggle = screen.getByRole('button', { name: /^Bộ lọc \(\d+\)$/ });
    expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('training-filter-block')).toHaveClass('hidden');
    await user.click(mobileToggle);
    expect(mobileToggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('training-filter-block')).not.toHaveClass('hidden');
    expect(screen.getByLabelText('Hoàn thành')).toHaveValue('false');

    await user.selectOptions(screen.getByLabelText('Sắp xếp'), 'className');
    await waitFor(() => expect(lastList(calls)).toMatchObject({ sort: 'className', page: '3' }));
    expect(router.state.location.search).toContain('sort=className');

    await user.selectOptions(screen.getByLabelText('Loại hình'), '102');
    await waitFor(() => expect(lastList(calls)).toMatchObject({ typeItemId: '102' }));
    expect(lastList(calls).page).toBe('1');
    expect(router.state.location.search).not.toContain('page=');
  });

  it('chip điều kiện: bỏ từng điều kiện và "Xóa bộ lọc"', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    const { router } = renderApp('/training?typeItemId=101&q=cao');
    const chips = await screen.findByRole('list', { name: 'Điều kiện lọc đang bật' });
    await waitFor(() => expect(within(chips).getByText('Loại hình: Đào tạo chuyên môn')).toBeInTheDocument());
    expect(within(chips).getByText('Tìm: cao')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bỏ điều kiện Loại hình: Đào tạo chuyên môn' }));
    await waitFor(() => expect(lastList(calls).typeItemId).toBeUndefined());
    await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.getByLabelText('Tìm kiếm')).toHaveValue('');
  });

  it('ô tìm có debounce 300 ms rồi gửi q', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/training');
    await screen.findByText('Cao học Quản lý bệnh viện');
    const before = listCalls(calls).length;
    await user.type(screen.getByLabelText('Tìm kiếm'), 'cao hoc');
    expect(listCalls(calls)).toHaveLength(before);
    await waitFor(() => expect(lastList(calls).q).toBe('cao hoc'));
  });

  it('ngày bắt đầu từ > đến: báo lỗi nội tuyến và không gọi API danh sách', async () => {
    const { calls } = setup();
    renderApp('/training?startFrom=2024-05-01&startTo=2024-01-01');
    expect(await screen.findByText('Ngày bắt đầu từ không được sau ngày đến')).toBeInTheDocument();
    await screen.findByRole('heading', { level: 1, name: 'Thông tin đào tạo, bồi dưỡng' });
    expect(listCalls(calls)).toHaveLength(0);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('giá trị lạ trên URL bị bỏ qua (sort/linkStatus/completed/pageSize)', async () => {
    const { calls } = setup();
    renderApp('/training?sort=zzz&linkStatus=X&completed=maybe&pageSize=7&typeItemId=abc');
    await screen.findByText('Cao học Quản lý bệnh viện');
    expect(lastList(calls)).toMatchObject({ sort: '-startDate', pageSize: '50' });
    expect(lastList(calls).linkStatus).toBeUndefined();
    expect(lastList(calls).completed).toBeUndefined();
    expect(lastList(calls).typeItemId).toBeUndefined();
  });

  it('chip Nhân sự (liên kết sâu employeeId) hiện "Mã — Họ tên" từ dòng kết quả', async () => {
    setup();
    renderApp('/training?employeeId=7');
    expect(await screen.findByText('Nhân sự: NV001 — Lê Thị C')).toBeInTheDocument();
  });

  it('chip Nhân sự tra GET /employees/:id khi kết quả không có dòng của người đó', async () => {
    setup({
      [LIST]: jsonResponse(200, coursePage([])),
      'GET /employees/9': jsonResponse(200, { id: 9, staffCode: 'NV009', fullName: 'Phạm Thị D' }),
    });
    renderApp('/training?employeeId=9');
    expect(await screen.findByText('Nhân sự: NV009 — Phạm Thị D')).toBeInTheDocument();
  });

  it('rỗng không lọc: lời mời thêm lớp + nhập Excel; Xuất Excel tắt', async () => {
    setup({ [LIST]: jsonResponse(200, coursePage([])) });
    renderApp('/training');
    expect(await screen.findByText('Chưa có lớp đào tạo, bồi dưỡng nào')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Nhập từ Excel' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByRole('button', { name: 'Thêm lớp' }).length).toBeGreaterThan(0);
  });

  it('rỗng có lọc: "Không tìm thấy lớp phù hợp" + Xóa bộ lọc', async () => {
    setup({ [LIST]: jsonResponse(200, coursePage([])) });
    renderApp('/training?q=zzz');
    expect(await screen.findByText('Không tìm thấy lớp phù hợp')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Xóa bộ lọc' }).length).toBeGreaterThan(0);
  });

  it('lỗi 500: ErrorState có Thử lại', async () => {
    let fail = true;
    const { calls } = setup({ [LIST]: () => (fail ? errorResponse(500, 'INTERNAL', 'Máy chủ lỗi') : jsonResponse(200, coursePage(rows))) });
    const user = userEvent.setup();
    renderApp('/training');
    expect(await screen.findByText('Không tải được danh sách lớp.')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Cao học Quản lý bệnh viện')).toBeInTheDocument();
    expect(listCalls(calls).length).toBeGreaterThan(1);
  });

  it('400 của máy chủ hiện nội tuyến, không phải ErrorState', async () => {
    setup({ [LIST]: errorResponse(400, 'VALIDATION', 'Ngày bắt đầu từ không được sau ngày đến') });
    renderApp('/training');
    expect(await screen.findByText('Ngày bắt đầu từ không được sau ngày đến')).toBeInTheDocument();
    expect(screen.queryByText('Không tải được danh sách lớp.')).not.toBeInTheDocument();
  });

  it('phân trang: đổi trang ghi page lên URL', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    const { router } = renderApp('/training');
    await screen.findByText('Cao học Quản lý bệnh viện');
    await user.click(screen.getByRole('button', { name: /Sau/ }));
    await waitFor(() => expect(lastList(calls).page).toBe('2'));
    expect(router.state.location.search).toContain('page=2');
  });

  it('Thêm lớp, bấm hàng và nút Sửa mở Drawer qua tham số course (không đổi bộ lọc); đóng Drawer xóa course', async () => {
    setup({
      'GET /functions': jsonResponse(200, { data: targetFunctions() }),
      'GET /training-courses/5': jsonResponse(200, course()),
      'GET /training-courses/6': jsonResponse(200, course({ id: 6, className: 'Bồi dưỡng QLNN chuyên viên', completed: false })),
    });
    const user = userEvent.setup();
    const { router } = renderApp('/training?typeItemId=101&page=2');
    await screen.findByText('Cao học Quản lý bệnh viện');

    await user.click(screen.getAllByRole('button', { name: 'Thêm lớp' })[0]);
    expect(router.state.location.search).toBe('?typeItemId=101&page=2&course=new');
    expect(await screen.findByRole('dialog', { name: 'Thêm lớp đào tạo, bồi dưỡng' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('?typeItemId=101&page=2');

    await user.click(screen.getByRole('button', { name: 'Sửa lớp Cao học Quản lý bệnh viện' }));
    expect(new URLSearchParams(router.state.location.search).get('course')).toBe('5');
    expect(await screen.findByRole('dialog', { name: 'Sửa lớp đào tạo, bồi dưỡng' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hủy' }));

    await user.click(screen.getByText('Bồi dưỡng QLNN chuyên viên'));
    expect(new URLSearchParams(router.state.location.search).get('course')).toBe('6');
    expect(await screen.findByRole('dialog', { name: 'Sửa lớp đào tạo, bồi dưỡng' })).toBeInTheDocument();
    expect(router.state.location.search).toContain('page=2');
  });

  it('Xuất Excel dùng điều kiện đang áp dụng (không page) và tải tệp', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const user = userEvent.setup();
    const { calls } = setup({
      'GET /training-courses/export': new Response('xlsx', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="dao-tao-boi-duong-20261209.xlsx"' } }),
    });
    renderApp('/training?typeItemId=101&q=cao&page=2');
    await screen.findByText('Cao học Quản lý bệnh viện');
    const button = screen.getByRole('button', { name: 'Xuất Excel' });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    await user.click(button);
    expect(await screen.findByText('Đã tải tệp dao-tao-boi-duong-20261209.xlsx')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/training-courses/export')?.query).toEqual({ typeItemId: '101', q: 'cao', sort: '-startDate' });
  });

  it('xuất lỗi: toast "Không xuất được tệp. Hãy thử lại."', async () => {
    const user = userEvent.setup();
    setup({ 'GET /training-courses/export': errorResponse(500, 'INTERNAL', 'x') });
    renderApp('/training');
    await screen.findByText('Cao học Quản lý bệnh viện');
    const button = screen.getByRole('button', { name: 'Xuất Excel' });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    await user.click(button);
    expect(await screen.findByText('Không xuất được tệp. Hãy thử lại.')).toBeInTheDocument();
  });

  it('hơn 20.000 lớp: tắt Xuất Excel kèm giải thích', async () => {
    setup({ [LIST]: jsonResponse(200, coursePage(rows, { total: 20001 })) });
    renderApp('/training');
    expect(await screen.findByText('Có hơn 20.000 lớp — hãy thu hẹp bộ lọc để xuất Excel.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('ADMIN xóa 2 bước: dòng "bản ghi cũng bị xóa" + tác động của máy chủ, rồi tải lại danh sách', async () => {
    const user = userEvent.setup();
    let deleted = false;
    const { calls } = setup({
      [LIST]: () => jsonResponse(200, coursePage(deleted ? [rows[1]] : rows)),
      'POST /delete-requests': jsonResponse(200, { token: 't1', confirmText: 'XOA', impact: 'Lớp "Cao học" sẽ bị ẩn khỏi danh sách' }),
      'DELETE /training-courses/5': () => {
        deleted = true;
        return jsonResponse(200, { id: 5, deleted: true });
      },
    });
    renderApp('/training');
    await screen.findByText('Cao học Quản lý bệnh viện');
    await user.click(screen.getByRole('button', { name: 'Xóa lớp Cao học Quản lý bệnh viện' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(await within(dialog).findByText('Bản ghi "Trình độ chuyên môn" của người này (lấy từ lớp) cũng bị xóa.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Lớp "Cao học" sẽ bị ẩn khỏi danh sách/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'trainingCourse', id: 5 });
    await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
    await user.type(screen.getByLabelText('Nhập lại để xác nhận'), 'XOA');
    await user.click(screen.getByRole('button', { name: 'Xóa khỏi danh sách' }));
    await waitFor(() => expect(screen.queryByText('Cao học Quản lý bệnh viện')).not.toBeInTheDocument());
    expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ confirmToken: 't1', confirmText: 'XOA' });
  });

  it('lớp không liên kết: hộp xóa ghi "không có bản ghi liên kết"', async () => {
    const user = userEvent.setup();
    setup({ 'POST /delete-requests': jsonResponse(200, { token: 't1', confirmText: 'XOA', impact: 'x' }) });
    renderApp('/training');
    await screen.findByText('Bồi dưỡng QLNN chuyên viên');
    await user.click(screen.getByRole('button', { name: 'Xóa lớp Bồi dưỡng QLNN chuyên viên' }));
    expect(await screen.findByText('Lớp này không có bản ghi liên kết trong hồ sơ.')).toBeInTheDocument();
  });

  it('USER thêm/sửa được nhưng không có nút xóa', async () => {
    setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/training');
    await screen.findByText('Cao học Quản lý bệnh viện');
    expect(screen.getByRole('button', { name: 'Sửa lớp Cao học Quản lý bệnh viện' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Thêm lớp' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Xóa lớp/ })).not.toBeInTheDocument();
  });

  it('axe: có dữ liệu và rỗng', async () => {
    const options = { rules: { 'color-contrast': { enabled: false } } };
    setup();
    const full = renderApp('/training');
    await screen.findByText('Cao học Quản lý bệnh viện');
    expect(await axe(full.container, options)).toHaveNoViolations();
    full.unmount();

    setup({ [LIST]: jsonResponse(200, coursePage([])) });
    const empty = renderApp('/training');
    await screen.findByText('Chưa có lớp đào tạo, bồi dưỡng nào');
    expect(await axe(empty.container, options)).toHaveNoViolations();
  });
});
