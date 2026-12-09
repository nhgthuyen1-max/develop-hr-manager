import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { linkConfig, targetFunctions } from '../../../test/trainingFixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';
import { failedCoursesOf } from './TrainingLinksPage';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const setup = (extra: Handlers = {}, config = linkConfig({ CHUYEN_MON: { linkedCount: 128 } })) =>
  mockApi({
    ...layoutHandlers(),
    'GET /functions': jsonResponse(200, { data: targetFunctions() }),
    'GET /training/link-config': jsonResponse(200, { data: config }),
    ...extra,
  });

const cardOf = (name: string) => screen.findByRole('region', { name });
const selectOf = (card: HTMLElement, label: string) => within(card).getByRole('combobox', { name: `Trường đích cho ${label}` });
/** Chọn một trường đích theo khóa; đợi `GET /functions` nạp xong danh sách lựa chọn. */
async function choose(user: ReturnType<typeof userEvent.setup>, card: HTMLElement, label: string, key: string) {
  const select = selectOf(card, label);
  await waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
  await user.selectOptions(select, key);
}
const unlinked = linkConfig();

describe('trang Liên kết đào tạo', () => {
  it('3 thẻ theo thứ tự API, Badge + số bản ghi liên kết, nơi nhận chỉ đọc, ánh xạ mặc định', async () => {
    setup();
    renderApp('/admin/training-links');
    const card = await cardOf('Đào tạo chuyên môn');
    expect(within(screen.getByRole('main')).getAllByRole('region').map((r) => r.getAttribute('aria-labelledby') && r.querySelector('h2')?.textContent)).toEqual(['Đào tạo chuyên môn', 'Lý luận chính trị', 'Chứng chỉ quản lý']);
    expect(within(card).getByText('Sẵn sàng')).toBeInTheDocument();
    expect(within(card).getByText('128 bản ghi liên kết')).toBeInTheDocument();
    expect(within(card).getByText('Trình độ chuyên môn')).toBeInTheDocument();
    expect(within(card).getByText('Loại bằng')).toBeInTheDocument();
    expect(selectOf(card, 'Tên trường')).toHaveValue('noi_dao_tao');
    expect(within(card).getAllByText('Mặc định').length).toBe(2);
    expect(screen.getByText(/không đổi tên khi đang nhận dữ liệu/)).toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('cổng ghi đang đóng (đang nhập): nút Lưu ánh xạ bị tắt kèm lý do', async () => {
    const user = userEvent.setup();
    setup({ 'GET /system/status': jsonResponse(200, { writeGate: 'IMPORTING', importedBy: 'Lê Thị C' }) });
    renderApp('/admin/training-links');
    const card = await cardOf('Đào tạo chuyên môn');
    await choose(user, card, 'Tên lớp', 'chuyen_nganh');
    const save = within(card).getByRole('button', { name: 'Lưu ánh xạ' });
    await waitFor(() => expect(save).toBeDisabled());
    expect(save).toHaveAttribute('title', expect.stringContaining('tạm dừng ghi'));
  });

  it('NO_TARGET: Callout lý do + liên kết, không có bảng ánh xạ', async () => {
    setup({}, linkConfig({ CHUNG_CHI_QUAN_LY: { status: 'NO_TARGET', target: null, reason: 'Chưa cấu hình nguồn chứng chỉ' } }));
    renderApp('/admin/training-links');
    const card = await cardOf('Chứng chỉ quản lý');
    expect(within(card).getByText('Chưa có nơi nhận')).toBeInTheDocument();
    expect(within(card).getByText(/Chưa cấu hình nguồn chứng chỉ/)).toBeInTheDocument();
    expect(within(card).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Mở Nguồn dữ liệu tiêu chí' })).toHaveAttribute('href', '/admin/criteria-sources');
  });

  it('sửa ánh xạ: cảnh báo đồng bộ, xác nhận khi linkedCount > 0, PUT đủ 5 khóa, toast kết quả', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PUT /training/link-config/CHUYEN_MON': jsonResponse(200, { resynced: 120, unchanged: 8 }) });
    renderApp('/admin/training-links');
    const card = await cardOf('Đào tạo chuyên môn');
    const save = within(card).getByRole('button', { name: 'Lưu ánh xạ' });
    expect(save).toBeDisabled();
    await choose(user, card, 'Tên lớp', 'chuyen_nganh');
    expect(within(card).getByText(/Lưu sẽ đồng bộ lại 128 bản ghi trong "Trình độ chuyên môn"/)).toBeInTheDocument();
    await user.click(save);
    const dialog = await screen.findByRole('alertdialog', { name: 'Lưu ánh xạ cho "Đào tạo chuyên môn"?' });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu và đồng bộ lại' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      fieldMap: { CLASS_NAME: 'chuyen_nganh', START_DATE: null, END_DATE: null, END_YEAR: 'nam_tot_nghiep', SCHOOL: 'noi_dao_tao' },
    }));
    expect(await screen.findByText('Đã lưu ánh xạ. Đã cập nhật 120 bản ghi, 8 bản ghi không đổi.')).toBeInTheDocument();
  });

  it('linkedCount = 0: lưu ngay không hỏi; Hoàn tác trả về giá trị đã lưu', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PUT /training/link-config/CHUYEN_MON': jsonResponse(200, { resynced: 0, unchanged: 0 }) }, unlinked);
    renderApp('/admin/training-links');
    const card = await cardOf('Đào tạo chuyên môn');
    await choose(user, card, 'Tên lớp', 'chuyen_nganh');
    await user.click(within(card).getByRole('button', { name: 'Hoàn tác thay đổi' }));
    expect(selectOf(card, 'Tên lớp')).toHaveValue('');
    expect(within(card).queryByRole('button', { name: 'Hoàn tác thay đổi' })).not.toBeInTheDocument();
    await choose(user, card, 'Tên lớp', 'chuyen_nganh');
    await user.click(within(card).getByRole('button', { name: 'Lưu ánh xạ' }));
    expect(await screen.findByText('Đã lưu ánh xạ. Đã cập nhật 0 bản ghi, 0 bản ghi không đổi.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
  });

  it('409 TRAINING_RESYNC_FAILED: giữ lựa chọn, hiện lớp lỗi + Mở lớp', async () => {
    const user = userEvent.setup();
    setup({
      'PUT /training/link-config/CHUYEN_MON': jsonResponse(409, {
        error: {
          code: 'TRAINING_RESYNC_FAILED',
          message: 'Không đồng bộ lại được lớp "Cao học" của Mã CBVC NV001: lỗi. Cấu hình chưa được lưu.',
          details: { courseId: 5, staffCode: 'NV001', className: 'Cao học', errors: { chuyen_nganh: 'Bắt buộc' } },
        },
      }),
    });
    renderApp('/admin/training-links');
    const card = await cardOf('Đào tạo chuyên môn');
    await choose(user, card, 'Tên lớp', 'chuyen_nganh');
    await user.click(within(card).getByRole('button', { name: 'Lưu ánh xạ' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Lưu và đồng bộ lại' }));
    const alert = await within(card).findByRole('alert');
    expect(alert).toHaveTextContent('Chưa lưu được — không có gì bị thay đổi');
    expect(within(alert).getByRole('link', { name: 'Mở lớp' })).toHaveAttribute('href', '/training?course=5');
    expect(selectOf(card, 'Tên lớp')).toHaveValue('chuyen_nganh');
  });

  it('400 theo fieldMap.<KEY>: lỗi hiện ngay dưới ô tương ứng', async () => {
    const user = userEvent.setup();
    setup({ 'PUT /training/link-config/CHUYEN_MON': errorResponse(400, 'VALIDATION_ERROR', 'sai', { 'fieldMap.SCHOOL': 'Trường đích phải là trường văn bản' }) }, unlinked);
    renderApp('/admin/training-links');
    const card = await cardOf('Đào tạo chuyên môn');
    await choose(user, card, 'Tên lớp', 'chuyen_nganh');
    await user.click(within(card).getByRole('button', { name: 'Lưu ánh xạ' }));
    expect(await within(card).findByText('Trường đích phải là trường văn bản')).toBeInTheDocument();
  });

  it('USER vào trang bị chuyển sang /403', async () => {
    setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    const { router } = renderApp('/admin/training-links');
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'));
  });
});

describe('failedCoursesOf', () => {
  it('nhận 1 lớp hoặc mảng lớp', () => {
    expect(failedCoursesOf({ courseId: 1, staffCode: 'A', className: 'L', errors: { x: 'lỗi' } })).toEqual([{ courseId: 1, staffCode: 'A', className: 'L', errors: 'lỗi' }]);
    expect(failedCoursesOf([{ courseId: 1 }, { courseId: 2 }])).toHaveLength(2);
    expect(failedCoursesOf(undefined)).toEqual([]);
  });
});
