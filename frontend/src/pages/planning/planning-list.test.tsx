import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlanningEntry } from '../../api/planning';
import { detail, layoutHandlers, referenceHandlers } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const lookup = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, sortOrder: id, isActive: true, deleted: false, rankLevel: null, isSystem: false, ...extra,
});
const positions = [lookup(1, 'KHONG', 'Không', { isSystem: true }), lookup(2, 'TRUONGKHOA', 'Trưởng khoa', { rankLevel: 3 })];

const entry = (id: number, extra: Partial<PlanningEntry> = {}): PlanningEntry => ({
  id, employeeId: 1, staffCode: 'CB001', employeeName: 'Nguyễn Thị Ánh', employeeStatus: 'WORKING', slot: 1,
  positionId: 2, positionCode: 'TRUONGKHOA', positionName: 'Trưởng khoa', rankLevel: 3, departmentId: 1, departmentName: 'Khoa Nội', unitId: 1,
  termStartYear: 2099, termEndYear: 2100, decisionNo: '123/QĐ-BV', libraryFile: { id: 7, name: 'qd-123.pdf' }, version: 1,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...extra,
});

const page = (data: PlanningEntry[], total = data.length) => jsonResponse(200, { data, total, page: 1, pageSize: 50 });

const setup = (extra: Handlers = {}, list: PlanningEntry[] = [entry(10), entry(11, { employeeId: 2, staffCode: 'CB002', employeeName: 'Lê Văn B', employeeStatus: 'LEFT', termEndYear: 2000 })]) =>
  mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /auth/me': jsonResponse(200, { user: normalUser }),
    'GET /planning/work-history/pending': errorResponse(409, 'CONFLICT', 'x'),
    'GET /lookups/POSITION': jsonResponse(200, { data: positions, total: 2 }),
    'GET /planning-entries': page(list),
    ...extra,
  });

describe('trang /planning', () => {
  it('mặc định lọc còn hiệu lực, hiện tổng, các cột và liên kết hồ sơ', async () => {
    const { calls } = setup();
    renderApp('/planning');
    expect(await screen.findByText('2 mục quy hoạch')).toBeInTheDocument();
    const first = calls.find((c) => c.path === '/planning-entries');
    expect(first?.query).toMatchObject({ activeOnly: 'true', page: '1', pageSize: '50' });
    const table = screen.getByRole('table', { name: 'Danh sách quy hoạch' });
    expect(within(table).getByRole('link', { name: 'CB001' })).toHaveAttribute('href', '/employees/code/CB001');
    expect(within(table).getByRole('link', { name: 'Hồ sơ CB001' })).toHaveAttribute('href', '/employees/1?tab=planning');
    expect(within(table).getByText('Đã nghỉ việc')).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: /Sửa quy hoạch CB002/ })).toBeDisabled();
  });

  it('bộ lọc đọc từ URL; bỏ chọn "Chỉ còn hiệu lực" gửi activeOnly=false và đưa lên URL', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/planning?positionId=2&departmentId=1&page=2');
    await screen.findByText('2 mục quy hoạch');
    expect(calls.find((c) => c.path === '/planning-entries')?.query).toMatchObject({ positionId: '2', departmentId: '1', page: '2' });
    await user.click(screen.getByRole('checkbox', { name: /Chỉ còn hiệu lực/ }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/planning-entries').at(-1)?.query).toMatchObject({ activeOnly: 'false', page: '1' }));
  });

  it('tìm theo tên gửi q sau khi gõ xong', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/planning');
    await screen.findByText('2 mục quy hoạch');
    await user.type(screen.getByRole('textbox', { name: 'Họ tên hoặc Mã CBVC' }), 'Ánh');
    await waitFor(() => expect(calls.filter((c) => c.path === '/planning-entries').at(-1)?.query.q).toBe('Ánh'));
  });

  it('rỗng chưa lọc: gợi ý thêm; rỗng đang lọc: nút Xóa bộ lọc', async () => {
    setup({}, []);
    const { unmount } = renderApp('/planning');
    expect(await screen.findByText('Chưa có mục quy hoạch nào')).toBeInTheDocument();
    unmount();
    setup({}, []);
    renderApp('/planning?q=zzz');
    expect(await screen.findByText('Không tìm thấy mục quy hoạch phù hợp')).toBeInTheDocument();
  });

  it('lỗi: hiện ErrorState với Thử lại', async () => {
    let fail = true;
    setup({ 'GET /planning-entries': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi máy chủ') : page([entry(10)])) });
    const user = userEvent.setup();
    renderApp('/planning');
    expect(await screen.findByText('Không tải được danh sách quy hoạch')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('1 mục quy hoạch')).toBeInTheDocument();
  });

  it('Sửa mở modal quy hoạch của mục đó', async () => {
    setup({ 'GET /departments': jsonResponse(200, { data: [{ ...lookup(1, 'KN', 'Khoa Nội'), unitId: 1 }], total: 1 }) });
    const user = userEvent.setup();
    renderApp('/planning');
    await user.click(await screen.findByRole('button', { name: /Sửa quy hoạch CB001/ }));
    expect(await screen.findByRole('dialog', { name: /Sửa quy hoạch/ })).toBeInTheDocument();
  });
});

