import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, referenceHandlers, summary } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, type MockCall } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const page = (data: ReturnType<typeof summary>[], total = data.length, extra: object = {}) => ({ data, total, page: 1, pageSize: 50, ...extra });
const listCalls = (calls: MockCall[]) => calls.filter((c) => c.method === 'GET' && c.path === '/employees');
const lastList = (calls: MockCall[]) => listCalls(calls).at(-1)?.query ?? {};

function setup(extra: Record<string, Parameters<typeof mockApi>[0][string]> = {}) {
  return mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /employees': jsonResponse(200, page([summary(), summary({ id: 2, staffCode: 'CB002', fullName: 'Trần Văn Bình', gender: 'MALE', status: 'LEFT' })], 120)),
    ...extra,
  });
}

describe('trang danh sách nhân sự', () => {
  it('hiện bảng với Mã CBVC là cột đầu, mặc định lọc đang làm việc', async () => {
    const { calls } = setup();
    renderApp('/employees');

    const table = await screen.findByRole('table', { name: 'Danh sách nhân sự' });
    const headers = within(table).getAllByRole('columnheader');
    expect(headers[0]).toHaveTextContent('Mã CBVC');
    expect(await within(table).findByText('CB001')).toBeInTheDocument();
    expect(within(table).getByText('Trần Văn Bình')).toBeInTheDocument();
    expect(screen.getByText('120 nhân sự')).toBeInTheDocument();
    expect(screen.getByText(/Hiển thị 1–50 \/ 120/)).toBeInTheDocument();
    expect(lastList(calls).status).toBeUndefined(); // mặc định của backend là WORKING, không đưa lên URL
    expect(screen.getByLabelText('Trạng thái')).toHaveValue('WORKING');
  });

  it('bộ lọc đồng bộ URL: đọc từ URL, đổi lọc gửi tham số và về trang 1', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    const { router } = renderApp('/employees?gender=MALE&page=3');

    await waitFor(() => expect(lastList(calls)).toMatchObject({ gender: 'MALE', page: '3' }));
    expect(screen.getByLabelText('Giới tính')).toHaveValue('MALE');

    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'ALL');
    await waitFor(() => expect(lastList(calls)).toMatchObject({ gender: 'MALE', status: 'ALL' }));
    expect(lastList(calls).page).toBeUndefined();
    expect(router.state.location.search).toContain('status=ALL');
    expect(router.state.location.search).not.toContain('page=');

    await router.navigate(-1);
    await waitFor(() => expect(screen.getByLabelText('Trạng thái')).toHaveValue('WORKING'));
  });

  it('ô tìm có debounce 300 ms rồi gửi q', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/employees');
    await screen.findByText('CB001');
    const before = listCalls(calls).length;

    await user.type(screen.getByLabelText('Tìm kiếm'), 'anh');
    expect(listCalls(calls)).toHaveLength(before);
    await waitFor(() => expect(lastList(calls).q).toBe('anh'));
  });

  it('khoa/phòng chỉ chọn được sau khi chọn đơn vị, đổi đơn vị xóa khoa/phòng', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/employees?unitId=1&departmentId=1');
    await screen.findByText('CB001');
    expect(calls.some((c) => c.path === '/departments' && c.query.unitId === '1')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Xóa lựa chọn Đơn vị' }));
    await waitFor(() => expect(lastList(calls).departmentId).toBeUndefined());
    expect(screen.getByRole('combobox', { name: 'Khoa/phòng' })).toBeDisabled();
  });

  it('tuổi từ > tuổi đến báo lỗi và không gửi lên backend', async () => {
    const { calls } = setup();
    renderApp('/employees?ageFrom=50&ageTo=30');
    expect(await screen.findByText('Tuổi từ phải ≤ tuổi đến')).toBeInTheDocument();
    await waitFor(() => expect(listCalls(calls).length).toBeGreaterThan(0));
    expect(lastList(calls).ageFrom).toBeUndefined();
    expect(lastList(calls).ageTo).toBeUndefined();
  });

  it('lọc theo chức năng: chọn chức năng → trường filterable → chip và tham số ff.<id>', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    const { router } = renderApp('/employees');
    await screen.findByText('CB001');

    await user.click(await screen.findByRole('button', { name: 'Lọc theo chức năng' }));
    await user.click(screen.getByRole('combobox', { name: 'Chức năng' }));
    await user.click(screen.getByRole('option', { name: 'Khen thưởng' }));
    await user.click(screen.getByRole('combobox', { name: 'Trường' }));
    expect(within(screen.getByRole('listbox', { name: 'Trường' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['Hình thức', 'Năm']);
    await user.click(screen.getByRole('option', { name: 'Hình thức' }));
    await user.click(screen.getByRole('combobox', { name: 'Giá trị' }));
    await user.click(screen.getByRole('option', { name: /Bằng khen/ }));
    await user.click(screen.getByRole('button', { name: 'Thêm điều kiện' }));

    expect(await screen.findByText('Khen thưởng › Hình thức: Bằng khen')).toBeInTheDocument();
    await waitFor(() => expect(lastList(calls)['ff.10']).toBe('50'));

    await user.click(screen.getByRole('button', { name: /Bỏ điều kiện/ }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('trường không filterable không xuất hiện; chức năng không có trường lọc hiện gợi ý', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Lọc theo chức năng' }));
    await user.click(screen.getByRole('combobox', { name: 'Chức năng' }));
    await user.click(screen.getByRole('option', { name: 'Ghi chú khác' }));
    expect(screen.getByText('Chưa có trường nào cho phép lọc')).toBeInTheDocument();
  });

  it('phân trang: bấm trang 2 gửi page=2 và đổi cỡ trang về trang 1', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/employees');
    await screen.findByText('CB001');

    await user.click(screen.getByRole('button', { name: 'Trang 2' }));
    await waitFor(() => expect(lastList(calls).page).toBe('2'));
    await user.selectOptions(screen.getByLabelText('Mỗi trang'), '100');
    await waitFor(() => expect(lastList(calls)).toMatchObject({ pageSize: '100' }));
    expect(lastList(calls).page).toBeUndefined();
  });

  it('bấm hàng mở hồ sơ, bấm Sửa mở form sửa', async () => {
    setup();
    const user = userEvent.setup();
    const { router } = renderApp('/employees');
    await user.click(await screen.findByRole('link', { name: 'Sửa hồ sơ CB001' }));
    expect(router.state.location.pathname).toBe('/employees/1/edit');
  });

  it('rỗng chưa lọc: gợi ý thêm/nhập; rỗng đang lọc: nút Xóa bộ lọc đặt lại', async () => {
    const { calls } = setup({ 'GET /employees': jsonResponse(200, page([], 0)) });
    const user = userEvent.setup();
    const first = renderApp('/employees');
    expect(await screen.findByText('Chưa có nhân sự nào')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Thêm nhân sự' })).toHaveLength(2);
    first.unmount();

    renderApp('/employees?q=zzz&gender=MALE');
    expect(await screen.findByText('Không tìm thấy nhân sự phù hợp')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Xóa bộ lọc' })[0]);
    await waitFor(() => expect(lastList(calls)).toEqual({}));
  });

  it('lỗi tải hiện khối lỗi + Thử lại', async () => {
    let fail = true;
    setup({ 'GET /employees': () => (fail ? errorResponse(500, 'INTERNAL', 'Máy chủ lỗi') : jsonResponse(200, page([summary()]))) });
    const user = userEvent.setup();
    renderApp('/employees');
    expect(await screen.findByText(/Không tải được danh sách nhân sự/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('CB001')).toBeInTheDocument();
  });
});

describe('xuất Excel', () => {
  const xlsx = () =>
    new Response('xlsx', {
      status: 200,
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="x.xlsx"; filename*=UTF-8\'\'danh-sach-nhan-su-20261203.xlsx' },
    });

  it('tải theo bộ lọc hiện tại + chức năng đã chọn bằng fetch → blob', async () => {
    const { calls } = setup({ 'GET /employees/export': xlsx });
    const createUrl = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const user = userEvent.setup();
    renderApp('/employees?gender=MALE&page=2');
    await screen.findByText('CB001');

    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xuất Excel' });
    expect(within(dialog).getByText('Xuất danh sách đang lọc (120 nhân sự)')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Khen thưởng' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tải về' }));

    await waitFor(() => expect(click).toHaveBeenCalled());
    const exportCall = calls.find((c) => c.path === '/employees/export');
    expect(exportCall?.query).toMatchObject({ gender: 'MALE', functions: '1' });
    expect(exportCall?.query.page).toBeUndefined();
    expect(createUrl).toHaveBeenCalled();
    click.mockRestore();
  });

  it('quá 5.000 nhân sự chặn phía client; lỗi 400 của backend hiện trong hộp', async () => {
    setup({ 'GET /employees': jsonResponse(200, page([summary()], 6000)) });
    const user = userEvent.setup();
    renderApp('/employees');
    await screen.findByText('CB001');
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xuất Excel' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Vui lòng thu hẹp bộ lọc');
    expect(within(dialog).getByRole('button', { name: 'Tải về' })).toBeDisabled();
  });

  it('hiện lỗi 400 từ backend và không đóng hộp', async () => {
    setup({ 'GET /employees/export': errorResponse(400, 'VALIDATION_ERROR', 'Có 5001 nhân sự, vượt giới hạn 5000. Vui lòng thu hẹp bộ lọc') });
    const user = userEvent.setup();
    renderApp('/employees');
    await screen.findByText('CB001');
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xuất Excel' });
    await user.click(within(dialog).getByRole('button', { name: 'Tải về' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('thu hẹp bộ lọc');
  });

  it('chỉ chọn được tối đa 5 chức năng', async () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ ...referenceHandlersFn(i) }));
    setup({ 'GET /functions': jsonResponse(200, { data: many }) });
    const user = userEvent.setup();
    renderApp('/employees');
    await screen.findByText('CB001');
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xuất Excel' });
    for (let i = 0; i < 5; i += 1) await user.click(within(dialog).getByRole('checkbox', { name: `Chức năng ${i}` }));
    expect(within(dialog).getByRole('checkbox', { name: 'Chức năng 5' })).toBeDisabled();
  });
});

const referenceHandlersFn = (i: number) => ({ id: 100 + i, code: `cn${i}`, name: `Chức năng ${i}`, description: null, sortOrder: i, isActive: true, fields: [], catalogs: [] });
