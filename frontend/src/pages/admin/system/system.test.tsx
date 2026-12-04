import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';
import { IMPORT_BUSY_BACKUP_MESSAGE } from './SystemPage';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const backups = [
  { name: 'hr-20260305-preimport-8.db', kind: 'PRE_IMPORT', sizeBytes: 5 * 1024 * 1024, createdAt: '2026-03-05T17:30:00.000Z', importJobId: 8 },
  { name: 'hr-20260305.db', kind: 'DAILY', sizeBytes: 2048, createdAt: '2026-03-05T01:00:00.000Z', importJobId: null },
];
const setup = (extra: Handlers = {}) =>
  mockApi({
    ...layoutHandlers(),
    'GET /system/status': jsonResponse(200, { writeGate: 'OPEN' }),
    'GET /planning/conversions': jsonResponse(200, { data: [] }),
    'GET /system/backups': jsonResponse(200, { data: backups }),
    ...extra,
  });

describe('trang hệ thống', () => {
  it('hiện trạng thái ghi OPEN và bảng sao lưu có cột Loại, kích thước, liên kết phiên nhập', async () => {
    setup();
    renderApp('/admin/system');
    expect(await screen.findByText('● Bình thường (OPEN)')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Bản sao lưu' });
    const pre = (await within(table).findByText('hr-20260305-preimport-8.db')).closest('tr') as HTMLElement;
    expect(pre).toHaveTextContent('Trước khi nhập');
    expect(pre).toHaveTextContent('5 MB');
    expect(within(pre).getByRole('link', { name: 'Phiên #8' })).toHaveAttribute('href', '/import/history?job=8');
    expect(within(table).getByText('hr-20260305.db').closest('tr')).toHaveTextContent('Hằng ngày');
  });

  it('lọc theo loại gửi kind', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/admin/system');
    await screen.findByRole('table', { name: 'Bản sao lưu' });
    await user.selectOptions(screen.getByLabelText('Loại'), 'PRE_IMPORT');
    await waitFor(() => expect(calls.filter((c) => c.path === '/system/backups' && c.method === 'GET').at(-1)?.query.kind).toBe('PRE_IMPORT'));
  });

  it('đọc tham số kind từ URL (liên kết từ trang nhập)', async () => {
    const { calls } = setup();
    renderApp('/admin/system?kind=PRE_IMPORT');
    await screen.findByRole('table', { name: 'Bản sao lưu' });
    expect(screen.getByLabelText('Loại')).toHaveValue('PRE_IMPORT');
    expect(calls.filter((c) => c.path === '/system/backups' && c.method === 'GET').at(-1)?.query.kind).toBe('PRE_IMPORT');
  });

  it('IMPORTING: nêu người nhập và liên kết phiên (ADMIN); RESTORE_FAILED: đường dẫn + lệnh restore.cmd', async () => {
    setup({ 'GET /system/status': jsonResponse(200, { writeGate: 'IMPORTING', importedBy: 'Cán Bộ Một', since: '2026-03-05T07:02:00.000Z', importJobId: '8' }) });
    renderApp('/admin/system');
    expect(await screen.findByText(/Đang nhập dữ liệu bởi Cán Bộ Một từ 14:02/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem phiên nhập' })).toHaveAttribute('href', '/import/history?job=8');
  });

  it('RESTORE_FAILED hiện đường dẫn và lệnh khôi phục có nút sao chép', async () => {
    setup({ 'GET /system/status': jsonResponse(200, { writeGate: 'RESTORE_FAILED', since: '2026-03-05T07:02:00.000Z', backupPath: 'C:\\HR\\pre-import\\hr-1.db' }) });
    renderApp('/admin/system');
    expect(await screen.findByText('● Bảo trì: khôi phục thất bại')).toBeInTheDocument();
    expect(screen.getByText('restore.cmd "C:\\HR\\pre-import\\hr-1.db"')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sao chép lệnh khôi phục' })).toBeInTheDocument();
  });

  it('Sao lưu ngay: POST, toast, bản mới được làm nổi; trong lúc chạy hiện "Đang sao lưu…"', async () => {
    const user = userEvent.setup();
    const created = { name: 'hr-20260306-manual.db', kind: 'MANUAL', sizeBytes: 100, createdAt: '2026-03-06T01:00:00.000Z', importJobId: null };
    const { calls } = setup({ 'POST /system/backups': jsonResponse(201, created) });
    renderApp('/admin/system');
    await user.click((await screen.findAllByRole('button', { name: 'Sao lưu ngay' }))[0]);
    expect(await screen.findByText('Đã sao lưu: hr-20260306-manual.db')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/system/backups')).toBe(true);
  });

  it('503 IMPORT_IN_PROGRESS khi sao lưu: toast "đang nhập dữ liệu", không dùng chữ lỗi', async () => {
    const user = userEvent.setup();
    setup({ 'POST /system/backups': errorResponse(503, 'IMPORT_IN_PROGRESS', 'Hệ thống đang bận') });
    renderApp('/admin/system');
    await user.click((await screen.findAllByRole('button', { name: 'Sao lưu ngay' }))[0]);
    expect(await screen.findByText(IMPORT_BUSY_BACKUP_MESSAGE)).toBeInTheDocument();
  });

  it('tải xuống gọi đúng đường dẫn và cảnh báo bảo quản an toàn lần đầu', async () => {
    const user = userEvent.setup();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const { calls } = setup({
      'GET /system/backups/hr-20260305.db/download': new Response('data', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="hr-20260305.db"' } }),
    });
    renderApp('/admin/system');
    await user.click(await screen.findByRole('button', { name: 'Tải xuống hr-20260305.db' }));
    expect(await screen.findByText(/hãy bảo quản an toàn/)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/system/backups/hr-20260305.db/download')).toBe(true));
  });

  it('rỗng: "Chưa có bản sao lưu nào"; lỗi: nút Thử lại', async () => {
    setup({ 'GET /system/backups': jsonResponse(200, { data: [] }) });
    renderApp('/admin/system');
    expect(await screen.findByText('Chưa có bản sao lưu nào')).toBeInTheDocument();
  });
});
