import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlanningEntry } from '../../../api/planning';
import type { FunctionDefinition } from '../../../api/functions';
import { detail, layoutHandlers, referenceHandlers, ref } from '../../../test/fixtures';
import { adminUser, errorResponse, jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';
import { stubUpload } from '../../../test/fakeUpload';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const lookup = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, sortOrder: id, isActive: true, deleted: false, rankLevel: null, isSystem: false, ...extra,
});
const positions = [
  lookup(1, 'KHONG', 'Không', { isSystem: true }),
  lookup(2, 'TRUONGKHOA', 'Trưởng khoa', { rankLevel: 3 }),
  lookup(3, 'PHOTRUONGKHOA', 'Phó trưởng khoa', { rankLevel: 2 }),
  lookup(4, 'NHANVIEN', 'Nhân viên'),
  lookup(5, 'GIAMDOC', 'Giám đốc', { rankLevel: 5, isActive: false }),
];
const departments = [
  { ...lookup(1, 'KN', 'Khoa Nội'), unitId: 1 },
  { ...lookup(2, 'KNG', 'Khoa Ngoại'), unitId: 1 },
];

const entry = (id: number, slot: number, extra: Partial<PlanningEntry> = {}): PlanningEntry => ({
  id, employeeId: 1, staffCode: 'CB001', employeeName: 'Nguyễn Thị Ánh', employeeStatus: 'WORKING', slot,
  positionId: 2, positionCode: 'TRUONGKHOA', positionName: 'Trưởng khoa', rankLevel: 3, departmentId: 1, departmentName: 'Khoa Nội', unitId: 1,
  termStartYear: 2099, termEndYear: 2100, decisionNo: '123/QĐ-BV', libraryFile: { id: 7, name: 'qd-123.pdf' }, version: 1,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...extra,
});
const twoEntries = [entry(10, 1), entry(11, 2, { positionId: 3, positionName: 'Phó trưởng khoa', positionCode: 'PHOTRUONGKHOA', rankLevel: 2, departmentId: 2, departmentName: 'Khoa Ngoại', termStartYear: 2010, termEndYear: 2015, decisionNo: null, libraryFile: null })];
const threeEntries = [...twoEntries, entry(12, 3, { positionId: 5, positionName: 'Giám đốc', rankLevel: 5, departmentId: 1 })];

const setup = (extra: Handlers = {}, user: { role: 'ADMIN' | 'USER' } = normalUser, entries: PlanningEntry[] = twoEntries) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /auth/me': jsonResponse(200, { user }),
    'GET /planning/work-history/pending': errorResponse(409, 'CONFLICT', 'x'),
    'GET /lookups/POSITION': jsonResponse(200, { data: positions, total: positions.length }),
    'GET /departments': jsonResponse(200, { data: departments, total: 2 }),
    'GET /employees/1': jsonResponse(200, detail({ positionId: 3, position: ref(3, 'Phó trưởng khoa') })),
    'GET /employees/1/planning-entries': jsonResponse(200, { data: entries }),
    ...extra,
  });

const openTab = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp = /^Quy hoạch/) => {
  await user.click(await screen.findByRole('tab', { name }));
};

