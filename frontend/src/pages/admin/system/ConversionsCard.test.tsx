import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const conversion = (status: string, details: Record<string, unknown>) => ({
  name: 'QTCT_CHUC_VU_V1', status, details, createdAt: '2026-12-04T01:15:00.000Z', updatedAt: '2026-12-04T01:15:00.000Z',
});
const pendingPage = (total: number) => jsonResponse(200, { data: [], total, page: 1, pageSize: 1 });

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /system/status': jsonResponse(200, { writeGate: 'OPEN' }),
    'GET /system/backups': jsonResponse(200, { data: [] }),
    'GET /planning/work-history/pending': pendingPage(0),
    ...extra,
  });

const card = () => screen.findByRole('region', { name: 'Chuyển đổi dữ liệu' });

describe('thẻ Chuyển đổi dữ liệu ở /admin/system', () => {
  it('DONE: chip "Đã chuyển đổi", chi tiết gập có nhãn tiếng Việt, liên kết sang Chuẩn hóa khi còn chuỗi chờ', async () => {
    const user = userEvent.setup();
    setup({
      'GET /planning/conversions': jsonResponse(200, { data: [conversion('DONE', { total: 40, matched: 25, assignedNone: 3, pending: 12, legacyFieldKey: 'chuc_vu_ghi_cu' })] }),
      'GET /planning/work-history/pending': pendingPage(12),
    });
    renderApp('/admin/system');
    const region = await card();
    expect(await within(region).findByText('Đã chuyển đổi')).toBeInTheDocument();
    expect(within(region).getByText('Quá trình công tác: chọn chức vụ từ danh mục')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Xem chi tiết QTCT_CHUC_VU_V1' }));
    expect(within(region).getByText('Khớp chức vụ').nextSibling).toHaveTextContent('25');
    expect(within(region).getByText('Còn chờ chuẩn hóa').nextSibling).toHaveTextContent('12');
    expect(within(region).getByText('chuc_vu_ghi_cu')).toBeInTheDocument();
    expect(await within(region).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ })).toHaveAttribute('href', '/planning/pending');
    expect(within(region).getByText(/Còn 12 chuỗi chức vụ cũ chờ chuẩn hóa/)).toBeInTheDocument();
  });

  it('DONE nhưng 0 chuỗi chờ: không hiện liên kết chuẩn hóa', async () => {
    const { calls } = setup({ 'GET /planning/conversions': jsonResponse(200, { data: [conversion('DONE', { total: 4, matched: 4, assignedNone: 0, pending: 0 })] }) });
    renderApp('/admin/system');
    const region = await card();
    await within(region).findByText('Đã chuyển đổi');
    await waitFor(() => expect(calls.some((c) => c.path === '/planning/work-history/pending')).toBe(true));
    expect(within(region).queryByRole('link')).not.toBeInTheDocument();
  });

  it('SKIPPED: chip vàng, nêu nguyên lý do và hướng dẫn cấu hình nguồn', async () => {
    setup({ 'GET /planning/conversions': jsonResponse(200, { data: [conversion('SKIPPED', { reason: 'Trường chuc_vu có kiểu "catalog"' })] }) });
    renderApp('/admin/system');
    const region = await card();
    expect(await within(region).findByText('Đã bỏ qua')).toBeInTheDocument();
    expect(within(region).getByText(/Trường chuc_vu có kiểu "catalog"/)).toBeInTheDocument();
    expect(within(region).getByText(/Chưa cấu hình nguồn kinh nghiệm/)).toBeInTheDocument();
  });

  it('FAILED: role=alert, dữ liệu cũ không bị đổi, hãy báo IT', async () => {
    setup({ 'GET /planning/conversions': jsonResponse(200, { data: [conversion('FAILED', { reason: 'boom' })] }) });
    renderApp('/admin/system');
    const region = await card();
    expect(await within(region).findByText('Lỗi')).toBeInTheDocument();
    expect(within(region).getByRole('alert')).toHaveTextContent('dữ liệu cũ không bị đổi');
  });

  it('NOT_NEEDED, rỗng và lỗi tải (có Thử lại)', async () => {
    setup({ 'GET /planning/conversions': jsonResponse(200, { data: [conversion('NOT_NEEDED', { reason: 'x' })] }) });
    const first = renderApp('/admin/system');
    expect(await within(await card()).findByText('Không cần')).toBeInTheDocument();
    expect(screen.getByText('Cài mới, trường đã đúng kiểu.')).toBeInTheDocument();
    first.unmount();

    setup({ 'GET /planning/conversions': jsonResponse(200, { data: [] }) });
    const second = renderApp('/admin/system');
    expect(await within(await card()).findByText('Chưa có bản ghi chuyển đổi nào')).toBeInTheDocument();
    second.unmount();

    let fail = true;
    setup({ 'GET /planning/conversions': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') : jsonResponse(200, { data: [] })) });
    renderApp('/admin/system');
    const region = await card();
    const retry = await within(region).findByRole('button', { name: 'Thử lại' });
    fail = false;
    await userEvent.setup().click(retry);
    expect(await within(region).findByText('Chưa có bản ghi chuyển đổi nào')).toBeInTheDocument();
  });

  describe('CATALOG_UNIFY_V1', () => {
    const unify = (status: string, details: Record<string, unknown>) => ({
      name: 'CATALOG_UNIFY_V1', status, details, createdAt: '2026-12-09T01:15:00.000Z', updatedAt: '2026-12-09T01:15:00.000Z',
    });
    const section = async () => within(await screen.findByRole('region', { name: 'Chuyển đổi danh mục' }));

    it('DONE: chip "Đã chuyển", 4 số liệu, cảnh báo mồ côi và danh sách tên bị đổi có liên kết Mở', async () => {
      setup({
        'GET /planning/conversions': jsonResponse(200, {
          data: [unify('DONE', { catalogs: 6, items: 48, fields: 6, records: 1230, orphanValues: 2, renamedCatalogs: [{ code: 'TRINH_DO_CHUYEN_MON_LOAI_BANG', from: 'Loại bằng', to: 'Loại bằng (Trình độ chuyên môn)' }] })],
        }),
      });
      renderApp('/admin/system');
      const area = await section();
      expect(await area.findByText('Đã chuyển')).toBeInTheDocument();
      const stats = area.getByRole('list', { name: 'Số liệu chuyển đổi danh mục' });
      expect(within(stats).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Danh mục6', 'Biểu ghi48', 'Trường6', 'Bản ghi đổi1.230']);
      expect(area.getByText(/2 giá trị không rõ nguồn \(mồ côi\)/)).toBeInTheDocument();
      expect(area.getByText('Danh mục bị đổi tên do trùng (1)')).toBeInTheDocument();
      expect(area.getByText('TRINH_DO_CHUYEN_MON_LOAI_BANG')).toBeInTheDocument();
      expect(area.getByRole('link', { name: 'Mở danh mục Loại bằng (Trình độ chuyên môn)' })).toHaveAttribute('href', '/admin/catalogs?c=TRINH_DO_CHUYEN_MON_LOAI_BANG');
      expect(area.getByRole('link', { name: 'Quản trị › Danh mục' })).toHaveAttribute('href', '/admin/catalogs');
    });

    it('DONE không mồ côi, không đổi tên: không hiện cảnh báo và khối tên bị đổi', async () => {
      setup({ 'GET /planning/conversions': jsonResponse(200, { data: [unify('DONE', { catalogs: 1, items: 2, fields: 0, records: 0, orphanValues: 0, renamedCatalogs: [] })] }) });
      renderApp('/admin/system');
      const area = await section();
      await area.findByText('Đã chuyển');
      expect(area.queryByText(/mồ côi/)).not.toBeInTheDocument();
      expect(area.queryByText(/bị đổi tên do trùng/)).not.toBeInTheDocument();
    });

    it('NOT_NEEDED, chưa chạy và FAILED', async () => {
      setup({ 'GET /planning/conversions': jsonResponse(200, { data: [unify('NOT_NEEDED', { reason: 'Cài mới' })] }) });
      const first = renderApp('/admin/system');
      expect(await (await section()).findByText('Không cần chuyển (cài mới)')).toBeInTheDocument();
      first.unmount();

      setup({ 'GET /planning/conversions': jsonResponse(200, { data: [] }) });
      const second = renderApp('/admin/system');
      expect(await (await section()).findByText('Chưa chạy')).toBeInTheDocument();
      second.unmount();

      setup({ 'GET /planning/conversions': jsonResponse(200, { data: [unify('FAILED', {})] }) });
      renderApp('/admin/system');
      const area = await section();
      expect(await area.findByText('Lỗi — xem hướng dẫn khôi phục')).toBeInTheDocument();
      expect(area.getByRole('alert')).toHaveTextContent('ADMIN-GUIDE');
    });
  });
});

describe('hàng chuyển đổi TRAINING_FROM_RECORDS_V1', () => {
  const trainingRow = (status: string, details: Record<string, unknown>) => ({ ...conversion(status, details), name: 'TRAINING_FROM_RECORDS_V1' });

  it('DONE: Badge "Đã chuyển", Lớp đã tạo, bảng theo loại hình, loại bị bỏ qua, liên kết sang Liên kết đào tạo', async () => {
    setup({
      'GET /planning/conversions': jsonResponse(200, {
        data: [trainingRow('DONE', {
          courses: 8100,
          types: [
            { typeCode: 'CHUYEN_MON', courses: 5200, softDeletedRecords: 12, emptyLevel: 3 },
            { typeCode: 'LY_LUAN_CHINH_TRI', courses: 2900, softDeletedRecords: 0, emptyLevel: 0 },
          ],
          skipped: [{ typeCode: 'CHUNG_CHI_QUAN_LY', reason: 'Không có chức năng "Chứng chỉ quản lý"' }],
        })],
      }),
    });
    renderApp('/admin/system');
    const region = await within(await card()).findByRole('region', { name: 'Chuyển đổi bằng cấp sang đào tạo' });
    expect(within(region).getByText('Đã chuyển')).toBeInTheDocument();
    expect(within(region).getByText('8.100')).toBeInTheDocument();
    const row = within(region).getByRole('rowheader', { name: 'Đào tạo chuyên môn' }).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('5.200');
    expect(within(region).getByText(/Bỏ qua 1 loại hình: Chứng chỉ quản lý — Không có chức năng/)).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: /Liên kết đào tạo/ })).toHaveAttribute('href', '/admin/training-links');
  });

  it('NOT_NEEDED: Badge trung tính kèm lý do', async () => {
    setup({ 'GET /planning/conversions': jsonResponse(200, { data: [trainingRow('NOT_NEEDED', { reason: 'Không có chức năng đích nào' })] }) });
    renderApp('/admin/system');
    const region = await within(await card()).findByRole('region', { name: 'Chuyển đổi bằng cấp sang đào tạo' });
    expect(within(region).getByText('Không cần chuyển')).toBeInTheDocument();
    expect(within(region).getByText('Không có chức năng đích nào')).toBeInTheDocument();
  });
});
