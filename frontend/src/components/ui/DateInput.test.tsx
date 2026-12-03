import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { displayToIso, isoToDisplay, maskDateInput } from '../../utils/date';
import { DateInput } from './DateInput';

function Harness({ initial = '', onChange, min, max }: { initial?: string; onChange?: (value: string, valid: boolean) => void; min?: string; max?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <DateInput
      label="Ngày sinh"
      value={value}
      min={min}
      max={max}
      onChange={(next, valid) => {
        setValue(next);
        onChange?.(next, valid);
      }}
    />
  );
}

describe('DateInput', () => {
  it('hiển thị YYYY-MM-DD thành dd/MM/yyyy', () => {
    render(<Harness initial="1990-01-31" />);
    expect(screen.getByLabelText('Ngày sinh')).toHaveValue('31/01/1990');
  });

  it('gõ chữ số tự chèn "/" và phát ra YYYY-MM-DD khi đủ ngày hợp lệ', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText('Ngày sinh');

    await user.type(input, '15081990');
    expect(input).toHaveValue('15/08/1990');
    expect(onChange).toHaveBeenLastCalledWith('1990-08-15', true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ngày không có thật (31/02) báo lỗi và không phát ngày', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText('Ngày sinh');

    await user.type(input, '31022020');
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày không hợp lệ (dd/MM/yyyy)');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(onChange).toHaveBeenLastCalledWith('', false);
  });

  it('nhập dở rồi rời ô báo lỗi; sửa lại cho đúng thì hết lỗi', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByLabelText('Ngày sinh');

    await user.type(input, '1508');
    await user.tab();
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày không hợp lệ');

    await user.click(input);
    await user.type(input, '1990');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('xóa hết nội dung → giá trị rỗng, hợp lệ', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness initial="2000-02-29" onChange={onChange} />);
    await user.clear(screen.getByLabelText('Ngày sinh'));
    expect(onChange).toHaveBeenLastCalledWith('', true);
  });

  it('kiểm tra min/max', async () => {
    const user = userEvent.setup();
    render(<Harness max="2026-12-03" min="1950-01-01" />);
    const input = screen.getByLabelText('Ngày sinh');

    await user.type(input, '01012030');
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày không được sau 03/12/2026');
    await user.clear(input);
    await user.type(input, '01011940');
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày không được trước 01/01/1950');
  });
});

describe('tiện ích ngày', () => {
  it('chuyển đổi qua lại', () => {
    expect(isoToDisplay('2026-12-03')).toBe('03/12/2026');
    expect(isoToDisplay(null)).toBe('');
    expect(displayToIso('03/12/2026')).toBe('2026-12-03');
    expect(displayToIso('29/02/2024')).toBe('2024-02-29');
    expect(displayToIso('29/02/2023')).toBeNull();
    expect(displayToIso('3/12/2026')).toBeNull();
    expect(maskDateInput('0312abc2026')).toBe('03/12/2026');
  });
});
