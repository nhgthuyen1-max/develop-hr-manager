import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, sampleFunctions } from '../../test/fixtures';
import { linkConfig, targetFunctions, typeLookup } from '../../test/trainingFixtures';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const validated = (overrides: Record<string, unknown> = {}) => ({
  importId: 'job-9', status: 'VALIDATED', target: 'training', mode: 'CREATE', duplicatePolicy: 'SKIP',
  totalRows: 3, validRows: 2, errorRows: 0, duplicateRows: 1, toCreate: 2, toUpdate: 0, unchanged: 0,
  warnings: [], errors: [], errorsTruncated: false,
  preview: [{ row: 3, status: 'OK', values: { staffCode: 'NV001', className: 'Cao học QLBV', startDate: '01/09/2022', completed: 'C' }, errors: [] }],
  ...overrides,
});

const setup = (extra: Handlers = {}, config = linkConfig()) =>
  mockApi({
    ...layoutHandlers(),
    'GET /functions': jsonResponse(200, { data: [...(sampleFunctions as object[]), ...targetFunctions()] }),
    'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
    'GET /training/link-config': jsonResponse(200, { data: config }),
    ...extra,
  });

const xlsx = () => new File(['x'], 'dao-tao.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

describe('nhập Excel đào tạo, bồi dưỡng', () => {
  it('liệt kê loại hình có nhãn "Đào tạo, bồi dưỡng — …"; chức năng bị quản lý khóa kèm lý do', async () => {
    setup();
    renderApp('/import');
    expect(await screen.findByLabelText('Đào tạo, bồi dưỡng — Đào tạo chuyên môn')).toBeInTheDocument();
    expect(screen.getByLabelText('Đào tạo, bồi dưỡng — Chứng chỉ khác')).toBeInTheDocument();
    const managed = screen.getByLabelText(/Chức năng: Trình độ chuyên môn/);
    expect(managed).toBeDisabled();
    expect(managed).toHaveAccessibleDescription('— Nhập tại Đào tạo, bồi dưỡng.');
    await userEvent.setup().click(screen.getByLabelText('Đào tạo, bồi dưỡng — Đào tạo chuyên môn'));
    expect(screen.queryByRole('radio', { name: /Chỉ cập nhật/ })).not.toBeInTheDocument();
  });

  it('?target=training&trainingType= chọn sẵn; tải biểu mẫu đúng URL theo mã loại hình', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /imports/templates/training/LY_LUAN_CHINH_TRI': new Response('x', { status: 200 }) });
    renderApp('/import?target=training&trainingType=LY_LUAN_CHINH_TRI');
    const radio = await screen.findByLabelText('Đào tạo, bồi dưỡng — Lý luận chính trị');
    await waitFor(() => expect(radio).toBeChecked());
    expect(screen.getByText('Chỉ thêm mới: nhập không sửa hoặc xóa lớp đã có.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tải biểu mẫu' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/imports/templates/training/LY_LUAN_CHINH_TRI')).toBe(true));
  });

  it('loại hình chưa có nơi nhận: Badge + Callout, nút tắt', async () => {
    const user = userEvent.setup();
    setup({}, linkConfig({ CHUNG_CHI_QUAN_LY: { status: 'NO_TARGET', target: null } }));
    renderApp('/import');
    await user.click(await screen.findByLabelText(/Đào tạo, bồi dưỡng — Chứng chỉ quản lý/));
    expect(await screen.findByText(/Chưa cấu hình nơi nhận cho loại hình "Chứng chỉ quản lý"/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải biểu mẫu' })).toBeDisabled();
    expect(screen.getAllByText('Chưa có nơi nhận').length).toBeGreaterThan(0);
  });

  it('kiểm tra tệp gửi trainingType; xem trước, xác nhận có dòng ghi vào hồ sơ, kết quả có liên kết', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'POST /imports/validate': jsonResponse(200, validated()),
      'POST /imports/job-9/commit': jsonResponse(200, { created: 2, updated: 0, unchanged: 0, skipped: 1, backupId: 'hr-pre-1.db' }),
    });
    renderApp('/import?target=training&trainingType=CHUYEN_MON');
    await waitFor(() => expect(screen.getByLabelText('Đào tạo, bồi dưỡng — Đào tạo chuyên môn')).toBeChecked());
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [xlsx()] } });
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    await screen.findByRole('heading', { name: 'Kết quả kiểm tra: dao-tao.xlsx' });
    const form = calls.find((c) => c.path === '/imports/validate')?.body as FormData;
    expect(form.get('target')).toBe('training');
    expect(form.get('trainingType')).toBe('CHUYEN_MON');
    expect(form.get('mode')).toBe('CREATE');
    const table = screen.getByRole('table', { name: 'Xem trước nhập đào tạo, bồi dưỡng' });
    expect(within(table).getByText('Cao học QLBV')).toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Xác nhận nhập 2 dòng' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/tự ghi vào "Trình độ chuyên môn" của từng người/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Nhập dữ liệu' }));
    expect(await screen.findByText('Đã nhập xong: thêm mới 2 lớp, bỏ qua 1 dòng trùng.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem danh sách đào tạo' })).toHaveAttribute('href', '/training');
    expect(screen.getByRole('link', { name: 'Xem lịch sử nhập' })).toHaveAttribute('href', '/import/history?target=training');
  });

  it.each([
    ['400 TEMPLATE_MISMATCH', errorResponse(400, 'TEMPLATE_MISMATCH', 'x'), /không phải biểu mẫu mới nhất của "Đào tạo, bồi dưỡng — Đào tạo chuyên môn"/],
    ['400 TRAINING_TYPE_INACTIVE', errorResponse(400, 'TRAINING_TYPE_INACTIVE', 'x'), /đang bị ẩn nên không nhập được/],
    ['404', errorResponse(404, 'NOT_FOUND', 'x'), 'Loại hình này không còn tồn tại.'],
    ['415', errorResponse(415, 'UNSUPPORTED_MEDIA_TYPE', 'x'), /Chỉ nhận tệp Excel \.xlsx/],
  ])('lỗi kiểm tra tệp: %s', async (_name, response, expected) => {
    const user = userEvent.setup();
    setup({ 'POST /imports/validate': response });
    renderApp('/import?target=training&trainingType=CHUYEN_MON');
    await waitFor(() => expect(screen.getByLabelText('Đào tạo, bồi dưỡng — Đào tạo chuyên môn')).toBeChecked());
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [xlsx()] } });
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0);
  });

  it('409 IMPORT_DEFINITION_CHANGED khi xác nhận: thông báo cấu hình đào tạo thay đổi', async () => {
    const user = userEvent.setup();
    setup({
      'POST /imports/validate': jsonResponse(200, validated()),
      'POST /imports/job-9/commit': errorResponse(409, 'IMPORT_DEFINITION_CHANGED', 'đổi'),
    });
    renderApp('/import?target=training&trainingType=CHUYEN_MON');
    await waitFor(() => expect(screen.getByLabelText('Đào tạo, bồi dưỡng — Đào tạo chuyên môn')).toBeChecked());
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [xlsx()] } });
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận nhập 2 dòng' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Nhập dữ liệu' }));
    expect(await screen.findByText(/Cấu hình đào tạo vừa thay đổi/)).toBeInTheDocument();
  });
});
