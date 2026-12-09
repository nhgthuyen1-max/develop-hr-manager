import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MissingFieldCatalog, MissingInfoRow } from '../../api/missingInfo';
import { layoutHandlers, referenceHandlers } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const catalog: MissingFieldCatalog = {
  general: [
    { key: 'emp.email', label: 'Email', group: 'general' },
    { key: 'emp.phone', label: 'Điện thoại', group: 'general' },
  ],
  photo: [{ key: 'photo', label: 'Ảnh', group: 'photo' }],
  functions: [
    {
      functionId: 7,
      name: 'Quá trình công tác',
      items: [
        { key: 'fn.7', label: 'Chưa có bản ghi', group: 'functions' },
        { key: 'ff.70', label: 'Đơn vị công tác', group: 'functions' },
      ],
    },
  ],
  training: [],
};

const row = (id: number, code: string, name: string, missing: string[], extra: Partial<MissingInfoRow> = {}): MissingInfoRow => ({
  id, staffCode: code, fullName: name, status: 'WORKING',
  unit: { id: 1, name: 'Bệnh viện A' }, department: { id: 1, name: 'Khoa Nội' }, missing, missingCount: missing.length, ...extra,
});

const page = (data: MissingInfoRow[], total = data.length) => ({ data, total, page: 1, pageSize: 50 });

const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /missing-info/fields': jsonResponse(200, catalog),
    ...extra,
  });

const URL_WITH_FIELDS = '/employees/missing-info?fields=emp.email,ff.70';

