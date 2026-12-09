import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pagination, pageWindow } from './Pagination';

describe('Pagination', () => {
  it('hiện khoảng đang xem với dấu chấm hàng nghìn và đánh dấu trang hiện tại', () => {
    render(<Pagination page={2} pageSize={50} total={3000} onChange={() => undefined} />);
    expect(screen.getByText('Hiển thị 51–100 / 3.000')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Phân trang' });
    expect(within(nav).getByRole('button', { name: 'Trang 2' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('button', { name: 'Trang 60' })).toBeInTheDocument();
  });

  it('có dòng rút gọn "Trang x/y" cho màn hình < 640px (CSS ẩn/hiện)', () => {
    render(<Pagination page={2} pageSize={50} total={3000} onChange={() => undefined} />);
    expect(screen.getByText('Trang 2/60')).toHaveClass('sm:hidden');
  });

  it('chuyển trang bằng số, Trước, Sau', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Pagination page={3} pageSize={25} total={200} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Sau' }));
    expect(onChange).toHaveBeenLastCalledWith(4, 25);
    await user.click(screen.getByRole('button', { name: 'Trước' }));
    expect(onChange).toHaveBeenLastCalledWith(2, 25);
    await user.click(screen.getByRole('button', { name: 'Trang 8' }));
    expect(onChange).toHaveBeenLastCalledWith(8, 25);
  });

  it('khóa Trước ở trang đầu và Sau ở trang cuối', () => {
    const { rerender } = render(<Pagination page={1} pageSize={50} total={120} onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Trước' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sau' })).toBeEnabled();
    rerender(<Pagination page={3} pageSize={50} total={120} onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Sau' })).toBeDisabled();
    expect(screen.getByText('Hiển thị 101–120 / 120')).toBeInTheDocument();
  });

  it('đổi cỡ trang quay về trang 1', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Pagination page={4} pageSize={50} total={3000} onChange={onChange} />);
    await user.selectOptions(screen.getByLabelText('Mỗi trang'), '100');
    expect(onChange).toHaveBeenCalledWith(1, 100);
  });

  it('không có dữ liệu', () => {
    render(<Pagination page={1} pageSize={50} total={0} onChange={() => undefined} />);
    expect(screen.getByText('Hiển thị 0–0 / 0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sau' })).toBeDisabled();
  });

  it('pageWindow rút gọn bằng dấu …', () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(30, 60)).toEqual([1, 'gap', 29, 30, 31, 'gap', 60]);
    expect(pageWindow(2, 60)).toEqual([1, 2, 3, 'gap', 60]);
  });
});
