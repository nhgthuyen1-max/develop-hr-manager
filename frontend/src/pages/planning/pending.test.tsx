import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PendingGroup, PendingRow } from '../../api/planning';
import { layoutHandlers, referenceHandlers } from '../../test/fixtures';
import { adminUser, errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const lookup = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, sortOrder: id, isActive: true, deleted: false, rankLevel: null, isSystem: false, ...extra,
});
const positions = [lookup(1, 'KHONG', 'Không', { isSystem: true }), lookup(2, 'TRUONGKHOA', 'Trưởng khoa', { rankLevel: 3 })];

const group = (text: string, rowCount: number, employeeCount: number, sample: string[] = [text]): PendingGroup => ({ text, rowCount, employeeCount, sample });
const groups = [group('Trưởng khoa Nội', 12, 9, ['Trưởng khoa Nội', 'trưởng  khoa nội']), group('', 3, 3, [''])];
const pageOf = <T,>(data: T[], total = data.length) => jsonResponse(200, { data, total, page: 1, pageSize: 50 });

const row = (recordId: number, extra: Partial<PendingRow> = {}): PendingRow => ({
  recordId, employeeId: 5, staffCode: 'CB005', fullName: 'Lê Văn B', departmentId: 1, legacyText: 'Trưởng khoa Nội', fromDate: '2010-01-05', toDate: null, ...extra,
});

const setup = (extra: Handlers = {}, user: { role: 'ADMIN' | 'USER' } = adminUser) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /auth/me': jsonResponse(200, { user }),
    'GET /lookups/POSITION': jsonResponse(200, { data: positions, total: 2 }),
    'GET /planning/work-history/pending': (call) => (call.query.view === 'row' ? pageOf([row(1), row(2, { toDate: '2012-02-03' })]) : pageOf(groups)),
    ...extra,
  });

