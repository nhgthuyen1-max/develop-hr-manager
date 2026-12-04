import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem } from '../../api/library';
import { adminUser, errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { stubUpload } from '../../test/fakeUpload';
import { layoutHandlers } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const file = (id: number, name: string, extra: Partial<LibraryItem> = {}): LibraryItem => ({
  id, name, originalName: name, displayName: null, mime: 'application/pdf', size: 1_258_291, version: 1, createdAt: '2026-12-04T03:00:00.000Z', ...extra,
});
const page = (data: LibraryItem[], total = data.length) => jsonResponse(200, { data, total, page: 1, pageSize: 50 });
const conflictPending = errorResponse(409, 'CONFLICT', 'Chưa chuyển đổi');

const setup = (extra: Handlers = {}, user: { role: 'ADMIN' | 'USER' } = adminUser) =>
  mockApi({
    ...layoutHandlers(),
    'GET /auth/me': jsonResponse(200, { user }),
    'GET /planning/work-history/pending': conflictPending,
    'GET /library': page([file(1, 'QD-123-quy-hoach.pdf'), file(2, 'moi.docx', { originalName: 'scan0012.docx', displayName: 'moi.docx', mime: 'application/msword', size: 80 * 1024 })]),
    ...extra,
  });

const pdf = (name = 'qd.pdf') => new File(['%PDF-1.4'], name, { type: 'application/pdf' });

describe('trang Thư viện tệp', () => {
  it('liệt kê tệp: tên, tên gốc khi có tên hiển thị, loại, kích thước, ngày tải lên (giờ VN)', async () => {
    setup();
    renderApp('/library');
    const table = await screen.findByRole('table', { name: 'Danh sách tệp thư viện' });
    const row = (await within(table).findByText('QD-123-quy-hoach.pdf')).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('PDF');
    expect(row).toHaveTextContent('1,2 MB');
    expect(row).toHaveTextContent('04/12/2026');
    expect(within(table).getByText('Tên gốc: scan0012.docx')).toBeInTheDocument();
  });

  it('tìm kiếm: debounce, đẩy ?q= lên URL, về trang 1; đọc q từ URL; rỗng khi tìm có "Xóa tìm kiếm"', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /library': (call) => (call.query.q === 'khong-co' ? page([]) : page([file(1, 'a.pdf')])) });
    const { router } = renderApp('/library?page=2');
    await screen.findByText('a.pdf');
    await user.type(screen.getByRole('textbox', { name: 'Tìm theo tên tệp' }), 'khong-co');
    await waitFor(() => expect(router.state.location.search).toBe('?q=khong-co'));
    expect(await screen.findByText('Không tìm thấy tệp phù hợp')).toBeInTheDocument();
    expect(calls.at(-1)?.query).toMatchObject({ q: 'khong-co', page: '1', pageSize: '50' });
    await user.click(screen.getByRole('button', { name: 'Xóa tìm kiếm' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(await screen.findByText('a.pdf')).toBeInTheDocument();
  });

  it('thư viện rỗng chưa tìm: hướng dẫn tải tệp đầu tiên; lỗi tải có Thử lại', async () => {
    let fail = true;
    setup({ 'GET /library': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') : page([])) });
    renderApp('/library');
    const retry = await screen.findByRole('button', { name: 'Thử lại' });
    fail = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByText('Thư viện chưa có tệp nào')).toBeInTheDocument();
    expect(screen.getByText('Tải lên tệp đầu tiên, ví dụ quyết định quy hoạch.')).toBeInTheDocument();
  });

  it('tải lên hợp lệ: 201 → toast "Đã thêm vào thư viện" và tô sáng dòng mới', async () => {
    const user = userEvent.setup();
    let list = [file(1, 'cu.pdf')];
    setup({ 'GET /library': () => page(list) });
    const sent = stubUpload((f) => {
      list = [file(9, f.name), ...list];
      return { status: 201, body: { id: 9, duplicate: false } };
    });
    renderApp('/library');
    await screen.findByText('cu.pdf');
    await user.upload(screen.getByLabelText('Chọn tệp để tải lên'), pdf('qd-moi.pdf'));
    expect(await screen.findByText('Đã thêm vào thư viện: qd-moi.pdf')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('/api/library');
    const row = (await screen.findByText('qd-moi.pdf', { selector: 'td span span, td span' })).closest('tr') as HTMLElement;
    expect(row).toHaveClass('bg-success-50');
  });

  it('kiểm tra phía client không gọi API: sai đuôi, > 10 MB, rỗng', async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup();
    const sent = stubUpload(() => ({ status: 201, body: { id: 1, duplicate: false } }));
    renderApp('/library');
    await screen.findByText('QD-123-quy-hoach.pdf');
    const input = screen.getByLabelText('Chọn tệp để tải lên');
    await user.upload(input, new File(['x'], 'virus.exe'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG');
    const big = new File(['x'], 'lon.pdf');
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    await user.upload(input, big);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Tệp vượt quá 10 MB'));
    await user.upload(input, new File([], 'rong.pdf'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Tệp rỗng'));
    expect(sent).toHaveLength(0);
  });

  it('trùng nội dung (200 duplicate): toast thông tin + "Xem tệp có sẵn" tô sáng dòng đang có', async () => {
    const user = userEvent.setup();
    setup();
    stubUpload(() => ({ status: 200, body: { id: 2, duplicate: true } }));
    renderApp('/library');
    await screen.findByText('QD-123-quy-hoach.pdf');
    await user.upload(screen.getByLabelText('Chọn tệp để tải lên'), pdf());
    expect(await screen.findByText('Tệp này đã có trong thư viện, không tải thêm bản sao.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xem tệp có sẵn' }));
    const row = (await screen.findByText('Tên gốc: scan0012.docx')).closest('tr') as HTMLElement;
    expect(row).toHaveClass('bg-success-50');
  });

  it('lỗi 400 từ backend hiện dưới nút tải lên', async () => {
    const user = userEvent.setup();
    setup();
    stubUpload(() => ({ status: 400, body: { error: { code: 'VALIDATION_ERROR', message: 'Nội dung tệp không khớp đuôi .pdf' } } }));
    renderApp('/library');
    await screen.findByText('QD-123-quy-hoach.pdf');
    await user.upload(screen.getByLabelText('Chọn tệp để tải lên'), pdf());
    expect(await screen.findByRole('alert')).toHaveTextContent('Nội dung tệp không khớp đuôi .pdf');
  });

  it('tải xuống: gọi /library/:id/download; 404 → toast "Không tìm thấy tệp" và làm mới danh sách', async () => {
    const user = userEvent.setup();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    let missing = false;
    const { calls } = setup({
      'GET /library/1/download': () =>
        missing ? errorResponse(404, 'NOT_FOUND', 'Không tìm thấy') : new Response('%PDF', { status: 200, headers: { 'Content-Disposition': "attachment; filename*=UTF-8''QD%20123.pdf" } }),
    });
    renderApp('/library');
    await screen.findByText('QD-123-quy-hoach.pdf');
    await user.click(screen.getByRole('button', { name: 'Tải xuống QD-123-quy-hoach.pdf' }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    missing = true;
    const before = calls.filter((c) => c.path === '/library').length;
    await user.click(screen.getByRole('button', { name: 'Tải xuống QD-123-quy-hoach.pdf' }));
    expect(await screen.findByText('Không tìm thấy tệp (có thể đã bị xóa)')).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.path === '/library').length).toBeGreaterThan(before));
  });

  it('USER không thấy Đổi tên / Xóa; vẫn có Tải xuống và Tải tệp lên', async () => {
    setup({}, normalUser);
    renderApp('/library');
    await screen.findByText('QD-123-quy-hoach.pdf');
    expect(screen.queryByRole('button', { name: /^Đổi tên/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Xóa/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Tải xuống/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Tải tệp lên' }).length).toBeGreaterThan(0);
  });

  it('ADMIN đổi tên: PATCH {displayName, version}; để trống gửi null; 409 → hộp xung đột', async () => {
    const user = userEvent.setup();
    let conflict = true;
    const { calls } = setup({
      'PATCH /library/1': () => (conflict ? errorResponse(409, 'VERSION_CONFLICT', 'Đã đổi') : jsonResponse(200, file(1, 'Quyết định 123.pdf', { originalName: 'QD-123-quy-hoach.pdf', version: 3 }))),
    });
    renderApp('/library');
    await screen.findByText('QD-123-quy-hoach.pdf');
    await user.click(screen.getByRole('button', { name: 'Đổi tên QD-123-quy-hoach.pdf' }));
    const dialog = await screen.findByRole('dialog', { name: 'Đổi tên hiển thị' });
    expect(within(dialog).getByText('Để trống để dùng lại tên gốc: QD-123-quy-hoach.pdf')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Tên hiển thị'), 'Quyết định 123.pdf');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByRole('alertdialog', { name: 'Tệp đã được người khác cập nhật' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ displayName: 'Quyết định 123.pdf', version: 1 });
    conflict = false;
    await user.click(screen.getByRole('button', { name: 'Giữ nội dung đang nhập' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã đổi tên tệp')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Đổi tên hiển thị' })).not.toBeInTheDocument());
  });

  it('ADMIN xóa 2 bước: tệp đang dùng → 409 hiện ở hộp 1 và ẩn "Tiếp tục"', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /delete-requests': errorResponse(409, 'CONFLICT', 'Tệp đang được 2 mục quy hoạch sử dụng, không thể xóa') });
    renderApp('/library');
    await screen.findByText('QD-123-quy-hoach.pdf');
    await user.click(screen.getByRole('button', { name: 'Xóa QD-123-quy-hoach.pdf' }));
    expect(await screen.findByText('Tệp đang được 2 mục quy hoạch sử dụng, không thể xóa')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'libraryFile', id: 1 });
  });
});