describe('tab Quy hoạch trên hồ sơ (sửa)', () => {
  it('chỉ tải khi mở tab; hiện chức vụ hiện tại (chỉ đọc) kèm cấp, chip n/3 và nhãn tab Quy hoạch (n/3)', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await screen.findByRole('tab', { name: 'Quy hoạch' });
    expect(calls.some((c) => c.path === '/employees/1/planning-entries')).toBe(false);
    await openTab(user);

    const current = await screen.findByRole('region', { name: 'Chức vụ hiện tại' });
    expect(current).toHaveTextContent('Chức vụ: Phó trưởng khoa');
    expect(await within(current).findByText('Cấp 2')).toBeInTheDocument();
    expect(current).toHaveTextContent('Khoa/phòng: Khoa Nội');
    const table = await screen.findByRole('table', { name: 'Chức vụ quy hoạch' });
    const first = within(table).getByText('Trưởng khoa').closest('tr') as HTMLElement;
    expect(first).toHaveTextContent('2099 – 2100');
    expect(first).toHaveTextContent('Còn hiệu lực');
    expect(first).toHaveTextContent('123/QĐ-BV');
    expect(within(first).getByRole('button', { name: /qd-123\.pdf/ })).toBeInTheDocument();
    const second = within(table).getByText('Phó trưởng khoa').closest('tr') as HTMLElement;
    expect(second).toHaveTextContent('Hết nhiệm kỳ');
    expect(screen.getByLabelText('Đã có 2 trong tối đa 3 chức vụ quy hoạch')).toHaveTextContent('2/3 chức vụ');
    expect(await screen.findByRole('tab', { name: 'Quy hoạch (2/3)' })).toBeInTheDocument();
  });

  it('rỗng: "Chưa có chức vụ quy hoạch" + nút thêm', async () => {
    setup({}, normalUser, []);
    renderApp('/employees/1/edit');
    await openTab(userEvent.setup());
    expect(await screen.findByText('Chưa có chức vụ quy hoạch')).toBeInTheDocument();
    expect(screen.getByText('Mỗi người có tối đa 3 chức vụ quy hoạch.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm quy hoạch' })).toBeInTheDocument();
  });

  it('đủ 3/3: nút aria-disabled (vẫn focus được, không mở hộp) + giải thích hiện sẵn, khác nhau theo vai trò', async () => {
    const user = userEvent.setup();
    setup({}, normalUser, threeEntries);
    const first = renderApp('/employees/1/edit');
    await openTab(user);
    const button = await screen.findByRole('button', { name: 'Thêm quy hoạch' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Đã đủ 3 chức vụ quy hoạch. Sửa một mục để đổi, hoặc nhờ quản trị viên xóa bớt.');
    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    first.unmount();

    setup({}, adminUser, threeEntries);
    renderApp('/employees/1/edit');
    await openTab(user);
    expect(await screen.findByText('Đã đủ 3 chức vụ quy hoạch. Xóa hoặc sửa một mục để thay đổi.')).toBeInTheDocument();
  });

  it('nhân sự đã nghỉ việc: khối thông tin, không có nút thêm, nút Sửa bị khóa', async () => {
    setup({ 'GET /employees/1': jsonResponse(200, detail({ status: 'LEFT' })) });
    renderApp('/employees/1/edit');
    await openTab(userEvent.setup());
    expect(await screen.findByText('Nhân sự đã nghỉ việc, không thể thêm hoặc sửa quy hoạch.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm quy hoạch' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sửa quy hoạch Trưởng khoa' })).toBeDisabled();
  });

  it('tạo hồ sơ mới: tab Quy hoạch mờ kèm gợi ý "Lưu hồ sơ trước…"', async () => {
    setup();
    renderApp('/employees/new');
    const tab = await screen.findByRole('tab', { name: 'Quy hoạch' });
    expect(tab).toHaveAttribute('aria-disabled', 'true');
    expect(tab).toHaveAttribute('title', 'Lưu hồ sơ trước khi thêm quy hoạch.');
  });
});

describe('thêm / sửa mục quy hoạch', () => {
  const openAdd = async (user: ReturnType<typeof userEvent.setup>) => {
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: 'Thêm quy hoạch' }));
    return screen.findByRole('dialog', { name: 'Thêm quy hoạch — CB001 — Nguyễn Thị Ánh' });
  };
  const pickOption = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, label: RegExp, option: RegExp) => {
    await user.click(within(dialog).getByRole('combobox', { name: label }));
    await user.click(await screen.findByRole('option', { name: option }));
  };

  it('combobox chức vụ chỉ liệt kê chức vụ có cấp và còn hoạt động, theo cấp tăng dần kèm "Cấp N"', async () => {
    setup({}, normalUser, []);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('combobox', { name: /Chức vụ quy hoạch/ }));
    const listbox = await screen.findByRole('listbox', { name: /Chức vụ quy hoạch/ });
    expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual(['PHOTRUONGKHOAPhó trưởng khoaCấp 2', 'TRUONGKHOATrưởng khoaCấp 3']);
    expect(within(dialog).getByText('Chỉ hiện chức vụ đã có cấp bậc.')).toBeInTheDocument();
  });

  it('kiểm tra phía client: bắt buộc, năm 2000–2100, kết thúc ≥ bắt đầu, ≤ 10 năm, Số QĐ ≤ 50; không gọi API', async () => {
    const { calls } = setup({}, normalUser, []);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chọn chức vụ quy hoạch')).toBeInTheDocument();
    expect(within(dialog).getByText('Chọn khoa/phòng quy hoạch')).toBeInTheDocument();
    expect(within(dialog).getByText('Nhập năm bắt đầu')).toBeInTheDocument();
    expect(within(dialog).getByText('Nhập năm kết thúc')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/^Từ năm/), '2025');
    await user.type(within(dialog).getByLabelText(/^Đến năm/), '2020');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Năm kết thúc phải từ năm bắt đầu trở đi')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^Đến năm/));
    await user.type(within(dialog).getByLabelText(/^Đến năm/), '2040');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Nhiệm kỳ quy hoạch tối đa 10 năm')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^Từ năm/));
    await user.type(within(dialog).getByLabelText(/^Từ năm/), '1999');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Năm từ 2000 đến 2100')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('thêm hợp lệ kèm tệp chọn từ thư viện: POST đúng body, đóng hộp, toast, làm mới danh sách', async () => {
    let list: PlanningEntry[] = [];
    const { calls } = setup({
      'GET /employees/1/planning-entries': () => jsonResponse(200, { data: list }),
      'GET /library': jsonResponse(200, { data: [{ id: 7, name: 'qd-123.pdf', originalName: 'qd-123.pdf', displayName: null, mime: 'application/pdf', size: 2048, version: 1, createdAt: '2026-12-01T00:00:00Z' }], total: 1, page: 1, pageSize: 25 }),
      'POST /employees/1/planning-entries': () => {
        list = [entry(20, 1)];
        return jsonResponse(201, list[0]);
      },
    });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openAdd(user);
    await pickOption(user, dialog, /Chức vụ quy hoạch/, /Trưởng khoa/);
    await pickOption(user, dialog, /Khoa\/phòng quy hoạch/, /Khoa Nội/);
    await user.type(within(dialog).getByLabelText(/^Từ năm/), '2025');
    await user.type(within(dialog).getByLabelText(/^Đến năm/), '2030');
    await user.type(within(dialog).getByRole('textbox', { name: 'Số quyết định' }), '  123/QĐ-BV ');
    await user.click(within(dialog).getByRole('button', { name: 'Chọn tệp từ thư viện…' }));
    const picker = await screen.findByRole('dialog', { name: 'Chọn tệp quyết định' });
    await user.click(await within(picker).findByRole('radio'));
    await user.click(within(picker).getByRole('button', { name: 'Chọn tệp' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã thêm quy hoạch')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      positionId: 2, departmentId: 1, termStartYear: 2025, termEndYear: 2030, decisionNo: '123/QĐ-BV', libraryFileId: 7,
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Thêm quy hoạch/ })).not.toBeInTheDocument());
    expect(await screen.findByRole('tab', { name: 'Quy hoạch (1/3)' })).toBeInTheDocument();
  });

  it('tải tệp mới ngay trong hộp chọn: 201 → chọn luôn, gửi libraryFileId của tệp vừa tải', async () => {
    const { calls } = setup({
      'GET /library': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 25 }),
      'POST /employees/1/planning-entries': jsonResponse(201, entry(20, 1)),
    }, normalUser, []);
    stubUpload(() => ({ status: 201, body: { id: 55, duplicate: false } }));
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await openAdd(user);
    await pickOption(user, dialog, /Chức vụ quy hoạch/, /Trưởng khoa/);
    await pickOption(user, dialog, /Khoa\/phòng quy hoạch/, /Khoa Nội/);
    await user.type(within(dialog).getByLabelText(/^Từ năm/), '2025');
    await user.type(within(dialog).getByLabelText(/^Đến năm/), '2030');
    await user.click(within(dialog).getByRole('button', { name: 'Chọn tệp từ thư viện…' }));
    const picker = await screen.findByRole('dialog', { name: 'Chọn tệp quyết định' });
    await user.click(within(picker).getByRole('tab', { name: 'Tải tệp mới' }));
    await user.upload(within(picker).getByLabelText('Tệp mới'), new File(['%PDF'], 'qd-moi.pdf', { type: 'application/pdf' }));
    await user.click(within(picker).getByRole('button', { name: 'Tải lên và chọn' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /qd-moi\.pdf/ })).toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ libraryFileId: 55, decisionNo: null });
  });

  const fillValid = async (user: ReturnType<typeof userEvent.setup>) => {
    const dialog = await openAdd(user);
    await pickOption(user, dialog, /Chức vụ quy hoạch/, /Trưởng khoa/);
    await pickOption(user, dialog, /Khoa\/phòng quy hoạch/, /Khoa Nội/);
    await user.type(within(dialog).getByLabelText(/^Từ năm/), '2025');
    await user.type(within(dialog).getByLabelText(/^Đến năm/), '2030');
    return dialog;
  };

  it('400 theo khóa vào đúng ô: positionId dưới ô Chức vụ, libraryFileId dưới ô Tệp', async () => {
    setup({ 'POST /employees/1/planning-entries': errorResponse(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { positionId: 'Chức vụ chưa có cấp bậc, không dùng để quy hoạch', libraryFileId: 'Tệp không có trong thư viện' }) }, normalUser, []);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await fillValid(user);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Chức vụ chưa có cấp bậc, không dùng để quy hoạch')).toBeInTheDocument();
    expect(within(dialog).getByText('Tệp không có trong thư viện')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Chọn tệp từ thư viện…' })).toBeInTheDocument();
  });

  it('409 PLANNING_LIMIT: khối lỗi đầu hộp, giữ dữ liệu, làm mới danh sách', async () => {
    let list: PlanningEntry[] = [];
    const { calls } = setup({
      'GET /employees/1/planning-entries': () => jsonResponse(200, { data: list }),
      'POST /employees/1/planning-entries': () => {
        list = threeEntries;
        return errorResponse(409, 'PLANNING_LIMIT', 'Nhân sự đã đủ 3 chức vụ quy hoạch');
      },
    }, normalUser, []);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await fillValid(user);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Nhân sự đã đủ 3 chức vụ quy hoạch');
    expect(within(dialog).getByLabelText(/^Từ năm/)).toHaveValue('2025');
    await waitFor(() => expect(calls.filter((c) => c.method === 'GET' && c.path === '/employees/1/planning-entries').length).toBeGreaterThan(1));
  });

  it('409 PLANNING_DUPLICATE: báo dưới cả ô Chức vụ và ô Khoa/phòng', async () => {
    setup({ 'POST /employees/1/planning-entries': errorResponse(409, 'PLANNING_DUPLICATE', 'Nhân sự đã có quy hoạch cùng chức vụ và khoa/phòng này') }, normalUser, []);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await fillValid(user);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(within(dialog).getAllByText('Nhân sự đã có quy hoạch cùng chức vụ và khoa/phòng này')).toHaveLength(2));
  });

  it('503 cổng ghi: giữ hộp + toast có Thử lại gửi lại đúng dữ liệu', async () => {
    let gate = true;
    const { calls } = setup({
      'POST /employees/1/planning-entries': () => (gate ? errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang nhập') : jsonResponse(201, entry(20, 1))),
    }, normalUser, []);
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const dialog = await fillValid(user);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/Chưa lưu được: hệ thống đang nhập dữ liệu/)).toBeInTheDocument();
    gate = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Đã thêm quy hoạch')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  it('sửa: PATCH chỉ gửi trường đã đổi + version; không đổi gì → toast "Không có thay đổi để lưu."', async () => {
    const { calls } = setup({ 'PATCH /employees/1/planning-entries/10': jsonResponse(200, entry(10, 1, { decisionNo: '9/QĐ', version: 2 })) });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: 'Sửa quy hoạch Trưởng khoa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa quy hoạch — CB001 — Nguyễn Thị Ánh' });
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Không có thay đổi để lưu.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);

    await user.click(await screen.findByRole('button', { name: 'Sửa quy hoạch Trưởng khoa' }));
    const again = await screen.findByRole('dialog', { name: /Sửa quy hoạch/ });
    const decision = within(again).getByRole('textbox', { name: 'Số quyết định' });
    await user.clear(decision);
    await user.type(decision, '9/QĐ');
    await user.click(within(again).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã lưu quy hoạch')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ decisionNo: '9/QĐ', version: 1 });
  });

  it('sửa gặp 409 VERSION_CONFLICT: hộp "Mục quy hoạch đã được người khác cập nhật", tải lại nạp dữ liệu và version mới', async () => {
    let fresh = false;
    const { calls } = setup({
      'GET /employees/1/planning-entries': () => jsonResponse(200, { data: fresh ? [entry(10, 1, { decisionNo: 'MỚI', version: 4 }), twoEntries[1]] : twoEntries }),
      'PATCH /employees/1/planning-entries/10': (call) =>
        (call.body as { version: number }).version === 1 ? errorResponse(409, 'VERSION_CONFLICT', 'Đã đổi', { version: '4' }) : jsonResponse(200, entry(10, 1, { version: 5 })),
    });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: 'Sửa quy hoạch Trưởng khoa' }));
    const dialog = await screen.findByRole('dialog', { name: /Sửa quy hoạch/ });
    const decision = within(dialog).getByRole('textbox', { name: 'Số quyết định' });
    await user.clear(decision);
    await user.type(decision, 'X');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByRole('alertdialog', { name: 'Mục quy hoạch đã được người khác cập nhật' })).toBeInTheDocument();
    fresh = true;
    await user.click(screen.getByRole('button', { name: 'Tải lại mục quy hoạch' }));
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Số quyết định' })).toHaveValue('MỚI'));
    await user.type(within(dialog).getByRole('textbox', { name: 'Số quyết định' }), '2');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2));
    expect(calls.filter((c) => c.method === 'PATCH')[1].body).toMatchObject({ version: 4 });
  });
});

