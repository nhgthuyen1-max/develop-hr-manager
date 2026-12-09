import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecordDto } from '../../../api/records';
import { detail, layoutHandlers, referenceHandlers, sampleFunctions } from '../../../test/fixtures';
import { course, linkConfig, targetFunctions, typeLookup } from '../../../test/trainingFixtures';
import { jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const NOTICE = 'Mục này chỉ để xem. Muốn thêm hoặc sửa, vào Đào tạo, bồi dưỡng.';

const record = (id: number, data: Record<string, unknown>, trainingCourseId: number | null): RecordDto => ({
  id, functionId: 30, employeeId: 1, staffCode: 'CB001', data, trainingCourseId, version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
});

const records = [
  record(90, { chuyen_nganh: 'QL bệnh viện', loai_bang: 601, nam_tot_nghiep: 2024 }, 5),
  record(91, { chuyen_nganh: 'Y đa khoa', loai_bang: 602, nam_tot_nghiep: 2012 }, null),
];

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /functions': jsonResponse(200, { data: [...(sampleFunctions as object[]), ...targetFunctions()] }),
    'GET /employees/1': jsonResponse(200, detail()),
    'GET /employees/1/records': jsonResponse(200, { data: records }),
    'GET /employees/1/training-courses': jsonResponse(200, { data: [course({ employeeId: 1 })] }),
    'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
    'GET /training/link-config': jsonResponse(200, { data: linkConfig() }),
    'GET /training-courses/5': jsonResponse(200, course({ employeeId: 1 })),
    ...extra,
  });

describe('tab "Đào tạo, bồi dưỡng" trong hồ sơ', () => {
  it('hiện số lớp, bảng lớp, tổng kinh phí và mở Drawer thêm lớp với nhân sự khóa', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: 'Đào tạo, bồi dưỡng (1)' }));
    const table = await screen.findByRole('table', { name: /Lớp đào tạo, bồi dưỡng của/ });
    expect(within(table).getByText('Cao học Quản lý bệnh viện')).toBeInTheDocument();
    expect(screen.getByText('Tổng kinh phí: 45.000.000 VND')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Thêm lớp' })[0]);
    const dialog = await screen.findByRole('dialog', { name: /Thêm lớp đào tạo, bồi dưỡng/ });
    expect(within(dialog).getByDisplayValue(/CB001/)).toBeInTheDocument();
  });

  it('chưa có lớp: trạng thái rỗng kèm nút Thêm lớp; xem hồ sơ vẫn có tab', async () => {
    setup({ 'GET /employees/1/training-courses': jsonResponse(200, { data: [] }) });
    const user = userEvent.setup();
    renderApp('/employees/1');
    await user.click(await screen.findByRole('tab', { name: 'Đào tạo, bồi dưỡng (0)' }));
    expect(await screen.findByText('Chưa có lớp đào tạo, bồi dưỡng nào')).toBeInTheDocument();
  });
});

describe('3 tab bằng cấp chỉ để xem', () => {
  it('luôn có dòng nhắc, không có nút Thêm bản ghi; dòng liên kết không Sửa/Xóa, dòng nhập tay vẫn Sửa', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Trình độ chuyên môn/ }));
    expect(await screen.findByText(NOTICE, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm bản ghi' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm tại Đào tạo, bồi dưỡng' })).toBeInTheDocument();
    expect(await screen.findByText('Từ lớp đào tạo')).toBeInTheDocument();
    expect(screen.getByText('Nhập tay (dữ liệu cũ)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa bản ghi Trình độ chuyên môn #90' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa bản ghi Trình độ chuyên môn #90' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sửa bản ghi Trình độ chuyên môn #91' })).toBeInTheDocument();
  });

  it('Thêm tại Đào tạo, bồi dưỡng mở Drawer chọn sẵn loại hình của tab', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Trình độ chuyên môn/ }));
    await user.click(await screen.findByRole('button', { name: 'Thêm tại Đào tạo, bồi dưỡng' }));
    const dialog = await screen.findByRole('dialog', { name: /Thêm lớp đào tạo, bồi dưỡng/ });
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Loại hình' })).toHaveValue('Đào tạo chuyên môn'));
  });

  it('Mở lớp đào tạo mở Drawer sửa lớp liên kết', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Trình độ chuyên môn/ }));
    await user.click(await screen.findByRole('button', { name: /^Mở lớp đào tạo/ }));
    await screen.findByRole('dialog', { name: /Sửa lớp đào tạo, bồi dưỡng/ });
    expect(calls.some((c) => c.path === '/training-courses/5')).toBe(true);
  });

  it('Đính kèm tệp: PATCH giữ nguyên các trường khác của bản ghi', async () => {
    const { calls } = setup({ 'PATCH /employees/1/records/90': () => jsonResponse(200, records[0]) });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Trình độ chuyên môn/ }));
    await user.click(await screen.findByRole('button', { name: 'Đính kèm tệp' }));
    const dialog = await screen.findByRole('dialog', { name: /Đính kèm tệp/ });
    expect(within(dialog).getByText('Các trường khác lấy từ lớp đào tạo, sửa ở đó.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ data: records[0].data, version: 1 }));
  });

  it('xem hồ sơ (chỉ đọc): có dòng nhắc, không có nút Đính kèm tệp', async () => {
    setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    const user = userEvent.setup();
    renderApp('/employees/1');
    await user.click(await screen.findByRole('tab', { name: /^Trình độ chuyên môn/ }));
    expect(await screen.findByText(NOTICE, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đính kèm tệp' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sửa bản ghi/ })).not.toBeInTheDocument();
  });
});