describe('trang rà soát thông tin còn thiếu', () => {
  it('route /employees/missing-info không bị /employees/:id bắt nhầm', async () => {
    const { calls } = setup();
    renderApp('/employees/missing-info');
    expect(await screen.findByRole('heading', { name: 'Rà soát thông tin còn thiếu' })).toBeInTheDocument();
    expect(calls.some((call) => call.path.startsWith('/employees/'))).toBe(false);
  });

  it('chưa chọn: hướng dẫn, [Xuất Excel] tắt, không gọi API rà soát; bấm Rà soát báo lỗi', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    const { container } = renderApp('/employees/missing-info');
    expect(await screen.findByText('Chọn các trường cần kiểm tra')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Rà soát' }));
    expect(await screen.findByText('Hãy chọn ít nhất 1 trường')).toBeInTheDocument();
    expect(calls.some((call) => call.path === '/missing-info')).toBe(false);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('chọn trường (có nhóm) rồi Rà soát: gọi API, URL giữ thứ tự chọn, bảng + tóm tắt', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /missing-info': jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['emp.email', 'ff.70'])], 37)) });
    const { router } = renderApp('/employees/missing-info');
    const picker = await screen.findByRole('combobox', { name: /Trường cần rà soát/ });
    await user.click(picker);
    expect(screen.getByText('Chức năng › Quá trình công tác')).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Quá trình công tác › Đơn vị công tác' }));
    await user.click(screen.getByRole('option', { name: 'Email' }));
    await user.click(screen.getByRole('button', { name: 'Rà soát' }));

    expect(await screen.findByText('37 người còn thiếu thông tin · đã kiểm tra 2 trường')).toBeInTheDocument();
    expect(router.state.location.search).toContain('fields=ff.70%2Cemp.email');
    const call = calls.find((c) => c.path === '/missing-info');
    expect(call?.query.fields).toBe('ff.70,emp.email');
    const table = screen.getByRole('table', { name: 'Danh sách nhân sự còn thiếu thông tin' });
    expect(within(table).getByText('Trần Văn B')).toBeInTheDocument();
    expect(within(table).getByText('Quá trình công tác › Đơn vị công tác')).toBeInTheDocument();
    expect(within(table).getByLabelText('Thiếu 2 trong 2 trường đã chọn')).toBeInTheDocument();
  });

  it('vào bằng URL có fields: tự chạy; bấm hàng mở hồ sơ đúng tab chức năng của khóa thiếu đầu tiên', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'GET /missing-info': jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['ff.70', 'emp.email']), row(4, 'NV004', 'Lê Thị C', ['photo'], { status: 'LEFT' })])),
    });
    const { router } = renderApp(`${URL_WITH_FIELDS}&includeLeft=true&unitId=1`);
    expect(await screen.findByText('NV003')).toBeInTheDocument();
    const call = calls.find((c) => c.path === '/missing-info');
    expect(call?.query).toMatchObject({ fields: 'emp.email,ff.70', includeLeft: 'true', unitId: '1' });
    expect(screen.getByText('Đã nghỉ việc')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bổ sung hồ sơ NV004' })).toHaveAttribute('href', '/employees/4/edit');
    expect(screen.getByRole('link', { name: 'Bổ sung hồ sơ NV003' })).toHaveAttribute('href', '/employees/3/edit?tab=fn-7');
    await user.click(screen.getByText('Trần Văn B'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/employees/3/edit'));
    expect(router.state.location.search).toBe('?tab=fn-7');
  });

  it('nhiều trường thiếu: hiện 4 nhãn + "+N trường khác" bấm xổ hết', async () => {
    const user = userEvent.setup();
    setup({ 'GET /missing-info': jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['emp.email', 'emp.phone', 'photo', 'fn.7', 'ff.70'])])) });
    renderApp('/employees/missing-info?fields=emp.email,emp.phone,photo,fn.7,ff.70');
    const more = await screen.findByRole('button', { name: '+1 trường khác' });
    const table = screen.getByRole('table', { name: 'Danh sách nhân sự còn thiếu thông tin' });
    expect(within(table).queryByText('Quá trình công tác › Đơn vị công tác')).not.toBeInTheDocument();
    await user.click(more);
    expect(within(table).getByText('Quá trình công tác › Đơn vị công tác')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thu gọn' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('rỗng: "Không ai thiếu các trường đã chọn", Xuất Excel tắt', async () => {
    setup({ 'GET /missing-info': jsonResponse(200, page([])) });
    renderApp(URL_WITH_FIELDS);
    expect(await screen.findByText('Không ai thiếu các trường đã chọn')).toBeInTheDocument();
    expect(screen.getByText('Đã kiểm tra 2 trường với bộ lọc hiện tại.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('đang tải: bảng skeleton có chữ ẩn "Đang tải dữ liệu…"', async () => {
    setup({ 'GET /missing-info': () => new Promise<Response>(() => undefined) });
    renderApp(URL_WITH_FIELDS);
    expect(await screen.findByText('Đang tải dữ liệu…')).toBeInTheDocument();
  });

  it('lỗi máy chủ: ErrorState có Thử lại, giữ lựa chọn', async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ 'GET /missing-info': () => (fail ? errorResponse(500, 'INTERNAL', 'Hệ thống gặp lỗi') : jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['photo'])]))) });
    renderApp(URL_WITH_FIELDS);
    expect(await screen.findByText('Không tải được kết quả rà soát.')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('NV003')).toBeInTheDocument();
  });

  it('lỗi 400 (khóa không hợp lệ): hiện thông báo của máy chủ trong thẻ điều kiện', async () => {
    setup({ 'GET /missing-info': errorResponse(400, 'VALIDATION_ERROR', 'Chỉ rà soát tối đa 30 trường mỗi lần. Hãy bỏ bớt trường.') });
    renderApp(URL_WITH_FIELDS);
    expect(await screen.findByText('Chỉ rà soát tối đa 30 trường mỗi lần. Hãy bỏ bớt trường.')).toBeInTheDocument();
  });

  it('lỗi tải danh sách trường: Callout + Thử lại, Rà soát bị tắt', async () => {
    setup({ 'GET /missing-info/fields': errorResponse(500, 'INTERNAL', 'Lỗi') });
    renderApp('/employees/missing-info');
    expect(await screen.findByText('Không tải được danh sách trường.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rà soát' })).toBeDisabled();
  });

  it('khóa lạ trên URL bị bỏ trước khi gọi API, có thông báo', async () => {
    const { calls } = setup({ 'GET /missing-info': jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['emp.email'])])) });
    renderApp('/employees/missing-info?fields=emp.email,ff.999');
    expect(await screen.findByText('Đã bỏ 1 trường không còn tồn tại: ff.999.')).toBeInTheDocument();
    expect(await screen.findByText('NV003')).toBeInTheDocument();
    const listCalls = calls.filter((c) => c.path === '/missing-info');
    expect(listCalls.every((c) => c.query.fields === 'emp.email')).toBe(true);
  });

  it('đổi bản nháp sau khi có kết quả: nhắc bấm Rà soát, không tự chạy lại', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'GET /missing-info': jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['emp.email'])])) });
    renderApp('/employees/missing-info?fields=emp.email');
    await screen.findByText('NV003');
    const before = calls.filter((c) => c.path === '/missing-info').length;
    await user.click(screen.getByRole('checkbox', { name: 'Gồm cả người đã nghỉ việc' }));
    expect(await screen.findByText('Điều kiện đã đổi — bấm Rà soát để cập nhật.')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/missing-info').length).toBe(before);
  });

  it('Xuất Excel dùng điều kiện đã áp dụng (không có page) và tải tệp', async () => {
    const user = userEvent.setup();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const { calls } = setup({
      'GET /missing-info': jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['emp.email'])])),
      'GET /missing-info/export': new Response('xlsx', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="ra-soat-thong-tin-thieu-20261209.xlsx"' } }),
    });
    renderApp('/employees/missing-info?fields=emp.email&q=Tran');
    await screen.findByText('NV003');
    const button = screen.getByRole('button', { name: 'Xuất Excel' });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    await user.click(button);
    expect(await screen.findByText('Đã tải tệp ra-soat-thong-tin-thieu-20261209.xlsx')).toBeInTheDocument();
    const exportCall = calls.find((c) => c.path === '/missing-info/export');
    expect(exportCall?.query).toEqual({ fields: 'emp.email', q: 'Tran' });
  });

  it('hơn 5.000 người: tắt Xuất Excel kèm giải thích', async () => {
    setup({ 'GET /missing-info': jsonResponse(200, page([row(3, 'NV003', 'Trần Văn B', ['emp.email'])], 5001)) });
    renderApp('/employees/missing-info?fields=emp.email');
    expect(await screen.findByText('Có hơn 5.000 người — hãy thu hẹp bộ lọc để xuất Excel.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('USER (không phải admin) vào được trang', async () => {
    setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/employees/missing-info');
    expect(await screen.findByRole('heading', { name: 'Rà soát thông tin còn thiếu' })).toBeInTheDocument();
  });
});
