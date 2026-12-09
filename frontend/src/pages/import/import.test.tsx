import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, createQueryClient } from '../../App';
import { FILE_TOO_LARGE_MESSAGE, XLSX_ONLY_MESSAGE } from './importErrors';
import { createTestRouter } from '../../router';
import { layoutHandlers, sampleFunctions } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';
import { linkConfig, typeLookup } from '../../test/trainingFixtures';
import { BACKUP_NOTICE, BACKUP_PHASE_S, progressLabel, rowsToWrite, setRecheckDelay } from './ImportResult';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  setRecheckDelay(5);
});
afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const fileFunction = {
  id: 3, code: 'tai_lieu', name: 'Tài liệu', description: null, sortOrder: 3, isActive: true, catalogs: [],
  fields: [{ id: 30, functionId: 3, key: 'tep', label: 'Tập tin', type: 'file', required: true, sortOrder: 1, filterable: false, showInList: true, options: {} }],
};

const issue = (row: number, label = 'Loại bằng', key = 'loai_bang') => ({ row, column: 'C', key, label, value: 'DH', message: `Mã 'DH' không có trong danh mục '${label}'` });
const validated = (overrides: Record<string, unknown> = {}) => ({
  importId: 'job-1', status: 'VALIDATED', target: 'employees', mode: 'CREATE', duplicatePolicy: 'SKIP',
  totalRows: 10, validRows: 10, errorRows: 0, duplicateRows: 2, toCreate: 8, toUpdate: 0, unchanged: 0,
  warnings: [], errors: [], errorsTruncated: false,
  preview: [{ row: 3, status: 'CREATE', values: { staff_code: 'CB900' }, errors: [] }],
  ...overrides,
});
const committed = { created: 8, updated: 0, unchanged: 0, skipped: 2, backupId: 'hr-20260305-preimport-1.db' };

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /functions': jsonResponse(200, { data: [...sampleFunctions, fileFunction] }),
    'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
    'GET /training/link-config': jsonResponse(200, { data: linkConfig() }),
    ...extra,
  });

const xlsx = (name = 'cb.xlsx', size = 100) => {
  const file = new File(['x'], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
const pickFile = (file: File) => fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [file] } });

async function toResult(user: ReturnType<typeof userEvent.setup>, result: object = validated(), name = 'cb.xlsx') {
  pickFile(xlsx(name));
  await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
  await screen.findByRole('heading', { name: `Kết quả kiểm tra: ${name}` });
  return result;
}

