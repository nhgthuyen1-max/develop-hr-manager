import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const items = [
  { entity: 'employee', id: 5, label: 'CB005 — Trần Văn Bình', deletedAt: '2026-03-05T17:30:00.000Z', deletedBy: 1, deletedByName: 'Quản Trị' },
  { entity: 'field', id: 11, label: 'Năm (nam)', deletedAt: '2026-03-04T10:00:00.000Z', deletedBy: 1, deletedByName: 'Quản Trị' },
];
const setup = (extra: Handlers = {}) =>
  mockApi({ ...layoutHandlers(), 'GET /trash': jsonResponse(200, { data: items, total: 2, page: 1, pageSize: 50 }), ...extra });

describe('thùng rác', () => {
  it('liệt kê loại, nhãn (hồ sơ hiện Mã CBVC — Họ tên), xóa lúc, xóa bởi và ghi chú giữ lại', async () => {
    setup();
    renderApp('/admin/trash');
    const table = await screen.findByRole('table', { name: 'Mục đã xóa' });
    const row = (await within(table).findByText('CB005 — Trần Văn Bình')).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('Hồ sơ');
    expect(row).toHaveTextContent('Quản Trị');
    expect(row).toHaveTextContent('06/03/2026');
    expect(screen.getByText(/được giữ lại để khôi phục, cho đến khi ADMIN xóa vĩnh viễn/)).toBeInTheDocument();
  });

  it('lọc theo loại gửi entity; đọc entity từ URL', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/admin/trash?entity=employee');
    await screen.findByRole('table', { name: 'Mục đã xóa' });
    expect(screen.getByLabelText('Loại')).toHaveValue('employee');
    expect(calls.find((c) => c.path === '/trash')?.query.entity).toBe('employee');
    await user.selectOptions(screen.getByLabelText('Loại'), 'field');
    await waitFor(() => expect(calls.filter((c) => c.path === '/trash').at(-1)?.query.entity).toBe('field'));
  });

  it('khôi phục: hộp xác nhận → POST đúng đường dẫn → toast', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /trash/employee/5/restore': jsonResponse(200, { id: 5, restored: true }) });
    renderApp('/admin/trash');
    await user.click(await screen.findByRole('button', { name: 'Khôi phục CB005 — Trần Văn Bình' }));
    const dialog = await screen.findByRole('dialog', { name: 'Khôi phục CB005 — Trần Văn Bình?' });
    await user.click(within(dialog).getByRole('button', { name: 'Khôi phục' }));
    expect(await screen.findByText('Đã khôi phục CB005 — Trần Văn Bình.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/trash/employee/5/restore')).toBe(true);
  });

  it('khôi phục lỗi 409 hiển thị trong hộp và hộp vẫn mở', async () => {
    const user = userEvent.setup();
    setup({ 'POST /trash/field/11/restore': errorResponse(409, 'CONFLICT', 'Đã có trường cùng khóa đang hoạt động') });
    renderApp('/admin/trash');
    await user.click(await screen.findByRole('button', { name: 'Khôi phục Năm (nam)' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Khôi phục' }));
    expect(await within(dialog).findByText('Đã có trường cùng khóa đang hoạt động')).toBeInTheDocument();
  });

  it('rỗng: "Thùng rác trống"', async () => {
    setup({ 'GET /trash': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 50 }) });
    renderApp('/admin/trash');
    expect(await screen.findByText('Thùng rác trống')).toBeInTheDocument();
  });
});

