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

  describe('tệp NHAP TT', () => {
    const nhapRow = (row: number, status: string, values: Record<string, string>, errors: string[] = []) => ({ row, status, values, errors });
    const nhapValidated = (overrides: Record<string, unknown> = {}) => validated({
      totalRows: 3, validRows: 2, errorRows: 1, duplicateRows: 0, toCreate: 2,
      warnings: ['2 lớp cần xác nhận hoàn thành trước khi ghi vào hồ sơ.'],
      errors: [{ row: 5, key: 'fullName', value: 'Nguyễn Văn B', message: 'Trùng họ tên: NV002, NV003' }],
      preview: [
        nhapRow(3, 'OK', { matched: 'NV010 — Nguyễn Văn A — 05/03/1980', staffCode: 'NV010', className: 'Cao học QLBV', typeName: 'Đào tạo chuyên môn', startDate: '01/09/2022', endDate: '30/06/2024', scope: 'Trong nước', degree: 'Thạc sĩ (suy từ tên lớp)' }),
        nhapRow(4, 'OK', { matched: 'NV011 — Trần Thị C — 01/01/1990', className: 'Lớp ngoại ngữ', typeName: 'Chứng chỉ khác', startDate: '01/01/2023', endDate: '01/03/2023', scope: 'Trong nước' }),
        nhapRow(5, 'ERROR', { className: 'Lớp X', typeName: 'Chứng chỉ khác', startDate: '01/01/2023' }, ['Trùng họ tên: NV002, NV003']),
      ],
      ...overrides,
    });

    const chooseNhapTt = async (user: ReturnType<typeof userEvent.setup>) => {
      renderApp('/import');
      await user.click(await screen.findByLabelText('Đào tạo, bồi dưỡng — Tệp NHAP TT (Excel thống kê cũ)'));
    };
    const validate = async (user: ReturnType<typeof userEvent.setup>) => {
      fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [xlsx()] } });
      await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
      await screen.findByRole('heading', { name: 'Kết quả kiểm tra: dao-tao.xlsx' });
    };

    it('chọn NHAP TT: có giới thiệu, không có nút tải biểu mẫu; gửi trainingType=NHAP_TT', async () => {
      const user = userEvent.setup();
      const { calls } = setup({ 'POST /imports/validate': jsonResponse(200, nhapValidated()) });
      await chooseNhapTt(user);
      expect(screen.getByText(/sheet "NHAP TT"/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Tải biểu mẫu' })).not.toBeInTheDocument();
      await validate(user);
      const form = calls.find((c) => c.path === '/imports/validate')?.body as FormData;
      expect(form.get('target')).toBe('training');
      expect(form.get('trainingType')).toBe('NHAP_TT');
    });

    it('xem trước: cột Khớp với, nhãn suy từ tên lớp, Chưa khớp được, lý do trùng tên; axe', async () => {
      const user = userEvent.setup();
      setup({ 'POST /imports/validate': jsonResponse(200, nhapValidated()) });
      await chooseNhapTt(user);
      await validate(user);
      const table = screen.getByRole('table', { name: 'Xem trước nhập tệp NHAP TT' });
      expect(within(table).getByRole('columnheader', { name: 'Khớp với' })).toBeInTheDocument();
      expect(within(table).getByText('theo Mã CBVC')).toBeInTheDocument();
      expect(within(table).getByText('theo họ tên')).toBeInTheDocument();
      expect(within(table).getByText('suy từ tên lớp')).toBeInTheDocument();
      expect(within(table).getByText('Thạc sĩ')).toBeInTheDocument();
      expect(within(table).getByText('Chưa khớp được')).toBeInTheDocument();
      expect(within(table).getByText('Nguyễn Văn B')).toBeInTheDocument();
      expect(within(table).getAllByText('Trùng họ tên: NV002, NV003').length).toBeGreaterThan(0);
      expect(within(table).getByRole('link', { name: 'Mở hồ sơ NV010 (mở tab mới)' })).toHaveAttribute('href', '/employees/code/NV010');
      expect(await axe(document.body)).toHaveNoViolations();
    });

    it('hơn 5 cảnh báo thì gập, bấm Xem thêm để hiện hết', async () => {
      const user = userEvent.setup();
      const warnings = Array.from({ length: 8 }, (_, i) => `Cảnh báo số ${i + 1}`);
      setup({ 'POST /imports/validate': jsonResponse(200, nhapValidated({ warnings })) });
      await chooseNhapTt(user);
      await validate(user);
      expect(screen.getByText('Cảnh báo số 5')).toBeInTheDocument();
      expect(screen.queryByText('Cảnh báo số 6')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Xem thêm' }));
      expect(screen.getByText('Cảnh báo số 8')).toBeInTheDocument();
    });

    it('xác nhận nêu "Chưa hoàn thành"; kết quả có số lớp cần xác nhận và liên kết lọc', async () => {
      const user = userEvent.setup();
      setup({
        'POST /imports/validate': jsonResponse(200, nhapValidated({ errorRows: 0, errors: [], preview: [] })),
        'POST /imports/job-9/commit': jsonResponse(200, { created: 2, updated: 0, unchanged: 0, skipped: 0, backupId: 'hr-pre-2.db' }),
      });
      await chooseNhapTt(user);
      await validate(user);
      await user.click(screen.getByRole('button', { name: 'Xác nhận nhập 2 dòng' }));
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText(/"Chưa hoàn thành"/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Nhập dữ liệu' }));
      expect(await screen.findByText(/2 lớp cần xác nhận hoàn thành\./)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Xem các lớp chưa hoàn thành' })).toHaveAttribute('href', '/training?completed=false');
      expect(screen.getByText(/restore\.cmd/)).toBeInTheDocument();
    });

    it('400 TEMPLATE_MISMATCH: nêu cột còn thiếu', async () => {
      const user = userEvent.setup();
      setup({ 'POST /imports/validate': errorResponse(400, 'TEMPLATE_MISMATCH', 'thiếu cột "Họ tên", "Tên lớp"') });
      await chooseNhapTt(user);
      fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [xlsx()] } });
      await user.click(screen.getByRole('button', { name: 'Kiểm tra tệp' }));
      expect((await screen.findAllByText(/Tệp chưa đúng dạng NHAP TT: thiếu cột/)).length).toBeGreaterThan(0);
    });
  });
});
