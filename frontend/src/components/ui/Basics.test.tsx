import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { Button } from './Button';
import { ErrorState } from './EmptyState';
import { Modal } from './Modal';
import { Table } from './Table';
import { Tabs } from './Tabs';

function TabsHarness() {
  const [value, setValue] = useState('a');
  return (
    <Tabs
      label="Hồ sơ"
      value={value}
      onChange={setValue}
      items={[
        { key: 'a', label: 'Thông tin 1' },
        { key: 'b', label: 'Thông tin 2', hasError: true },
        { key: 'c', label: 'Khen thưởng', disabled: true, title: 'Lưu hồ sơ trước' },
      ]}
    />
  );
}

describe('Tabs', () => {
  it('←/→/Home/End chuyển tab, bỏ qua tab bị vô hiệu hóa', async () => {
    const user = userEvent.setup();
    render(<TabsHarness />);
    screen.getByRole('tab', { name: 'Thông tin 1' }).focus();

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Thông tin 2/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Thông tin 1' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: /Thông tin 2/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Khen thưởng' })).toBeDisabled();
  });

  it('tab có lỗi được báo cho trình đọc màn hình', () => {
    render(<TabsHarness />);
    expect(screen.getByRole('tab', { name: /Thông tin 2.*có lỗi/ })).toBeInTheDocument();
  });
});

describe('Modal', () => {
  it('Esc đóng, bẫy focus bằng Tab, trả focus về nút mở', async () => {
    const user = userEvent.setup();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Mở</button>
          {open && (
            <Modal title="Hộp thoại" onClose={() => setOpen(false)} footer={<Button>Đóng hộp</Button>}>
              <input aria-label="Ô nhập" />
            </Modal>
          )}
        </>
      );
    }
    render(<Host />);
    await user.click(screen.getByRole('button', { name: 'Mở' }));

    expect(screen.getByRole('dialog', { name: 'Hộp thoại' })).toBeInTheDocument();
    expect(screen.getByLabelText('Ô nhập')).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Đóng hộp' })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText('Ô nhập')).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở' })).toHaveFocus();
  });

  it('đang bận thì Esc không đóng', async () => {
    const onClose = vi.fn();
    render(<Modal title="Đang gửi" busy onClose={onClose}><button>OK</button></Modal>);
    await userEvent.setup().keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Table', () => {
  const columns = [
    { key: 'code', header: 'Mã CBVC', cell: (row: { code: string }) => row.code, sortKey: 'code' },
    { key: 'name', header: 'Họ tên', cell: (row: { code: string; name: string }) => row.name },
  ];
  const rows = [{ code: 'CB001', name: 'Nguyễn Thị Ánh' }];

  it('render hàng, sắp xếp theo cột và bấm hàng (cả Enter)', async () => {
    const onSort = vi.fn();
    const onRowClick = vi.fn();
    const user = userEvent.setup();
    render(<Table caption="Danh sách nhân sự" columns={columns} rows={rows} rowKey={(r) => r.code} sort={{ key: 'code', direction: 'asc' }} onSort={onSort} onRowClick={onRowClick} />);

    expect(screen.getByRole('columnheader', { name: /Mã CBVC/ })).toHaveAttribute('aria-sort', 'ascending');
    await user.click(screen.getByRole('button', { name: /Mã CBVC/ }));
    expect(onSort).toHaveBeenCalledWith('code');
    await user.click(screen.getByText('Nguyễn Thị Ánh'));
    expect(onRowClick).toHaveBeenCalledWith(rows[0]);
    screen.getByRole('row', { name: /CB001/ }).focus();
    await user.keyboard('{Enter}');
    expect(onRowClick).toHaveBeenCalledTimes(2);
  });

  it('đang tải hiện skeleton có trạng thái; rỗng hiện nội dung rỗng; lỗi hiện nút Thử lại', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<Table caption="Danh sách nhân sự" columns={columns} rows={[]} rowKey={(r) => r.code} loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải dữ liệu…');

    rerender(<Table caption="Danh sách nhân sự" columns={columns} rows={[]} rowKey={(r) => r.code} empty={<p>Chưa có nhân sự nào</p>} />);
    expect(screen.getByText('Chưa có nhân sự nào')).toBeInTheDocument();

    rerender(<Table caption="Danh sách nhân sự" columns={columns} rows={[]} rowKey={(r) => r.code} error={new ApiError(500, 'INTERNAL_ERROR', 'Đã xảy ra lỗi hệ thống')} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Mã lỗi: INTERNAL_ERROR');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('ErrorState', () => {
  it('lỗi mạng dùng câu chuẩn và không hiện mã lỗi', () => {
    render(<ErrorState title="Không tải được danh sách" error={new ApiError(0, 'NETWORK_ERROR', 'x')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Không kết nối được máy chủ. Kiểm tra mạng LAN rồi thử lại.');
    expect(screen.queryByText(/Mã lỗi/)).not.toBeInTheDocument();
  });
});
