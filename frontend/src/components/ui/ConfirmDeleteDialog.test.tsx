import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deletePath } from '../../api/deleteRequests';
import { errorResponse, jsonResponse, mockApi } from '../../test/mockApi';
import { ConfirmDeleteDialog, EXPIRED_MESSAGE } from './ConfirmDeleteDialog';
import { ToastProvider } from './Toast';

afterEach(() => vi.unstubAllGlobals());

const REQUEST = { token: 'tok-123', confirmText: 'CB001', impact: 'Hồ sơ có 3 bản ghi chức năng' };

function setup(handlers: Parameters<typeof mockApi>[0]) {
  const api = mockApi({ 'POST /delete-requests': jsonResponse(200, REQUEST), ...handlers });
  const onDeleted = vi.fn();
  const onClose = vi.fn();
  render(
    <ToastProvider>
      <ConfirmDeleteDialog target={{ entity: 'employee', id: 5 }} title="hồ sơ CB001 — Nguyễn Thị Ánh" onDeleted={onDeleted} onClose={onClose} />
    </ToastProvider>,
  );
  return { ...api, onDeleted, onClose, user: userEvent.setup() };
}

describe('ConfirmDeleteDialog', () => {
  it('bước 1: gọi delete-request đúng body, hiện tác động và lời nhắn Thùng rác', async () => {
    const { calls } = setup({});
    expect(screen.getByText('Đang kiểm tra tác động…')).toBeInTheDocument();

    expect(await screen.findByText(REQUEST.impact)).toBeInTheDocument();
    expect(screen.getByRole('alertdialog', { name: 'Xóa hồ sơ CB001 — Nguyễn Thị Ánh?' })).toBeInTheDocument();
    expect(screen.getByText(/chuyển vào Thùng rác/)).toBeInTheDocument();
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/delete-requests', body: { entity: 'employee', id: 5 } });
    expect(calls[0].headers['X-Requested-With']).toBe('hr-manager');
  });

  it('bước 2: nút "Xóa khỏi danh sách" chỉ bật khi gõ khớp chính xác (phân biệt hoa/thường)', async () => {
    const { user } = setup({});
    await user.click(await screen.findByRole('button', { name: 'Tiếp tục' }));

    const confirm = screen.getByRole('button', { name: 'Xóa khỏi danh sách' });
    const input = screen.getByLabelText('Nhập lại để xác nhận');
    expect(input).toHaveFocus();
    expect(confirm).toBeDisabled();
    expect(screen.getByText(/Hết hạn sau 05:00/)).toBeInTheDocument();

    await user.type(input, 'cb001');
    expect(confirm).toBeDisabled();
    await user.clear(input);
    await user.type(input, 'CB00');
    expect(confirm).toBeDisabled();
    await user.type(input, '1');
    expect(confirm).toBeEnabled();
  });

  it('gửi DELETE kèm token + chuỗi xác nhận, gọi onDeleted/onClose và báo thành công', async () => {
    const { user, calls, onDeleted, onClose } = setup({ 'DELETE /employees/5': jsonResponse(200, { id: 5, deleted: true }) });
    await user.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    await user.type(screen.getByLabelText('Nhập lại để xác nhận'), 'CB001');
    await user.click(screen.getByRole('button', { name: 'Xóa khỏi danh sách' }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    const del = calls.find((c) => c.method === 'DELETE');
    expect(del?.body).toEqual({ confirmToken: 'tok-123', confirmText: 'CB001' });
    expect(screen.getByRole('status')).toHaveTextContent('Đã xóa hồ sơ CB001 — Nguyễn Thị Ánh khỏi danh sách');
  });

  it('lỗi 400 (token hết hạn/không hợp lệ) hiện thông điệp và nút "Làm lại từ đầu"', async () => {
    const { user, calls, onDeleted } = setup({
      'DELETE /employees/5': errorResponse(400, 'VALIDATION_ERROR', 'Mã xác nhận xóa không hợp lệ, đã hết hạn hoặc chuỗi xác nhận không khớp'),
    });
    await user.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    await user.type(screen.getByLabelText('Nhập lại để xác nhận'), 'CB001');
    await user.click(screen.getByRole('button', { name: 'Xóa khỏi danh sách' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(EXPIRED_MESSAGE);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Xóa khỏi danh sách' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Làm lại từ đầu' }));
    expect(await screen.findByText(REQUEST.impact)).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/delete-requests')).toHaveLength(2);
  });

  it('409 khi tạo yêu cầu: hiện lý do chặn ở hộp 1, không có nút "Tiếp tục"', async () => {
    mockApi({ 'POST /delete-requests': errorResponse(409, 'CONFLICT', 'Đơn vị còn 2 khoa/phòng chưa xóa, hãy xóa các khoa/phòng trước') });
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <ConfirmDeleteDialog target={{ entity: 'unit', id: 3 }} title="đơn vị BV A" onDeleted={() => undefined} onClose={onClose} />
      </ToastProvider>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Đơn vị còn 2 khoa/phòng chưa xóa');
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Đóng' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('409 do đang là nguồn tiêu chí: hiện liên kết "Mở Nguồn dữ liệu tiêu chí" và ẩn "Tiếp tục"', async () => {
    mockApi({ 'POST /delete-requests': errorResponse(409, 'CONFLICT', 'Đang là nguồn tiêu chí "Trình độ chuyên môn", hãy đổi nguồn trước khi xóa', { criterion: 'PRO' }) });
    render(
      <MemoryRouter>
        <ToastProvider>
          <ConfirmDeleteDialog target={{ entity: 'function', id: 3 }} title="chức năng Trình độ" onDeleted={() => undefined} onClose={() => undefined} />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('link', { name: 'Mở Nguồn dữ liệu tiêu chí' })).toHaveAttribute('href', '/admin/criteria-sources');
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
  });

  it('409 FIELD_IN_USE do trường đang được ánh xạ: câu theo UI-SPEC 23.4 + liên kết "Mở Liên kết đào tạo"', async () => {
    mockApi({ 'POST /delete-requests': errorResponse(409, 'FIELD_IN_USE', 'Đang được ánh xạ trong Liên kết đào tạo', { typeCode: 'CHUYEN_MON' }) });
    render(
      <MemoryRouter>
        <ToastProvider>
          <ConfirmDeleteDialog target={{ entity: 'field', id: 9 }} title="trường Chuyên ngành" onDeleted={() => undefined} onClose={() => undefined} />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Trường này đang được ánh xạ trong Liên kết đào tạo — hãy bỏ ánh xạ trước khi xóa.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Liên kết đào tạo' })).toHaveAttribute('href', '/admin/training-links');
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
  });

  it('503 khi xóa: giữ hộp 2 mở, hiện thông điệp và nút "Thử lại" gửi lại cùng token', async () => {
    let attempts = 0;
    const { user, calls, onDeleted } = setup({
      'DELETE /employees/5': () => {
        attempts += 1;
        return attempts === 1
          ? errorResponse(503, 'IMPORT_IN_PROGRESS', 'Hệ thống đang nhập dữ liệu', undefined, { 'Retry-After': '30' })
          : jsonResponse(200, { id: 5, deleted: true });
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    await user.type(screen.getByLabelText('Nhập lại để xác nhận'), 'CB001');
    await user.click(screen.getByRole('button', { name: 'Xóa khỏi danh sách' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Hệ thống đang nhập dữ liệu');
    expect(screen.getByLabelText('Nhập lại để xác nhận')).toHaveValue('CB001');
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    const deletes = calls.filter((c) => c.method === 'DELETE');
    expect(deletes).toHaveLength(2);
    expect(deletes[1].body).toEqual({ confirmToken: 'tok-123', confirmText: 'CB001' });
  });

  it('Hủy ở hộp 2 đóng hộp mà không gọi DELETE', async () => {
    const { user, calls, onClose } = setup({});
    await user.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(onClose).toHaveBeenCalled();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });
});

describe('deletePath', () => {
  it('khớp đường dẫn DELETE của backend cho từng entity', () => {
    expect(deletePath({ entity: 'employee', id: 1 })).toBe('/employees/1');
    expect(deletePath({ entity: 'record', id: 2 })).toBe('/records/2');
    expect(deletePath({ entity: 'function', id: 3 })).toBe('/functions/3');
    expect(deletePath({ entity: 'field', id: 4 })).toBe('/fields/4');
    expect(deletePath({ entity: 'catalog', id: 5 })).toBe('/catalogs/5');
    expect(deletePath({ entity: 'catalogItem', id: 6 })).toBe('/catalog-items/6');
    expect(deletePath({ entity: 'unit', id: 7 })).toBe('/units/7');
    expect(deletePath({ entity: 'department', id: 8 })).toBe('/departments/8');
    expect(deletePath({ entity: 'lookup', id: 9, lookupType: 'POSITION' })).toBe('/lookups/POSITION/9');
    expect(() => deletePath({ entity: 'lookup', id: 9 })).toThrow();
  });
});
