import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';
import { XLSX_ONLY_MESSAGE } from '../../import/importErrors';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const list = (data: unknown[]) => jsonResponse(200, { data, total: data.length });
const XEP_LOAI = {
  id: 10, code: 'XEP_LOAI_LUONG', name: 'Xếp loại lương', description: null, sortOrder: 1, isActive: true, isSystem: false, origin: 'CUSTOM',
  originFunction: null, version: 1, deleted: false, itemCount: 0, fieldCount: 0,
};
const validated = (overrides: Record<string, unknown> = {}) => ({
  importId: 'job-9', status: 'VALIDATED', target: 'catalog', mode: 'CREATE', duplicatePolicy: 'SKIP',
  totalRows: 5, validRows: 4, errorRows: 1, duplicateRows: 1, toCreate: 3, toUpdate: 0, unchanged: 0,
  warnings: [], errors: [], errorsTruncated: false,
  preview: [
    { row: 3, status: 'OK', values: { code: 'A', name: 'Xuất sắc' }, errors: [] },
    { row: 4, status: 'DUPLICATE', values: { code: 'B', name: 'Tốt' }, errors: ['Mã đã có trong danh mục'] },
    { row: 5, status: 'ERROR', values: { code: null, name: 'Khá' }, errors: ['Mã là bắt buộc'] },
  ],
  ...overrides,
});
const clean = () => validated({ validRows: 4, errorRows: 0, errors: [], preview: [validated().preview[0], validated().preview[1]] });

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /lookup-catalogs': list([XEP_LOAI]),
    'GET /lookup-catalogs/10': jsonResponse(200, { ...XEP_LOAI, fields: [] }),
    'GET /lookups/XEP_LOAI_LUONG': list([]),
    'GET /functions': list([]),
    ...extra,
  });

const xlsx = (name = 'xep-loai.xlsx') => new File(['x'], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
const pickFile = (file: File) => fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [file] } });
const openTab = async () => {
  renderApp('/admin/catalogs?c=XEP_LOAI_LUONG&tab=import');
  return screen.findByRole('heading', { name: /Nhập Excel vào/ });
};

