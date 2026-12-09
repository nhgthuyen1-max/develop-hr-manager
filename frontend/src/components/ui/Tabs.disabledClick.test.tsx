import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Tabs } from './Tabs';

const items = [
  { key: 'a', label: 'A' },
  { key: 'b', label: 'B', disabled: true },
  { key: 'c', label: 'C' },
];

describe('Tabs onDisabledClick', () => {
  it('bấm tab khóa gọi onDisabledClick, không đổi tab', async () => {
    const onChange = vi.fn();
    const onDisabledClick = vi.fn();
    render(<Tabs label="t" items={items} value="a" onChange={onChange} onDisabledClick={onDisabledClick} />);
    await userEvent.setup().click(screen.getByRole('tab', { name: 'B' }));
    expect(onDisabledClick).toHaveBeenCalledWith('b');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('mũi tên bỏ qua tab khóa', async () => {
    const onChange = vi.fn();
    render(<Tabs label="t" items={items} value="a" onChange={onChange} onDisabledClick={() => {}} />);
    const user = userEvent.setup();
    screen.getByRole('tab', { name: 'A' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('c');
  });
  it('không có prop: disabled gốc, bấm không có tác dụng', async () => {
    const onChange = vi.fn();
    render(<Tabs label="t" items={items} value="a" onChange={onChange} />);
    const b = screen.getByRole('tab', { name: 'B' });
    expect(b).toBeDisabled();
    await userEvent.setup().click(b);
    expect(onChange).not.toHaveBeenCalled();
  });
});
