import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FunctionDefinition } from '../../api/functions';
import type { RecordDto } from '../../api/records';
import { detail, layoutHandlers, referenceHandlers, sampleFunctions } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const record = (id: number, data: Record<string, unknown>, version = 1): RecordDto => ({
  id, functionId: 1, employeeId: 1, staffCode: 'CB001', data, version, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
});

const twoRecords = [record(100, { hinh_thuc: 50, nam: 2020 }), record(101, { hinh_thuc: 51, nam: 2018 })];

const setup = (extra: Handlers = {}, functions: FunctionDefinition[] = sampleFunctions) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /functions': jsonResponse(200, { data: functions }),
    'GET /employees/1': jsonResponse(200, detail()),
    'GET /employees/1/records': jsonResponse(200, { data: twoRecords }),
    ...extra,
  });

const openTab = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp = /^Khen thưởng/) => {
  await user.click(await screen.findByRole('tab', { name }));
  return screen.findByRole('table', { name: 'Bản ghi Khen thưởng' });
};

describe('tab bản ghi chức năng trên form hồ sơ', () => {
  it('tab sinh theo /api/functions theo thứ tự; chỉ tải bản ghi khi mở tab, rồi hiện số lượng', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await screen.findByRole('tab', { name: 'Ghi chú khác' });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Thông tin 1', 'Thông tin 2', 'Khen thưởng', 'Ghi chú khác', 'Đào tạo, bồi dưỡng', 'Quy hoạch']);
    expect(calls.some((c) => c.path === '/employees/1/records')).toBe(false);

    const table = await openTab(user);
    expect(calls.find((c) => c.path === '/employees/1/records')?.query).toEqual({ functionId: '1' });
    expect(await within(table).findByText(/Bằng khen/)).toBeInTheDocument();
    expect(within(table).getByText('2.020')).toBeInTheDocument();
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Hình thức', 'Năm', 'Thao tác']);
    expect(await screen.findByRole('tab', { name: 'Khen thưởng (2)' })).toBeInTheDocument();
  });

  it('thêm bản ghi: kiểm tra bắt buộc ở client, gửi {functionId, data} rồi tải lại bảng', async () => {
    let list = [twoRecords[0]];
    const { calls } = setup({
      'GET /employees/1/records': () => jsonResponse(200, { data: list }),
      'POST /employees/1/records': () => {
        list = twoRecords;
        return jsonResponse(201, twoRecords[1]);
      },
    });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: 'Thêm bản ghi' }));

    const dialog = await screen.findByRole('dialog', { name: 'Thêm Khen thưởng' });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Hình thức là bắt buộc')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.click(within(dialog).getByRole('combobox', { name: /Hình thức/ }));
    await user.click(screen.getByRole('option', { name: /Giấy khen/ }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Năm' }), '2018');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã thêm bản ghi')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ functionId: 1, data: { hinh_thuc: 51, nam: 2018 } });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Thêm Khen thưởng' })).not.toBeInTheDocument());
    expect(await screen.findByRole('tab', { name: 'Khen thưởng (2)' })).toBeInTheDocument();
  });

  it('lỗi 400 của backend map theo key vào đúng ô; khóa lạ vào khối lỗi đầu hộp', async () => {
    setup({
      'POST /employees/1/records': errorResponse(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { nam: 'Năm phải ≥ 1950', khong_co: 'Trường không có trong định nghĩa chức năng' }),
    });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: 'Thêm bản ghi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm Khen thưởng' });
    await user.click(within(dialog).getByRole('combobox', { name: /Hình thức/ }));
    await user.click(screen.getByRole('option', { name: /Bằng khen/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    const year = within(dialog).getByRole('textbox', { name: 'Năm' });
    await waitFor(() => expect(year).toHaveAttribute('aria-invalid', 'true'));
    expect(document.getElementById(`${year.id}-error`)).toHaveTextContent('Năm phải ≥ 1950');
    expect(within(dialog).getByText(/Trường không có trong định nghĩa/)).toBeInTheDocument();
  });

  it('sửa bản ghi: PATCH {data, version}', async () => {
    const { calls } = setup({ 'PATCH /employees/1/records/100': jsonResponse(200, record(100, { hinh_thuc: 50, nam: 2021 }, 2)) });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: /Sửa bản ghi Khen thưởng #100/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa Khen thưởng' });
    const year = within(dialog).getByRole('textbox', { name: 'Năm' });
    expect(year).toHaveValue('2020');
    await user.clear(year);
    await user.type(year, '2021');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã lưu bản ghi')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ data: { hinh_thuc: 50, nam: 2021 }, version: 1 });
  });

  it('409 version: hộp xung đột, Tải lại bản ghi nạp dữ liệu mới và dùng version mới khi lưu lại', async () => {
    let fresh = false;
    let attempts = 0;
    const { calls } = setup({
      'GET /employees/1/records': () => jsonResponse(200, { data: fresh ? [record(100, { hinh_thuc: 50, nam: 1999 }, 5), twoRecords[1]] : twoRecords }),
      'PATCH /employees/1/records/100': () => {
        attempts += 1;
        return attempts === 1 ? errorResponse(409, 'VERSION_CONFLICT', 'Bản ghi đã được người khác cập nhật') : jsonResponse(200, record(100, { hinh_thuc: 50, nam: 1999 }, 6));
      },
    });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: /Sửa bản ghi Khen thưởng #100/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa Khen thưởng' });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    const conflict = await screen.findByRole('alertdialog', { name: 'Bản ghi đã được người khác cập nhật' });
    fresh = true;
    await user.click(within(conflict).getByRole('button', { name: 'Tải lại bản ghi' }));
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Năm' })).toHaveValue('1999'));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await screen.findByText('Đã lưu bản ghi');
    expect(calls.filter((c) => c.method === 'PATCH').map((c) => (c.body as { version: number }).version)).toEqual([1, 5]);
  });

  it('USER không thấy nút Xóa; ADMIN xóa qua hộp 2 bước gõ XOA', async () => {
    setup({ 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    const user = userEvent.setup();
    const first = renderApp('/employees/1/edit');
    await openTab(user);
    await screen.findByRole('button', { name: /Sửa bản ghi Khen thưởng #100/ });
    expect(screen.queryByRole('button', { name: /Xóa bản ghi/ })).not.toBeInTheDocument();
    first.unmount();

    const { calls } = setup({
      'POST /delete-requests': jsonResponse(200, { token: 'tok', confirmText: 'XOA', impact: 'Bản ghi sẽ chuyển vào Thùng rác' }),
      'DELETE /records/100': jsonResponse(200, { id: 100, deleted: true }),
    });
    renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: /Xóa bản ghi Khen thưởng #100/ }));
    await user.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    await user.type(screen.getByLabelText('Nhập lại để xác nhận'), 'XOA');
    await user.click(screen.getByRole('button', { name: 'Xóa khỏi danh sách' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/records/100')).toBe(true));
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'record', id: 100 });
  });

  it('chưa có dữ liệu: trạng thái rỗng + nút thêm; lỗi tải: khối lỗi + Thử lại không ảnh hưởng tab khác', async () => {
    let fail = true;
    setup({ 'GET /employees/1/records': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') : jsonResponse(200, { data: [] })) });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: /^Khen thưởng/ }));
    expect(await screen.findByText(/Không tải được bản ghi khen thưởng/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa có dữ liệu')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Thêm bản ghi' }).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('tab', { name: 'Thông tin 1' }));
    expect(screen.getByLabelText(/^Họ tên/)).toBeVisible();
  });

  it('ADMIN thêm trường mới: tải lại trang thấy cột/ô mới mà không sửa code', async () => {
    const withNewField: FunctionDefinition[] = [
      {
        ...sampleFunctions[0],
        fields: [
          ...sampleFunctions[0].fields,
          { id: 12, functionId: 1, key: 'so_qd', label: 'Số quyết định', type: 'text', required: false, sortOrder: 3, filterable: false, showInList: true, options: {} },
        ],
      },
      sampleFunctions[1],
    ];
    setup({}, withNewField);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const table = await openTab(user);
    expect(within(table).getByRole('columnheader', { name: 'Số quyết định' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm bản ghi' }));
    expect(await screen.findByRole('textbox', { name: 'Số quyết định' })).toBeInTheDocument();
  });

  it('chức năng đang tắt: bảng chỉ xem, không có nút thêm/sửa', async () => {
    setup({}, [{ ...sampleFunctions[0], isActive: false }, sampleFunctions[1]]);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    expect(await screen.findByText('Chức năng đang tắt, chỉ xem')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm bản ghi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sửa bản ghi/ })).not.toBeInTheDocument();
  });
});
