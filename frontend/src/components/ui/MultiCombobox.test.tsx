import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MultiCombobox, type MultiComboboxOption, type MultiValue } from './MultiCombobox';

const OPTIONS: MultiComboboxOption[] = [
  { value: 1, label: 'Quản lý bệnh viện' },
  { value: 2, label: 'Y tế công cộng' },
  { value: 3, label: 'Nội khoa' },
  { value: 4, label: 'Ngoại khoa cũ', isActive: false },
  { value: 5, label: 'Dược lý', disabled: true, hint: 'thuộc nhóm Khối Lâm sàng' },
];

function Harness({ initial = [], options = OPTIONS, max, onChange, readOnlyChips }: {
  initial?: MultiValue[]; options?: MultiComboboxOption[]; max?: number; onChange?: (value: MultiValue[]) => void; readOnlyChips?: boolean;
}) {
  const [value, setValue] = useState<MultiValue[]>(initial);
  return (
    <MultiCombobox
      label="Chuyên ngành"
      options={options}
      value={value}
      max={max}
      readOnlyChips={readOnlyChips}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      onClearAll={() => setValue([])}
    />
  );
}

describe('MultiCombobox', () => {
  it('lọc không dấu; chọn nhiều mục mà danh sách vẫn mở; chip có nút bỏ', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Chuyên ngành' });
    await user.type(input, 'y te CONG');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Y tế công cộng']);
    await user.clear(input);
    await user.click(screen.getByRole('option', { name: /Quản lý bệnh viện/ }));
    await user.click(screen.getByRole('option', { name: /Nội khoa/ }));
    expect(onChange).toHaveBeenLastCalledWith([1, 3]);
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
    const chips = screen.getByRole('list', { name: /đã chọn: 2/ });
    expect(within(chips).getAllByRole('listitem')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Bỏ Quản lý bệnh viện' }));
    expect(onChange).toHaveBeenLastCalledWith([3]);
  });

  it('"Bỏ hết" xóa mọi chip; Backspace khi ô tìm rỗng bỏ chip cuối', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[1, 2, 3]} />);
    const input = screen.getByRole('combobox', { name: 'Chuyên ngành' });
    await user.click(input);
    await user.keyboard('{Backspace}');
    expect(screen.queryByRole('button', { name: 'Bỏ Nội khoa' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bỏ Y tế công cộng' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Bỏ hết/ }));
    expect(screen.queryByRole('list', { name: /đã chọn/ })).not.toBeInTheDocument();
  });

  it('mục bị khóa kèm lý do không chọn được; mục ẩn chỉ hiện khi đã chọn (chip "(đã ẩn)")', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { unmount } = render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('combobox', { name: 'Chuyên ngành' }));
    const locked = screen.getByRole('option', { name: /Dược lý/ });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).toHaveTextContent('thuộc nhóm Khối Lâm sàng');
    await user.click(locked);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('option', { name: /Ngoại khoa cũ/ })).not.toBeInTheDocument();
    unmount();
    render(<Harness initial={[4]} />);
    expect(screen.getByText('Ngoại khoa cũ (đã ẩn)')).toBeInTheDocument();
  });

  it('giá trị không còn trong danh sách hiện chip "Mục #id"; chip chỉ đọc không có nút bỏ nhưng "Bỏ hết" dùng được', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[99]} options={[]} readOnlyChips />);
    expect(screen.getByText('Mục #99')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bỏ Mục/ })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Chuyên ngành' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Bỏ hết/ }));
    expect(screen.queryByText('Mục #99')).not.toBeInTheDocument();
  });

  it('dùng được bằng bàn phím: mũi tên + Enter chọn, Esc đóng mà không xóa lựa chọn', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Chuyên ngành' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith([2]);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByText('Y tế công cộng')).toBeInTheDocument();
  });

  it('đạt số tối đa thì mục chưa chọn bị khóa', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[1]} max={1} />);
    await user.click(screen.getByRole('combobox', { name: 'Chuyên ngành' }));
    expect(screen.getByRole('option', { name: /Nội khoa/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('option', { name: /Quản lý bệnh viện/ })).not.toHaveAttribute('aria-disabled');
  });

  it('500 mục: chỉ hiển thị 50 kết quả mỗi lần lọc, gõ để thu hẹp vẫn tìm ra mục ở cuối', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 500 }, (_, index) => ({ value: index + 1, label: `Chuyên ngành số ${index + 1}` }));
    render(<Harness options={many} />);
    const input = screen.getByRole('combobox', { name: 'Chuyên ngành' });
    await user.click(input);
    expect(screen.getAllByRole('option')).toHaveLength(50);
    await user.type(input, 'so 500');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Chuyên ngành số 500']);
  });

  it('chia nhóm theo tiêu đề và hiện emptyMessage khi không có mục', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <MultiCombobox label="Khoa/phòng" options={[{ value: 1, label: 'Khoa A', group: 'Đơn vị 1' }, { value: 2, label: 'Khoa B', group: 'Đơn vị 2' }]} value={[]} onChange={() => undefined} />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Khoa/phòng' }));
    expect(screen.getByText('Đơn vị 1')).toBeInTheDocument();
    expect(screen.getByText('Đơn vị 2')).toBeInTheDocument();
    unmount();
    render(<MultiCombobox label="Khoa/phòng" options={[]} value={[]} emptyMessage="Danh mục chưa có mục nào." onChange={() => undefined} />);
    await user.click(screen.getByRole('combobox', { name: 'Khoa/phòng' }));
    expect(screen.getByText('Danh mục chưa có mục nào.')).toBeInTheDocument();
  });
});