describe('xóa vĩnh viễn', () => {
  const PURGE = { token: 'tok', confirmText: 'CB005', impact: 'Xóa kèm 3 bản ghi chức năng và 2 tệp đính kèm' };
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Xóa vĩnh viễn CB005 — Trần Văn Bình' }));
    return screen.findByRole('alertdialog', { name: "Xóa vĩnh viễn 'CB005 — Trần Văn Bình'?" });
  };

  it('mỗi dòng có nút đỏ kèm chữ "Xóa vĩnh viễn" cạnh nút Khôi phục', async () => {
    setup();
    renderApp('/admin/trash');
    for (const item of items) {
      const button = await screen.findByRole('button', { name: `Xóa vĩnh viễn ${item.label}` });
      expect(button).toHaveTextContent('Xóa vĩnh viễn');
      expect(button.className).toContain('bg-danger-700');
      expect(screen.getByRole('button', { name: `Khôi phục ${item.label}` })).toBeInTheDocument();
    }
  });

  it('bước 1 hiện tác động và cảnh báo; bước 2 chỉ bật nút khi gõ khớp; thành công thì dòng biến mất và có toast', async () => {
    let purged = false;
    const { calls } = setup({
      'GET /trash': () => jsonResponse(200, { data: purged ? items.slice(1) : items, total: purged ? 1 : 2, page: 1, pageSize: 50 }),
      'POST /trash/employee/5/purge-request': jsonResponse(200, PURGE),
      'DELETE /trash/employee/5': () => {
        purged = true;
        return jsonResponse(200, { id: 5, purged: true });
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/trash');
    const first = await open(user);
    expect(await within(first).findByText(/Xóa kèm 3 bản ghi chức năng và 2 tệp đính kèm/)).toBeInTheDocument();
    expect(within(first).getByText('Không thể hoàn tác.')).toBeInTheDocument();
    expect(within(first).getByText(/Dữ liệu chỉ còn trong các bản sao lưu cũ/)).toBeInTheDocument();
    await user.click(within(first).getByRole('button', { name: 'Tiếp tục' }));
    const second = await screen.findByRole('alertdialog', { name: 'Xác nhận xóa vĩnh viễn' });
    const confirm = within(second).getByRole('button', { name: 'Xóa vĩnh viễn' });
    expect(confirm).toBeDisabled();
    await user.type(within(second).getByRole('textbox', { name: 'Nhập lại để xác nhận' }), 'cb005');
    expect(confirm).toBeDisabled();
    await user.clear(within(second).getByRole('textbox', { name: 'Nhập lại để xác nhận' }));
    await user.type(within(second).getByRole('textbox', { name: 'Nhập lại để xác nhận' }), 'CB005');
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(await screen.findByText('Đã xóa vĩnh viễn CB005 — Trần Văn Bình')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ confirmToken: 'tok', confirmText: 'CB005' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Xóa vĩnh viễn CB005 — Trần Văn Bình' })).not.toBeInTheDocument());
  });

  it('409 ở bước 1: hiện lý do kèm "Không có gì bị xóa.", chỉ còn nút Đóng', async () => {
    setup({ 'POST /trash/employee/5/purge-request': errorResponse(409, 'CONFLICT', 'Mục danh mục đang được 12 bản ghi dùng.') });
    const user = userEvent.setup();
    renderApp('/admin/trash');
    const dialog = await open(user);
    expect(await within(dialog).findByText(/Mục danh mục đang được 12 bản ghi dùng\. Không có gì bị xóa\./)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toBeInTheDocument();
  });

  it('token hết hạn (400): báo làm lại và [Làm lại từ đầu] xin token mới', async () => {
    const { calls } = setup({
      'POST /trash/employee/5/purge-request': jsonResponse(200, PURGE),
      'DELETE /trash/employee/5': errorResponse(400, 'VALIDATION_ERROR', 'Token không hợp lệ'),
    });
    const user = userEvent.setup();
    renderApp('/admin/trash');
    await user.click(await within(await open(user)).findByRole('button', { name: 'Tiếp tục' }));
    const second = await screen.findByRole('alertdialog', { name: 'Xác nhận xóa vĩnh viễn' });
    await user.type(within(second).getByRole('textbox', { name: 'Nhập lại để xác nhận' }), 'CB005');
    await user.click(within(second).getByRole('button', { name: 'Xóa vĩnh viễn' }));
    expect(await within(second).findByText('Phiên xác nhận đã hết hạn hoặc không hợp lệ. Hãy đóng và thực hiện lại.')).toBeInTheDocument();
    await user.click(within(second).getByRole('button', { name: 'Làm lại từ đầu' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/trash/employee/5/purge-request')).toHaveLength(2));
  });

  it('404: toast "Mục không còn trong Thùng rác" và đóng hộp', async () => {
    setup({ 'POST /trash/employee/5/purge-request': errorResponse(404, 'NOT_FOUND', 'Không có') });
    const user = userEvent.setup();
    renderApp('/admin/trash');
    await user.click(await screen.findByRole('button', { name: 'Xóa vĩnh viễn CB005 — Trần Văn Bình' }));
    expect(await screen.findByText('Mục không còn trong Thùng rác')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
