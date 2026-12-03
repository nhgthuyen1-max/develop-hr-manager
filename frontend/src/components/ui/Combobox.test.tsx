import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Combobox, type ComboboxOption, type ComboboxValue } from './Combobox';

const OPTIONS: ComboboxOption[] = [
  { value: 1, code: 'DAIHOC', label: 'Đại học' },
  { value: 2, code: 'THACSI', label: 'Thạc sĩ' },
  { value: 3, code: 'TIENSI', label: 'Tiến sĩ' },
  { value: 4, code: 'CUNHAN', label: 'Cử nhân cũ', isActive: false },
];

function Harness({ initial = null, onChange }: { initial?: ComboboxValue | null; onChange?: (value: ComboboxValue | null) => void }) {
  const [value, setValue] = useState<ComboboxValue | null>(initial);
  return (
    <Combobox
      label="Trình độ"
      options={OPTIONS}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

describe('Combobox', () => {
  it('lọc không dấu, không phân biệt hoa/thường, theo cả tên lẫn mã', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Trình độ' });

    await user.type(input, 'DAI HOC');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['DAIHOCĐại học']);

    await user.clear(input);
    await user.type(input, 'tien');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /Tiến sĩ/ })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'thacsi');
    expect(screen.getByRole('option', { name: /Thạc sĩ/ })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'zzz');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Không có kết quả')).toBeInTheDocument();
  });

  it('ẩn mục không hoạt động khỏi danh sách chọn', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'Trình độ' }));
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.queryByRole('option', { name: /Cử nhân cũ/ })).not.toBeInTheDocument();
  });

  it('điều khiển bằng phím: ↓/↑ di chuyển, Enter chọn, Esc đóng không đổi giá trị', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Trình độ' });

    await user.click(input);
    expect(input).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(input).toHaveAttribute('aria-activedescendant', expect.stringContaining('-opt-3'));
    await user.keyboard('{ArrowUp}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(2);
    expect(input).toHaveValue('Thạc sĩ');
    expect(input).toHaveAttribute('aria-expanded', 'false');

    await user.keyboard('{ArrowDown}');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveValue('Thạc sĩ');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('chọn bằng chuột và xóa lựa chọn bằng nút xóa', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Trình độ' });

    await user.click(input);
    await user.click(screen.getByRole('option', { name: /Tiến sĩ/ }));
    expect(input).toHaveValue('Tiến sĩ');

    await user.click(screen.getByRole('button', { name: 'Xóa lựa chọn Trình độ' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(input).toHaveValue('');
    expect(screen.queryByRole('button', { name: /Xóa lựa chọn/ })).not.toBeInTheDocument();
  });

  it('giá trị hiện tại là mục đã ẩn → hiện "(đã ẩn)" và vẫn giữ nguyên', () => {
    render(<Harness initial={4} />);
    expect(screen.getByRole('combobox', { name: 'Trình độ' })).toHaveValue('Cử nhân cũ (đã ẩn)');
  });

  it('báo lỗi qua aria-invalid và vùng thông báo', () => {
    render(<Combobox label="Đơn vị" options={OPTIONS} value={null} onChange={() => undefined} required error="Vui lòng chọn đơn vị" />);
    const input = screen.getByRole('combobox', { name: /Đơn vị/ });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng chọn đơn vị');
  });
});
