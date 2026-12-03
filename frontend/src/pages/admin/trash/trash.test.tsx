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
    expect(screen.getByText(/được giữ lại để khôi phục/)).toBeInTheDocument();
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
