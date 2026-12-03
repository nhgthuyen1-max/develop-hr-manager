import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detail, layoutHandlers, referenceHandlers } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';
import { GATE_POLL_MS, OPEN_AGAIN_MESSAGE, setGatePollInterval } from './SystemStatusBanner';

beforeEach(() => setGatePollInterval(30));
afterEach(() => {
  setGatePollInterval(GATE_POLL_MS);
  vi.unstubAllGlobals();
});

const importing = { writeGate: 'IMPORTING', importedBy: 'Cán Bộ Một', since: '2026-03-05T07:02:00.000Z', retryAfterS: 20 };
const gateError = () => errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang có lượt nhập dữ liệu khác, vui lòng thử lại sau ít phút');

/** Trả lần lượt từng phần tử của `responses`, phần tử cuối lặp lại mãi. */
const sequence = (responses: Array<() => Response>) => {
  let index = 0;
  return () => responses[Math.min(index++, responses.length - 1)]();
};

describe('cổng ghi toàn cục', () => {
  it('lưu hồ sơ nhận 503: giữ nguyên giá trị, bật banner, toast + "Thử lại"; khi OPEN banner tự ẩn và thử lại gửi đúng dữ liệu', async () => {
    const employee = detail({ version: 3 });
    const { calls } = mockApi({
      ...layoutHandlers(),
      ...referenceHandlers(),
      'GET /employees/1': jsonResponse(200, employee),
      'PATCH /employees/1': sequence([gateError, () => jsonResponse(200, detail({ alias: 'Ánh', version: 4 }))]),
      'GET /system/status': sequence([...Array.from({ length: 8 }, () => () => jsonResponse(200, importing)), () => jsonResponse(200, { writeGate: 'OPEN' })]),
    });
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.type(await screen.findByLabelText(/^Bí danh/), 'Ánh');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText(/Chưa lưu được: hệ thống đang nhập dữ liệu\. Dữ liệu của bạn vẫn còn trên màn hình\./)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Bí danh/)).toHaveValue('Ánh');
    const banner = (await screen.findByText(/Các thao tác lưu tạm dừng/)).closest('[role="status"]');
    expect(banner).toHaveTextContent('do Cán Bộ Một thực hiện');

    // Thăm dò tới khi OPEN → banner ẩn, toast "đã sẵn sàng".
    expect(await screen.findByText(OPEN_AGAIN_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText(/Các thao tác lưu tạm dừng/)).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/system/status').length).toBeGreaterThanOrEqual(9);

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Đã lưu hồ sơ CB001 — Nguyễn Thị Ánh')).toBeInTheDocument();
    const patches = calls.filter((c) => c.method === 'PATCH');
    expect(patches).toHaveLength(2);
    expect(patches[1].body).toEqual({ alias: 'Ánh', version: 3 });
    expect(patches[1].body).toEqual(patches[0].body);
  });

  it('RESTORE_FAILED: banner đỏ, ADMIN thấy đường dẫn và lệnh restore.cmd', async () => {
    mockApi({
      ...layoutHandlers(),
      ...referenceHandlers(),
      'GET /employees': errorResponse(503, 'MAINTENANCE_RESTORE_FAILED', 'Hệ thống đang bảo trì do lỗi khôi phục dữ liệu'),
      'GET /system/status': jsonResponse(200, { writeGate: 'RESTORE_FAILED', backupPath: 'C:\\HR\\pre-import\\hr-1.db' }),
    });
    renderApp('/employees');
    const banner = await screen.findByText(/Hệ thống đang bảo trì do lỗi khôi phục dữ liệu\. Vui lòng liên hệ quản trị\./);
    expect(banner.closest('[role="alert"]')).toBeTruthy();
    expect(screen.getByText('C:\\HR\\pre-import\\hr-1.db')).toBeInTheDocument();
    expect(screen.getAllByText('restore.cmd "C:\\HR\\pre-import\\hr-1.db"').length).toBeGreaterThan(0);
  });

  it('người đang nhập (chủ phiên) ở /import không thấy banner vàng trùng lặp', async () => {
    const { calls } = mockApi({
      ...layoutHandlers(),
      'GET /functions': errorResponse(503, 'IMPORT_IN_PROGRESS', 'Đang có lượt nhập dữ liệu khác'),
      'GET /system/status': jsonResponse(200, { ...importing, importedBy: 'Quản Trị' }),
    });
    renderApp('/import');
    // Hai lần thăm dò ⇒ lần đầu đã có dữ liệu và banner (nếu có) đã được vẽ.
    await waitFor(() => expect(calls.filter((c) => c.path === '/system/status').length).toBeGreaterThanOrEqual(2));
    expect(screen.queryByText(/Các thao tác lưu tạm dừng/)).not.toBeInTheDocument();
  });
});