describe('tab Nhập Excel của danh mục', () => {
  it('ADMIN thấy tab; bước 1 hiện tên và mã danh mục, tải biểu mẫu đúng URL', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /imports/templates/catalogs/10': new Response('x', { status: 200 }) });
    expect(await openTab()).toHaveTextContent('Nhập Excel vào "Xếp loại lương"');
    expect(screen.getByRole('tab', { name: 'Nhập Excel' })).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByRole('region', { name: 'Bước 1: Tải biểu mẫu' })).getByText('XEP_LOAI_LUONG')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Các bước nhập biểu ghi danh mục' })).toHaveTextContent('Tải biểu mẫu');
    await user.click(screen.getByRole('button', { name: 'Tải biểu mẫu' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/imports/templates/catalogs/10')).toBe(true));
  });

  it('USER không vào được trang (403) nên không thấy tab', async () => {
    setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    const { router } = renderApp('/admin/catalogs?c=XEP_LOAI_LUONG&tab=import');
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'));
    expect(screen.queryByRole('tab', { name: 'Nhập Excel' })).not.toBeInTheDocument();
  });

  it('chặn .xls ở client: không gửi request, hiện hướng dẫn Lưu thành', async () => {
    const { calls } = setup();
    await openTab();
    pickFile(xlsx('mau.xls'));
    expect(await screen.findByText(XLSX_ONLY_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kiểm tra tệp' })).toBeDisabled();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('kiểm tra tệp gửi target=catalog + catalogId; hiện 4 số liệu, bảng xem trước (mới/trùng/lỗi), khóa xác nhận khi còn lỗi', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'POST /imports/validate': jsonResponse(200, validated({ errors: [{ row: 5, column: 'A', key: 'code', label: 'Mã', value: null, message: 'Mã là bắt buộc' }] })),
    });
    await openTab();
    pickFile(xlsx());
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    await screen.findByRole('heading', { name: 'Kết quả kiểm tra: xep-loai.xlsx' });
    const form = calls.find((c) => c.path === '/imports/validate')?.body as FormData;
    expect([form.get('target'), form.get('catalogId'), form.get('mode'), form.get('duplicatePolicy')]).toEqual(['catalog', '10', 'CREATE', 'SKIP']);
    const stats = screen.getByRole('list', { name: 'Số liệu kiểm tra' });
    expect(within(stats).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Tổng số dòng5', 'Dòng sẽ thêm3', 'Bỏ qua do trùng1', 'Dòng lỗi1']);
    const preview = screen.getByRole('table', { name: 'Xem trước nhập danh mục' });
    expect(within(preview).getByText('Sẽ thêm')).toBeInTheDocument();
    expect(within(preview).getByText('Bỏ qua — trùng')).toBeInTheDocument();
    expect(within(preview).getByText('Mã đã có trong danh mục')).toBeInTheDocument();
    expect(within(preview).getByText('Lỗi')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Lỗi theo dòng' })).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Xác nhận nhập 3 dòng' });
    expect(confirm).toBeDisabled();
    expect(screen.getByText('Sửa các dòng lỗi rồi kiểm tra lại — còn lỗi thì không dòng nào được nhập.')).toBeInTheDocument();
  });

  it('trùng không chặn: xác nhận → hộp sao lưu → kết quả kèm mã sao lưu và liên kết biểu ghi/lịch sử', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'POST /imports/validate': jsonResponse(200, clean()),
      'POST /imports/job-9/commit': jsonResponse(200, { created: 3, updated: 0, unchanged: 0, skipped: 1, backupId: 'hr-pre-1.db' }),
    });
    await openTab();
    pickFile(xlsx());
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận nhập 3 dòng' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/sao lưu toàn bộ dữ liệu/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Nhập dữ liệu' }));
    expect(await screen.findByText('Đã nhập xong: thêm mới 3 biểu ghi, bỏ qua 1 dòng trùng.')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/imports/job-9/commit')).toBe(true);
    // Nhập xong phải tải lại danh sách danh mục để số biểu ghi và bảng Biểu ghi không bị cũ.
    await waitFor(() => expect(calls.filter((c) => c.path === '/lookup-catalogs').length).toBeGreaterThan(1));
    expect(screen.getByText('hr-pre-1.db')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem biểu ghi' })).toHaveAttribute('href', '/admin/catalogs?c=XEP_LOAI_LUONG&tab=items');
    expect(screen.getByRole('link', { name: 'Xem lịch sử nhập' })).toHaveAttribute('href', '/import/history?target=catalog');
    expect(screen.getByRole('button', { name: 'Nhập tệp khác' })).toBeInTheDocument();
  });

  it('không có dòng mới (toàn trùng): khóa xác nhận kèm "Không có dòng mới để nhập."', async () => {
    const user = userEvent.setup();
    setup({ 'POST /imports/validate': jsonResponse(200, validated({ errorRows: 0, validRows: 5, duplicateRows: 5, toCreate: 0, preview: [] })) });
    await openTab();
    pickFile(xlsx());
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    expect(await screen.findByRole('button', { name: 'Xác nhận nhập 0 dòng' })).toBeDisabled();
    expect(screen.getByText('Không có dòng mới để nhập.')).toBeInTheDocument();
  });

  it.each([
    ['sai biểu mẫu', errorResponse(400, 'TEMPLATE_MISMATCH', 'Biểu mẫu không đúng danh mục đã chọn'), 'Tệp này không phải biểu mẫu của danh mục "Xếp loại lương". Hãy tải biểu mẫu ở bước 1 và nhập lại.'],
    ['quá nhiều dòng', errorResponse(400, 'TOO_MANY_ROWS', 'Tệp có quá 10000 dòng dữ liệu'), 'Tệp có quá 10.000 dòng. Hãy chia nhỏ.'],
    ['không có dòng', errorResponse(400, 'NO_DATA_ROWS', 'Tệp không có dòng dữ liệu nào'), 'Tệp không có dòng dữ liệu nào.'],
    ['415', errorResponse(415, 'UNSUPPORTED_MEDIA_TYPE', 'Chỉ .xlsx'), XLSX_ONLY_MESSAGE],
    ['503 đang có phiên nhập khác', errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang có lượt nhập dữ liệu khác'), 'Đang có một phiên nhập khác. Thử lại sau ít phút.'],
    ['404 danh mục đã xóa', errorResponse(404, 'NOT_FOUND', 'Không tìm thấy'), 'Danh mục "Xếp loại lương" không còn tồn tại. Hãy tải lại trang.'],
  ])('lỗi kiểm tra tệp: %s', async (_name, response, message) => {
    const user = userEvent.setup();
    setup({ 'POST /imports/validate': response });
    await openTab();
    pickFile(xlsx());
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('commit lỗi IMPORT_ROLLED_BACK: báo dữ liệu đã hoàn tác, có mã sao lưu', async () => {
    const user = userEvent.setup();
    setup({
      'POST /imports/validate': jsonResponse(200, clean()),
      'POST /imports/job-9/commit': errorResponse(409, 'IMPORT_ROLLED_BACK', 'Lỗi khi ghi', { message: 'Lỗi khi ghi dòng 4', backupId: 'hr-pre-2.db', row: '4' }),
    });
    await openTab();
    pickFile(xlsx());
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận nhập 3 dòng' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Nhập dữ liệu' }));
    expect(await screen.findByText(/Dữ liệu đã được hoàn tác nguyên trạng/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('trạng thái rỗng của Biểu ghi có liên kết "Nhập từ Excel" trỏ sang tab nhập', async () => {
    setup({ 'GET /lookups/XEP_LOAI_LUONG': list([]) });
    renderApp('/admin/catalogs?c=XEP_LOAI_LUONG&tab=items');
    expect(await screen.findByRole('link', { name: 'Nhập từ Excel' })).toHaveAttribute('href', '/admin/catalogs?c=XEP_LOAI_LUONG&tab=import');
  });
});