describe('xóa và trang xem', () => {
  it('ADMIN thấy Xóa và gọi delete-request entity planningEntry; USER không thấy Xóa', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /delete-requests': errorResponse(409, 'CONFLICT', 'Không xóa được') }, adminUser);
    const first = renderApp('/employees/1/edit');
    await openTab(user);
    await user.click(await screen.findByRole('button', { name: 'Xóa quy hoạch Trưởng khoa' }));
    expect(await screen.findByText('Không xóa được')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/delete-requests')?.body).toEqual({ entity: 'planningEntry', id: 10 });
    first.unmount();

    setup();
    renderApp('/employees/1/edit');
    await openTab(user);
    await screen.findByRole('table', { name: 'Chức vụ quy hoạch' });
    expect(screen.queryByRole('button', { name: /^Xóa quy hoạch/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sửa quy hoạch Trưởng khoa' })).toBeInTheDocument();
  });

  it('trang xem: chỉ đọc (không Thêm/Sửa/Xóa, không cột Thao tác); tệp thư viện tải qua /library/:id/download', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const { calls } = setup({ 'GET /library/7/download': new Response('%PDF', { status: 200 }) }, adminUser);
    const user = userEvent.setup();
    renderApp('/employees/1?tab=planning');
    const table = await screen.findByRole('table', { name: 'Chức vụ quy hoạch' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['#', 'Chức vụ quy hoạch', 'Khoa/phòng', 'Nhiệm kỳ', 'Số QĐ', 'Tệp quyết định']);
    expect(screen.queryByRole('button', { name: 'Thêm quy hoạch' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sửa quy hoạch/ })).not.toBeInTheDocument();
    await user.click(within(table).getByRole('button', { name: /qd-123\.pdf/ }));
    await waitFor(() => expect(calls.some((c) => c.path === '/library/7/download')).toBe(true));
  });
});

const qtct: FunctionDefinition = {
  id: 7, code: 'qua_trinh_cong_tac', name: 'Quá trình công tác', description: null, sortOrder: 3, isActive: true,
  fields: [
    { id: 70, functionId: 7, key: 'chuc_vu', label: 'Chức vụ', type: 'lookup', required: true, sortOrder: 1, filterable: false, showInList: true, options: { lookupType: 'POSITION' } },
    { id: 71, functionId: 7, key: 'chuc_vu_ghi_cu', label: 'Chức vụ (ghi cũ)', type: 'text', required: false, sortOrder: 2, filterable: false, showInList: false, options: {} },
  ],
  catalogs: [],
};
const rec = (id: number, data: Record<string, unknown>) => ({ id, functionId: 7, employeeId: 1, staffCode: 'CB001', data, version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });

describe('đường dẫn sâu và dòng chờ chuẩn hóa ở tab Quá trình công tác', () => {
  const withQtct = (records: unknown[]) =>
    setup({
      'GET /functions': jsonResponse(200, { data: [qtct] }),
      'GET /employees/1/records': jsonResponse(200, { data: records }),
    });

  it('?tab=planning mở thẳng tab Quy hoạch (trang sửa)', async () => {
    setup();
    renderApp('/employees/1/edit?tab=planning');
    expect(await screen.findByRole('region', { name: 'Chức vụ hiện tại' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Quy hoạch/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('?tab=<mã chức năng>&recordId= mở tab đó và tự mở hộp Sửa bản ghi; hộp có khối "Ghi cũ"', async () => {
    withQtct([rec(500, { chuc_vu_ghi_cu: 'Trưởng khoa Nội' })]);
    renderApp('/employees/1/edit?tab=qua_trinh_cong_tac&recordId=500');
    const dialog = await screen.findByRole('dialog', { name: 'Sửa Quá trình công tác' });
    expect(within(dialog).getByText('Ghi cũ: «Trưởng khoa Nội». Hãy chọn chức vụ tương ứng trong danh mục.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Quá trình công tác/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('recordId không còn → toast "Không tìm thấy bản ghi, có thể đã bị xóa"', async () => {
    withQtct([rec(500, { chuc_vu: 2 })]);
    renderApp('/employees/1/edit?tab=qua_trinh_cong_tac&recordId=999');
    expect(await screen.findByText('Không tìm thấy bản ghi, có thể đã bị xóa')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('dòng chờ: banner vàng, chip "Chưa chọn chức vụ" + "Ghi cũ: …", nhãn tab có ⚠', async () => {
    withQtct([rec(500, { chuc_vu_ghi_cu: 'Phó khoa' }), rec(501, { chuc_vu: 2 })]);
    renderApp('/employees/1?tab=qua_trinh_cong_tac');
    const table = await screen.findByRole('table', { name: 'Bản ghi Quá trình công tác' });
    expect(await screen.findByText(/1 dòng chưa chọn chức vụ\./)).toBeInTheDocument();
    const pendingRow = within(table).getByText('Chưa chọn chức vụ').closest('tr') as HTMLElement;
    expect(pendingRow).toHaveTextContent('Ghi cũ: Phó khoa');
    expect(await screen.findByRole('tab', { name: 'Quá trình công tác (2) ⚠' })).toBeInTheDocument();
  });
});