describe('chế độ Theo ghi cũ', () => {
  it('hiện nhóm, biến thể, số dòng/người; nhóm rỗng ghi "(không có ghi cũ)"', async () => {
    setup();
    renderApp('/planning/pending');
    await screen.findByText('Biến thể: Trưởng khoa Nội · trưởng khoa nội');
    const table = screen.getByRole('table', { name: 'Ghi cũ chờ chuẩn hóa' });
    expect(within(table).getByText('Trưởng khoa Nội')).toBeInTheDocument();
    expect(within(table).getByText('Biến thể: Trưởng khoa Nội · trưởng khoa nội')).toBeInTheDocument();
    expect(within(table).getByText('(không có ghi cũ)')).toBeInTheDocument();
    expect(within(table).getByText('12')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Theo ghi cũ' })).toBeChecked();
  });

  it('USER: không có nút Gán chức vụ, có chú thích chỉ quản trị viên', async () => {
    setup({}, normalUser);
    renderApp('/planning/pending');
    await screen.findByRole('button', { name: /Xem dòng của Trưởng khoa Nội/ });
    expect(screen.queryByRole('button', { name: /Gán chức vụ/ })).not.toBeInTheDocument();
    expect(screen.getByText('Chỉ quản trị viên được gán hàng loạt. Bạn có thể mở từng dòng để sửa.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Xem dòng của/ }).length).toBe(2);
  });

  it('ADMIN gán hàng loạt: modal nêu số dòng, gửi text + expectedCount, toast và tải lại', async () => {
    const { calls } = setup({ 'POST /planning/work-history/bulk-assign': jsonResponse(200, { updated: 12 }) });
    const user = userEvent.setup();
    renderApp('/planning/pending');
    await user.click(await screen.findByRole('button', { name: 'Gán chức vụ cho Trưởng khoa Nội' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gán chức vụ cho «Trưởng khoa Nội»' });
    expect(within(dialog).getByText('Sẽ gán cho 12 dòng của 9 người.')).toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: 'Gán cho 12 dòng' });
    expect(confirm).toBeDisabled();
    await user.click(within(dialog).getByRole('combobox', { name: /Chức vụ/ }));
    await user.click(await screen.findByRole('option', { name: /Trưởng khoa/ }));
    await user.click(confirm);
    expect(await screen.findByText('Đã gán «Trưởng khoa» cho 12 dòng.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ text: 'Trưởng khoa Nội', positionId: 2, expectedCount: 12 });
    await waitFor(() => expect(calls.filter((c) => c.path === '/planning/work-history/pending').length).toBeGreaterThan(1));
  });

  it('chọn "Không": vẫn cho gán và hiện giải thích', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/planning/pending');
    await user.click(await screen.findByRole('button', { name: 'Gán chức vụ cho Trưởng khoa Nội' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /Chức vụ/ }));
    await user.click(await screen.findByRole('option', { name: /Không/ }));
    expect(within(dialog).getByText(/những dòng này không giữ chức vụ nào/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Gán cho 12 dòng' })).toBeEnabled();
  });

  it('409 PENDING_COUNT_MISMATCH: đóng modal, tải lại danh sách, toast nêu số dòng còn lại', async () => {
    const { calls } = setup({ 'POST /planning/work-history/bulk-assign': errorResponse(409, 'PENDING_COUNT_MISMATCH', 'Dữ liệu đã thay đổi', { expectedCount: '12', actualCount: '10' }) });
    const user = userEvent.setup();
    renderApp('/planning/pending');
    await user.click(await screen.findByRole('button', { name: 'Gán chức vụ cho Trưởng khoa Nội' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /Chức vụ/ }));
    await user.click(await screen.findByRole('option', { name: /Trưởng khoa/ }));
    const before = calls.filter((c) => c.path === '/planning/work-history/pending').length;
    await user.click(within(dialog).getByRole('button', { name: 'Gán cho 12 dòng' }));
    expect(await screen.findByText('Dữ liệu vừa thay đổi (còn lại 10 dòng). Danh sách đã được tải lại — hãy kiểm tra rồi gán lại.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.path === '/planning/work-history/pending').length).toBeGreaterThan(before));
  });

  it('400 positionId hiện dưới ô, modal vẫn mở', async () => {
    setup({ 'POST /planning/work-history/bulk-assign': errorResponse(400, 'VALIDATION_ERROR', 'x', { positionId: 'Chọn một chức vụ đang hoạt động' }) });
    const user = userEvent.setup();
    renderApp('/planning/pending');
    await user.click(await screen.findByRole('button', { name: 'Gán chức vụ cho Trưởng khoa Nội' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /Chức vụ/ }));
    await user.click(await screen.findByRole('option', { name: /Trưởng khoa/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Gán cho 12 dòng' }));
    expect(await within(dialog).findByText('Chọn một chức vụ đang hoạt động')).toBeInTheDocument();
  });

  it('tìm theo ghi cũ gửi q lên backend và đưa lên URL', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/planning/pending');
    await screen.findByRole('table', { name: 'Ghi cũ chờ chuẩn hóa' });
    await user.type(screen.getByRole('textbox', { name: 'Tìm ghi cũ' }), 'khoa');
    await waitFor(() => expect(calls.filter((c) => c.path === '/planning/work-history/pending').at(-1)?.query.q).toBe('khoa'));
  });

  it('0 nhóm, chưa tìm: "Đã chuẩn hóa xong"; ADMIN thấy gợi ý xóa trường ghi cũ, USER thì không', async () => {
    setup({ 'GET /planning/work-history/pending': pageOf([]) });
    const first = renderApp('/planning/pending');
    expect(await screen.findByText('Đã chuẩn hóa xong')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Chức năng' })).toHaveAttribute('href', '/admin/functions');
    first.unmount();
    setup({ 'GET /planning/work-history/pending': pageOf([]) }, normalUser);
    renderApp('/planning/pending');
    expect(await screen.findByText('Đã chuẩn hóa xong')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mở Chức năng' })).not.toBeInTheDocument();
  });

  it('0 kết quả khi đang tìm: "Không có ghi cũ phù hợp" + Xóa tìm kiếm', async () => {
    setup({ 'GET /planning/work-history/pending': pageOf([]) });
    renderApp('/planning/pending?q=zzz');
    expect(await screen.findByText('Không có ghi cũ phù hợp')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xóa tìm kiếm' })).toBeInTheDocument();
  });

  it('409 chưa chuyển đổi: "Chưa có dữ liệu cần chuẩn hóa" kèm liên kết trạng thái cho ADMIN', async () => {
    setup({ 'GET /planning/work-history/pending': errorResponse(409, 'CONFLICT', 'Chưa có trường "Chức vụ (ghi cũ)": dữ liệu Quá trình công tác chưa được chuyển đổi') });
    renderApp('/planning/pending');
    expect(await screen.findByText('Chưa có dữ liệu cần chuẩn hóa')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem trạng thái chuyển đổi' })).toHaveAttribute('href', '/admin/system');
  });

  it('lỗi 500: ErrorState có Thử lại', async () => {
    let fail = true;
    setup({ 'GET /planning/work-history/pending': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi') : pageOf(groups)) });
    const user = userEvent.setup();
    renderApp('/planning/pending');
    expect(await screen.findByText('Không tải được danh sách ghi cũ')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('table', { name: 'Ghi cũ chờ chuẩn hóa' })).toBeInTheDocument();
  });
});

describe('chế độ Theo dòng', () => {
  it('"Xem dòng" chuyển sang chế độ dòng với ghi cũ chọn sẵn; hiện ngày dd/MM/yyyy và liên kết mở hồ sơ ở thẻ mới', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/planning/pending');
    await user.click(await screen.findByRole('button', { name: 'Xem dòng của Trưởng khoa Nội' }));
    await screen.findAllByText('Lê Văn B');
    const table = screen.getByRole('table', { name: 'Các dòng chờ chuẩn hóa' });
    expect(screen.getByRole('radio', { name: 'Theo dòng' })).toBeChecked();
    const rowCall = calls.find((c) => c.query.view === 'row');
    expect(rowCall?.query).toMatchObject({ text: 'Trưởng khoa Nội' });
    expect(within(table).getAllByText('05/01/2010')[0]).toBeInTheDocument();
    expect(within(table).getByText('03/02/2012')).toBeInTheDocument();
    const links = within(table).getAllByRole('link', { name: /Mở hồ sơ CB005/ });
    expect(links[0]).toHaveAttribute('href', '/employees/5/edit?tab=qua_trinh_cong_tac&recordId=1');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAttribute('rel', 'noopener');
  });

  it('nhóm "(không có ghi cũ)" gửi text rỗng', async () => {
    const { calls } = setup();
    renderApp('/planning/pending?view=row&text=');
    await screen.findByRole('table', { name: 'Các dòng chờ chuẩn hóa' });
    const rowCall = calls.find((c) => c.query.view === 'row');
    expect(rowCall?.query.text).toBe('');
  });

  it('chưa chọn ghi cũ: EmptyState hướng dẫn, chưa gọi API dòng', async () => {
    const { calls } = setup();
    renderApp('/planning/pending?view=row');
    expect(await screen.findByText('Chọn một chuỗi ghi cũ để xem từng dòng')).toBeInTheDocument();
    expect(calls.some((c) => c.query.view === 'row')).toBe(false);
  });
});