describe('thêm theo Mã CBVC', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click((await screen.findAllByRole('button', { name: 'Thêm quy hoạch' }))[0]);
    return screen.findByRole('dialog', { name: /chọn nhân sự/ });
  };
  const search = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, code: string) => {
    await user.type(within(dialog).getByRole('textbox', { name: /Mã CBVC/ }), `${code}{Enter}`);
  };

  it('còn chỗ: hiện số hiện có và Tiếp tục mở modal thêm', async () => {
    setup({
      'GET /employees/by-code/CB001': jsonResponse(200, detail({ id: 1, staffCode: 'CB001', fullName: 'Nguyễn Thị Ánh' })),
      'GET /employees/1/planning-entries': jsonResponse(200, { data: [entry(10)] }),
    });
    const user = userEvent.setup();
    renderApp('/planning');
    const dialog = await open(user);
    expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    await search(user, dialog, 'cb001');
    expect(await within(dialog).findByText('Đang có 1/3 chức vụ quy hoạch.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
    expect(await screen.findByRole('dialog', { name: /Thêm quy hoạch/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /chọn nhân sự/ })).not.toBeInTheDocument();
  });

  it('đủ 3 mục: khóa Tiếp tục và có liên kết Mở hồ sơ', async () => {
    setup({
      'GET /employees/by-code/CB001': jsonResponse(200, detail({ id: 1, staffCode: 'CB001', fullName: 'Nguyễn Thị Ánh' })),
      'GET /employees/1/planning-entries': jsonResponse(200, { data: [entry(10), entry(11), entry(12)] }),
    });
    const user = userEvent.setup();
    renderApp('/planning');
    const dialog = await open(user);
    await search(user, dialog, 'CB001');
    expect(await within(dialog).findByText(/đã đủ 3 chức vụ quy hoạch/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Mở hồ sơ' })).toHaveAttribute('href', '/employees/1?tab=planning');
    expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
  });

  it('nhân sự đã nghỉ việc: thông báo và khóa Tiếp tục', async () => {
    setup({
      'GET /employees/by-code/CB001': jsonResponse(200, detail({ id: 1, status: 'LEFT' })),
      'GET /employees/1/planning-entries': jsonResponse(200, { data: [] }),
    });
    const user = userEvent.setup();
    renderApp('/planning');
    const dialog = await open(user);
    await search(user, dialog, 'CB001');
    expect(await within(dialog).findByText('Nhân sự đã nghỉ việc, không thể thêm quy hoạch.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
  });

  it('404 báo không tìm thấy; mã dài hơn 20 ký tự báo lỗi tại ô và không gọi API', async () => {
    const { calls } = setup({ 'GET /employees/by-code/CB999': errorResponse(404, 'NOT_FOUND', 'Không có') });
    const user = userEvent.setup();
    renderApp('/planning');
    const dialog = await open(user);
    await search(user, dialog, 'CB999');
    expect(await within(dialog).findByText('Không tìm thấy hồ sơ có Mã CBVC CB999.')).toBeInTheDocument();
    const box = within(dialog).getByRole('textbox', { name: /Mã CBVC/ });
    await user.clear(box);
    await user.type(box, `${'A'.repeat(21)}{Enter}`);
    expect(await within(dialog).findByText('Mã CBVC tối đa 20 ký tự')).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/employees/by-code')).length).toBe(1);
  });
});
