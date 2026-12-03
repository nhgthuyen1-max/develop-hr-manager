import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { adminUser, errorResponse, jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const other = { ...normalUser, id: 2, username: 'user1', fullName: 'Cán Bộ Một' };
const page = (data: unknown[]) => jsonResponse(200, { data, total: data.length, page: 1, pageSize: 50 });

const setup = (extra: Handlers = {}) => mockApi({ ...layoutHandlers(), 'GET /users': page([adminUser, other, { ...other, id: 3, username: 'user2', fullName: 'Cán Bộ Hai', isActive: false }]), ...extra });

describe('trang tài khoản', () => {
  it('liệt kê tên đăng nhập, họ tên, vai trò, trạng thái; tìm kiếm gửi q', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/admin/users');
    const table = await screen.findByRole('table', { name: 'Danh sách tài khoản' });
    expect(await within(table).findByText('user1')).toBeInTheDocument();
    expect(within(table).getByText('user2').closest('tr')).toHaveTextContent('Đã khóa');
    expect(within(table).getByText('admin').closest('tr')).toHaveTextContent('Quản trị viên');
    await user.type(screen.getByLabelText('Tìm tài khoản'), 'cán');
    await waitFor(() => expect(calls.filter((c) => c.path === '/users').at(-1)?.query.q).toBe('cán'));
  });

  it('tìm không ra: "Không tìm thấy tài khoản"', async () => {
    setup({ 'GET /users': page([]) });
    renderApp('/admin/users');
    expect(await screen.findByText('Không tìm thấy tài khoản')).toBeInTheDocument();
  });

  it('thêm tài khoản: gửi đúng thân; 409 trùng tên hiện dưới ô tên đăng nhập', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /users': errorResponse(409, 'CONFLICT', 'Tên đăng nhập đã tồn tại', { username: 'Tên đăng nhập đã tồn tại' }) });
    renderApp('/admin/users');
    await user.click(await screen.findByRole('button', { name: 'Thêm tài khoản' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/phải đổi mật khẩu ở lần đăng nhập đầu/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Tên đăng nhập/), 'user1');
    await user.type(within(dialog).getByLabelText(/^Họ tên/), 'Trùng');
    await user.type(within(dialog).getByLabelText(/^Mật khẩu/), 'matkhau123');
    await user.selectOptions(within(dialog).getByLabelText('Vai trò'), 'ADMIN');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Tên đăng nhập đã tồn tại')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ username: 'user1', fullName: 'Trùng', password: 'matkhau123', role: 'ADMIN' });
  });

  it('nút Khóa và vai trò trên dòng của chính mình bị vô hiệu kèm tooltip', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/admin/users');
    const lock = await screen.findByRole('button', { name: 'Khóa admin' });
    expect(lock).toBeDisabled();
    expect(lock).toHaveAttribute('title', expect.stringContaining('chính tài khoản của bạn'));
    await user.click(screen.getByRole('button', { name: 'Sửa admin' }));
    expect(within(await screen.findByRole('dialog')).getByLabelText('Vai trò')).toBeDisabled();
  });

  it('khóa tài khoản: hộp xác nhận, PATCH isActive=false; lỗi backend hiện trong hộp', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /users/2': errorResponse(400, 'VALIDATION_ERROR', 'Không thể khóa quản trị viên cuối cùng') });
    renderApp('/admin/users');
    await user.click(await screen.findByRole('button', { name: 'Khóa user1' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Khóa' }));
    expect(await within(dialog).findByText('Không thể khóa quản trị viên cuối cùng')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false });
  });

  it('mở khóa tài khoản đã khóa', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PATCH /users/3': jsonResponse(200, other) });
    renderApp('/admin/users');
    await user.click(await screen.findByRole('button', { name: 'Mở khóa user2' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Mở khóa' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: true }));
    expect(await screen.findByText('Đã mở khóa tài khoản.')).toBeInTheDocument();
  });

  it('đặt lại mật khẩu: gửi newPassword và toast nêu hệ quả', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'POST /users/2/reset-password': jsonResponse(200, other) });
    renderApp('/admin/users');
    await user.click(await screen.findByRole('button', { name: 'Đặt lại mật khẩu user1' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Mật khẩu mới/), 'matkhaumoi1');
    await user.click(within(dialog).getByRole('button', { name: 'Đặt lại' }));
    expect(await screen.findByText(/Mọi phiên đăng nhập cũ của tài khoản này bị hủy/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ newPassword: 'matkhaumoi1' });
  });

  it('đặt lại mật khẩu yếu: lỗi 400 hiện dưới ô', async () => {
    const user = userEvent.setup();
    setup({ 'POST /users/2/reset-password': errorResponse(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { newPassword: 'Mật khẩu phải có ít nhất 8 ký tự' }) });
    renderApp('/admin/users');
    await user.click(await screen.findByRole('button', { name: 'Đặt lại mật khẩu user1' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Mật khẩu mới/), 'abc');
    await user.click(within(dialog).getByRole('button', { name: 'Đặt lại' }));
    expect(await within(dialog).findByText('Mật khẩu phải có ít nhất 8 ký tự')).toBeInTheDocument();
  });

  it('không có nút xóa tài khoản', async () => {
    setup();
    renderApp('/admin/users');
    await screen.findByText('user1');
    expect(screen.queryByRole('button', { name: /^Xóa/ })).not.toBeInTheDocument();
  });
});