describe('bước ① đối tượng và biểu mẫu', () => {
  it('tải biểu mẫu hồ sơ đúng URL và hiện chú thích 2 hàng tiêu đề', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /imports/templates/employees': new Response('x', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="mau-nhap-ho-so-20260305.xlsx"' } }) });
    renderApp('/import');
    expect(await screen.findByText(/Hàng 1 là tên cột, hàng 2 là mã kỹ thuật/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tải biểu mẫu' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/imports/templates/employees')).toBe(true));
  });

  it('chọn chức năng → tải biểu mẫu đúng URL theo functionId', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /imports/templates/functions/1': new Response('x', { status: 200 }) });
    renderApp('/import');
    await user.click(await screen.findByLabelText(/Chức năng: Khen thưởng/));
    await user.click(screen.getByRole('button', { name: 'Tải biểu mẫu' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/imports/templates/functions/1')).toBe(true));
  });

  it('chức năng có trường tệp bắt buộc hiện mờ kèm lý do và không chọn được', async () => {
    setup();
    renderApp('/import');
    const radio = await screen.findByLabelText(/Chức năng: Tài liệu/);
    expect(radio).toBeDisabled();
    expect(radio.closest('label')).toHaveTextContent('Chức năng này không hỗ trợ nhập từ Excel (có trường tệp bắt buộc)');
    expect(radio.closest('label')).toHaveClass('opacity-60');
  });

  it('409 IMPORT_NOT_SUPPORTED từ API biểu mẫu: hiện lỗi và làm mờ chức năng đó', async () => {
    const user = userEvent.setup();
    setup({ 'GET /imports/templates/functions/2': errorResponse(409, 'IMPORT_NOT_SUPPORTED', 'Chức năng "Ghi chú khác" không hỗ trợ nhập từ Excel') });
    renderApp('/import');
    await user.click(await screen.findByLabelText(/Chức năng: Ghi chú khác/));
    await user.click(screen.getByRole('button', { name: 'Tải biểu mẫu' }));
    expect(await screen.findByText(/không hỗ trợ nhập từ Excel/, { selector: 'p.font-semibold' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Chức năng: Ghi chú khác/)).toBeDisabled();
  });
});

describe('bước ② tải tệp', () => {
  it.each([['mau.xls'], ['mau.csv'], ['mau.xlsm']])('chặn %s phía client: không gửi request, hiện hướng dẫn Lưu thành .xlsx', async (name) => {
    const { calls } = setup();
    renderApp('/import');
    await screen.findByText('Kéo thả tệp .xlsx vào đây hoặc', { exact: false });
    pickFile(xlsx(name));
    expect(await screen.findByText(XLSX_ONLY_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kiểm tra tệp' })).toBeDisabled();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('chặn tệp > 10 MB; vùng chọn chỉ nhận accept=".xlsx"', async () => {
    const { calls } = setup();
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    expect(screen.getByTestId('import-file-input')).toHaveAttribute('accept', '.xlsx');
    pickFile(xlsx('lon.xlsx', 11 * 1024 * 1024));
    expect(await screen.findByText(FILE_TOO_LARGE_MESSAGE)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('chọn tệp hợp lệ hiện tên + kích thước + Bỏ chọn; gửi multipart đúng tham số', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /imports/validate': jsonResponse(200, validated()) });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    pickFile(xlsx('cb.xlsx', 2048));
    expect(await screen.findByText('cb.xlsx')).toBeInTheDocument();
    expect(screen.getByText('(2 KB)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    await screen.findByRole('heading', { name: 'Kết quả kiểm tra: cb.xlsx' });
    const form = calls.find((c) => c.path === '/imports/validate')?.body as FormData;
    expect(form.get('target')).toBe('employees');
    expect(form.get('mode')).toBe('CREATE');
    expect(form.get('duplicatePolicy')).toBe('SKIP');
    expect((form.get('file') as File).name).toBe('cb.xlsx');
  });

  it('chế độ UPDATE/UPSERT chỉ hiện với ADMIN', async () => {
    setup();
    const { unmount } = renderApp('/import');
    expect(await screen.findByLabelText(/Chỉ cập nhật/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Thêm mới hoặc cập nhật/)).toBeInTheDocument();
    unmount();
    setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/import');
    expect(await screen.findByLabelText(/Chỉ thêm mới/)).toBeChecked();
    expect(screen.queryByLabelText(/Chỉ cập nhật/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Thêm mới hoặc cập nhật/)).not.toBeInTheDocument();
  });

  it('chọn chức năng: hiện "Vẫn nhập dòng trùng" (gửi ALLOW), ẩn các chế độ hồ sơ', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /imports/validate': jsonResponse(200, validated({ target: 'function' })) });
    renderApp('/import');
    await user.click(await screen.findByLabelText(/Chức năng: Khen thưởng/));
    expect(screen.queryByLabelText(/Chỉ cập nhật/)).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Vẫn nhập dòng trùng'));
    pickFile(xlsx());
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    await screen.findByRole('heading', { name: /Kết quả kiểm tra/ });
    const form = calls.find((c) => c.path === '/imports/validate')?.body as FormData;
    expect([form.get('target'), form.get('functionId'), form.get('duplicatePolicy')]).toEqual(['function', '1', 'ALLOW']);
  });

  it('mở sẵn đối tượng từ URL ?target=function&functionId=1', async () => {
    setup();
    renderApp('/import?target=function&functionId=1');
    expect(await screen.findByLabelText(/Chức năng: Khen thưởng/)).toBeChecked();
  });
});

describe('lỗi của bước kiểm tra', () => {
  const submit = async (handler: Response | (() => Response), name = 'cb.xlsx') => {
    const api = setup({ 'POST /imports/validate': handler as Handlers[string] });
    const user = userEvent.setup();
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    pickFile(xlsx(name));
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    return { ...api, user };
  };

  it('415 từ server: cùng hướng dẫn Lưu thành .xlsx', async () => {
    await submit(errorResponse(415, 'UNSUPPORTED_FILE_TYPE', 'Chỉ nhận tệp Excel .xlsx.'));
    expect(await screen.findByText(XLSX_ONLY_MESSAGE)).toBeInTheDocument();
  });

  it('400 cấu trúc: hiện message, từng dòng details và gợi ý tải lại biểu mẫu', async () => {
    await submit(errorResponse(400, 'MISSING_REQUIRED_COLUMN', 'Thiếu cột bắt buộc: Họ tên', { columns: 'Họ tên', extra: 'Cột A trùng' }));
    expect(await screen.findByText('Thiếu cột bắt buộc: Họ tên')).toBeInTheDocument();
    expect(screen.getByText('Cột A trùng')).toBeInTheDocument();
    expect(screen.getByText('Hãy tải lại biểu mẫu mới nhất và dán dữ liệu vào đúng cột.')).toBeInTheDocument();
  });

  it('403 (USER gửi chế độ cập nhật): chỉ được dùng Chỉ thêm mới', async () => {
    await submit(errorResponse(403, 'FORBIDDEN', 'x'));
    expect(await screen.findByText('Bạn chỉ được dùng chế độ Chỉ thêm mới.')).toBeInTheDocument();
  });

  it('429: thông báo + nút Thử lại gửi lại và giữ tệp đã chọn', async () => {
    let attempt = 0;
    const { user, calls } = await submit(() => (attempt++ === 0 ? errorResponse(429, 'IMPORT_BUSY', 'Hệ thống đang xử lý tệp khác, vui lòng thử lại') : jsonResponse(200, validated())));
    expect(await screen.findByText('Hệ thống đang xử lý tệp khác, vui lòng thử lại')).toBeInTheDocument();
    expect(screen.getByText('cb.xlsx')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByRole('heading', { name: 'Kết quả kiểm tra: cb.xlsx' });
    expect(calls.filter((c) => c.path === '/imports/validate')).toHaveLength(2);
  });

  it('503 IMPORT_IN_PROGRESS và lỗi mạng đều có nút Thử lại', async () => {
    await submit(errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang có lượt nhập dữ liệu khác'));
    expect(await screen.findByText('Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('lỗi mạng: thông báo kết nối + Thử lại, giữ tệp đã chọn', async () => {
    await submit((() => { throw new TypeError('Failed to fetch'); }) as unknown as () => Response);
    expect(await screen.findByText('Không kết nối được máy chủ. Kiểm tra mạng LAN rồi thử lại.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    expect(screen.getByText('cb.xlsx')).toBeInTheDocument();
  });
});

describe('bước ③ kết quả kiểm tra', () => {
  it('thẻ số liệu, cảnh báo biểu mẫu cũ, xem trước; nút xác nhận mở khi 0 lỗi', async () => {
    const user = userEvent.setup();
    setup({ 'POST /imports/validate': jsonResponse(200, validated({ warnings: ['Biểu mẫu cũ, định nghĩa đã thay đổi'] })) });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user);
    const cards = screen.getByRole('list', { name: 'Số liệu kiểm tra' });
    expect(within(cards).getByText('Thêm mới').closest('li')).toHaveTextContent('8');
    expect(within(cards).getByText('Trùng').closest('li')).toHaveTextContent('2');
    expect(within(cards).getByText('Cập nhật')).toBeInTheDocument();
    expect(screen.getByText('Biểu mẫu cũ, định nghĩa đã thay đổi')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Xem trước/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận nhập 8 dòng' })).toBeEnabled();
  });

  it('bảng lỗi: phân trang + lọc theo cột; nút xác nhận khóa kèm giải thích khi errorRows > 0', async () => {
    const user = userEvent.setup();
    const errors = [...Array.from({ length: 30 }, (_, i) => issue(i + 3)), issue(40, 'Ngày cấp', 'ngay_cap')];
    setup({ 'POST /imports/validate': jsonResponse(200, validated({ errorRows: 31, validRows: 0, toCreate: 0, errors })) });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user);
    const lock = screen.getByRole('button', { name: 'Xác nhận nhập 0 dòng' });
    expect(lock).toBeDisabled();
    expect(screen.getByText(/Còn 31 dòng lỗi\. Hãy sửa tệp rồi kiểm tra lại/)).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Lỗi theo dòng' });
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 25);
    await user.click(screen.getByRole('button', { name: 'Trang 2' }));
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 6);
    await user.selectOptions(screen.getByLabelText('Lọc cột'), 'Ngày cấp');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('Ngày cấp (ngay_cap)')).toBeInTheDocument();
  });

  it('"Tải tệp lỗi" gọi đúng URL; 410 hiện thông báo tệp đã bị dọn', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'POST /imports/validate': jsonResponse(200, validated({ errorRows: 1, errors: [issue(3)] })),
      'GET /imports/job-1/error-file': new Response('x', { status: 200 }),
    });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user);
    await user.click(screen.getByRole('button', { name: 'Tải tệp lỗi' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/imports/job-1/error-file')).toBe(true));
  });

  it('410 khi tải tệp lỗi', async () => {
    const user = userEvent.setup();
    setup({
      'POST /imports/validate': jsonResponse(200, validated({ errorRows: 1, errors: [issue(3)] })),
      'GET /imports/job-1/error-file': errorResponse(410, 'IMPORT_FILES_GONE', 'Tệp của phiên nhập đã được dọn'),
    });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user);
    await user.click(screen.getByRole('button', { name: 'Tải tệp lỗi' }));
    expect(await screen.findAllByText('Tệp lỗi đã bị dọn (quá 24 giờ). Hãy tải tệp lên kiểm tra lại.')).not.toHaveLength(0);
  });

  it('errorsTruncated: nhắc chỉ hiển thị 1.000 lỗi đầu', async () => {
    const user = userEvent.setup();
    setup({ 'POST /imports/validate': jsonResponse(200, validated({ errorRows: 5000, errors: [issue(3)], errorsTruncated: true })) });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user);
    expect(screen.getByText(/Chỉ hiển thị 1\.000 lỗi đầu/)).toBeInTheDocument();
  });

  it('giá trị ô chứa HTML được hiển thị như chữ (không chèn thẻ)', async () => {
    const user = userEvent.setup();
    setup({ 'POST /imports/validate': jsonResponse(200, validated({ errorRows: 1, errors: [{ ...issue(3), value: '<img src=x onerror=alert(1)>' }] })) });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });

  it('đồng hồ hết hạn: đếm ngược từ 30:00; hết giờ thì khóa xác nhận và yêu cầu tải lại', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      setup({ 'POST /imports/validate': jsonResponse(200, validated()) });
      renderApp('/import');
      await screen.findByTestId('import-file-input');
      await toResult(user);
      expect(screen.getByText(/Hết hạn sau (30:00|29:59)/)).toBeInTheDocument();
      await act(async () => {
        vi.advanceTimersByTime(30 * 60 * 1000);
      });
      expect(screen.getAllByText('Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại.').length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: /^Xác nhận nhập/ })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('"Kiểm tra lại với tệp khác" về bước ②', async () => {
    const user = userEvent.setup();
    setup({ 'POST /imports/validate': jsonResponse(200, validated()) });
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user);
    await user.click(screen.getByRole('button', { name: 'Kiểm tra lại với tệp khác' }));
    expect(await screen.findByRole('button', { name: 'Kiểm tra tệp' })).toBeInTheDocument();
  });
});

describe('xác nhận nhập', () => {
  const start = async (handlers: Handlers = {}, result: object = validated()) => {
    const api = setup({ 'POST /imports/validate': jsonResponse(200, result), ...handlers });
    const user = userEvent.setup();
    renderApp('/import');
    await screen.findByTestId('import-file-input');
    await toResult(user, result);
    return { ...api, user };
  };
  const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: /^Xác nhận nhập/ }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Xác nhận nhập dữ liệu' });
    await user.click(within(dialog).getByRole('button', { name: 'Nhập dữ liệu' }));
  };

  it('hộp thoại nêu số thêm/cập nhật/bỏ qua và thông báo sao lưu + tạm khóa ghi; tệp lớn có cảnh báo', async () => {
    const { user } = await start({}, validated({ totalRows: 3000, toCreate: 120, toUpdate: 30, duplicateRows: 2 }));
    await user.click(screen.getByRole('button', { name: /^Xác nhận nhập/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Sẽ thêm mới 120, cập nhật 30, bỏ qua 2 (trùng). Tệp: cb.xlsx');
    expect(dialog).toHaveTextContent(BACKUP_NOTICE);
    expect(dialog).toHaveTextContent('Tệp lớn: nên nhập ngoài giờ cao điểm.');
    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('tiến trình "Đang sao lưu dữ liệu…" trong lúc chờ, rồi kết quả 200 hiện backupId và liên kết về danh sách', async () => {
    let release: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => { release = resolve; });
    const { user } = await start({ 'POST /imports/job-1/commit': () => pending as unknown as Response });
    await confirm(user);
    expect(await screen.findByText('Đang sao lưu dữ liệu…')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng không đóng trang này.')).toBeInTheDocument();
    await act(async () => release(jsonResponse(200, committed)));
    expect(await screen.findByText(/Đã nhập xong: thêm mới 8, cập nhật 0, không đổi 0, bỏ qua 2/)).toBeInTheDocument();
    expect(screen.getByText('hr-20260305-preimport-1.db')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về danh sách nhân sự' })).toHaveAttribute('href', '/employees');
    expect(screen.getByRole('link', { name: 'Xem bản sao lưu' })).toHaveAttribute('href', '/admin/system?kind=PRE_IMPORT');
  });

  it.each([[409, false], [500, true]])('IMPORT_ROLLED_BACK (%i): hiện dòng/cột lỗi, "không dòng nào được ghi", nút tải tệp lỗi', async (status, systemError) => {
    const { user, calls } = await start({
      'POST /imports/job-1/commit': errorResponse(status, 'IMPORT_ROLLED_BACK', 'Nhập thất bại tại dòng 500', { row: '500', column: 'Loại bằng', key: 'loai_bang', message: 'Trùng khóa', backupId: 'hr-1.db', errorFile: '/api/imports/job-1/error-file' }),
      'GET /imports/job-1/error-file': new Response('x', { status: 200 }),
    });
    await confirm(user);
    expect(await screen.findByText('Nhập thất bại tại dòng 500 — dữ liệu đã được khôi phục')).toBeInTheDocument();
    expect(screen.getByText('Không dòng nào được ghi, dữ liệu đã trở về như trước khi nhập.')).toBeInTheDocument();
    expect(screen.getByText('Dòng 500, cột Loại bằng: Trùng khóa')).toBeInTheDocument();
    expect(Boolean(screen.queryByText(/Đây là lỗi hệ thống/))).toBe(systemError);
    await user.click(screen.getByRole('button', { name: 'Tải tệp lỗi' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/imports/job-1/error-file')).toBe(true));
    expect(screen.getByRole('button', { name: 'Kiểm tra lại' })).toBeInTheDocument();
  });

  it('IMPORT_BACKUP_FAILED: chưa ghi gì, nêu lý do, có Thử lại commit cùng phiên', async () => {
    let attempt = 0;
    const { user, calls } = await start({
      'POST /imports/job-1/commit': () => (attempt++ === 0 ? errorResponse(500, 'IMPORT_BACKUP_FAILED', 'Không sao lưu được', { reason: 'Đĩa đầy' }) : jsonResponse(200, committed)),
    });
    await confirm(user);
    expect(await screen.findByText('Không tạo được bản sao lưu trước khi nhập; chưa ghi dữ liệu nào.')).toBeInTheDocument();
    expect(screen.getByText('Lý do: Đĩa đầy')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText(/Đã nhập xong/)).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/imports/job-1/commit')).toHaveLength(2);
  });

  it('IMPORT_RESTORE_FAILED: lỗi nghiêm trọng, ADMIN thấy đường dẫn + lệnh, không có nút thử lại', async () => {
    const { user } = await start({
      'POST /imports/job-1/commit': errorResponse(500, 'IMPORT_RESTORE_FAILED', 'Khôi phục thất bại', { backupId: 'hr-1.db', backupPath: 'C:\\HR\\hr-1.db', restoreCommand: 'restore.cmd "C:\\HR\\hr-1.db"' }),
    });
    await confirm(user);
    expect(await screen.findByText('Lỗi nghiêm trọng: không khôi phục được dữ liệu sau khi nhập thất bại.')).toBeInTheDocument();
    expect(screen.getByText('Hãy liên hệ bộ phận IT ngay.')).toBeInTheDocument();
    expect(screen.getByText('C:\\HR\\hr-1.db')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
  });

  it('409 dữ liệu đã đổi: về bước ③ với số liệu và lỗi mới, nút xác nhận khóa', async () => {
    const { user } = await start({
      'POST /imports/job-1/commit': errorResponse(409, 'IMPORT_DATA_CHANGED', 'Dữ liệu đã thay đổi từ lúc kiểm tra, hiện còn 1 dòng lỗi'),
      'GET /imports/job-1': jsonResponse(200, {
        id: 'job-1', status: 'VALIDATED', totalRows: 10, validRows: 9, errorRows: 1, duplicateRows: 2, warnings: [], filesAvailable: true,
        errors: { data: [issue(7)], total: 1, page: 1, pageSize: 100 },
      }),
    });
    await confirm(user);
    expect(await screen.findByText(/Dữ liệu đã thay đổi từ lúc kiểm tra\./)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Lỗi theo dòng' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Xác nhận nhập/ })).toBeDisabled();
  });

  it('410: phiên hết hạn, yêu cầu tải tệp lên lại', async () => {
    const { user } = await start({ 'POST /imports/job-1/commit': errorResponse(410, 'IMPORT_EXPIRED', 'Phiên nhập đã hết hạn') });
    await confirm(user);
    expect(await screen.findByText('Phiên kiểm tra đã hết hạn, hãy tải tệp lên lại.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tải tệp lên lại' }));
    expect(await screen.findByRole('button', { name: 'Kiểm tra tệp' })).toBeInTheDocument();
  });

  it('503 IMPORT_IN_PROGRESS: phiên còn hiệu lực + Thử lại', async () => {
    const { user } = await start({ 'POST /imports/job-1/commit': errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang có lượt nhập dữ liệu khác') });
    await confirm(user);
    expect(await screen.findByText(/Có người khác đang nhập dữ liệu\. Phiên của bạn vẫn còn hiệu lực/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('mất kết nối giữa chừng: không báo thất bại, tự kiểm tra lại phiên và hiện kết quả theo trạng thái', async () => {
    const { user } = await start({
      'POST /imports/job-1/commit': () => { throw new TypeError('Failed to fetch'); },
      'GET /imports/job-1': jsonResponse(200, {
        id: 'job-1', status: 'COMMITTED', created: 8, updated: 0, unchanged: 0, skipped: 2, backupId: 'hr-1.db', filesAvailable: true,
        errors: { data: [], total: 0, page: 1, pageSize: 1 }, warnings: [],
      }),
    });
    await confirm(user);
    expect(await screen.findByText(/Đã nhập xong: thêm mới 8/)).toBeInTheDocument();
  });

  it('sau commit thành công: cache danh sách/hồ sơ/bản ghi bị đánh dấu cần tải lại', async () => {
    setup({
      'POST /imports/validate': jsonResponse(200, validated()),
      'POST /imports/job-1/commit': jsonResponse(200, committed),
    });
    const queryClient = createQueryClient();
    queryClient.setQueryData(['employees', { page: 1 }], { data: [] });
    queryClient.setQueryData(['employee', 1], { id: 1 });
    queryClient.setQueryData(['records', 1, 1], []);
    const user = userEvent.setup();
    render(<App router={createTestRouter(['/import'])} queryClient={queryClient} />);
    await screen.findByTestId('import-file-input');
    await toResult(user);
    await confirm(user);
    await screen.findByText(/Đã nhập xong/);
    for (const key of [['employees', { page: 1 }], ['employee', 1], ['records', 1, 1]]) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  });
});

describe('hàm thuần', () => {
  it('chữ tiến trình đổi từ sao lưu sang ghi sau mốc ước lượng', () => {
    expect(progressLabel(0)).toBe('Đang sao lưu dữ liệu…');
    expect(progressLabel(BACKUP_PHASE_S)).toBe('Đang ghi dữ liệu…');
  });

  it('số dòng sẽ ghi: hồ sơ = thêm + cập nhật; chức năng = thêm mới', () => {
    expect(rowsToWrite({ target: 'employees', toCreate: 5, toUpdate: 3 })).toBe(8);
    expect(rowsToWrite({ target: 'function', toCreate: 5, toUpdate: 0 })).toBe(5);
  });
});
