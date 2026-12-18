import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminUser, errorResponse, healthOk, jsonResponse, mockApi, normalUser } from '../test/mockApi';
import { renderApp } from '../test/renderApp';
import { readRecentProfiles, rememberProfile } from '../utils/recentProfiles';
import { safeNextPath } from '../utils/safeNext';

afterEach(() => vi.unstubAllGlobals());

const notLoggedIn = errorResponse(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
const health = jsonResponse(200, healthOk);

describe('đăng nhập', () => {
  it('đăng nhập thành công gửi đúng body + header CSRF rồi vào danh sách nhân sự', async () => {
    const { calls } = mockApi({
      'GET /auth/me': notLoggedIn,
      'GET /health': health,
      'POST /auth/login': jsonResponse(200, { user: normalUser }),
    });
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(await screen.findByLabelText(/Tên đăng nhập/), 'user1');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'Matkhau123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('heading', { name: 'Danh sách nhân sự' })).toBeInTheDocument();
    const login = calls.find((c) => c.path === '/auth/login');
    expect(login?.body).toEqual({ username: 'user1', password: 'Matkhau123' });
    expect(login?.headers['X-Requested-With']).toBe('hr-manager');
  });

  it('sai mật khẩu (401) hiện thông điệp chung, không rời trang', async () => {
    mockApi({
      'GET /auth/me': notLoggedIn,
      'GET /health': health,
      'POST /auth/login': errorResponse(401, 'INVALID_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không đúng'),
    });
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(await screen.findByLabelText(/Tên đăng nhập/), 'admin');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'sai');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Tên đăng nhập hoặc mật khẩu không đúng');
    expect(screen.getByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
  });

  it('bỏ trống trường → báo lỗi theo trường, không gọi API', async () => {
    const { calls } = mockApi({ 'GET /auth/me': notLoggedIn, 'GET /health': health });
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(await screen.findByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Tên đăng nhập là bắt buộc')).toBeInTheDocument();
    expect(screen.getByText('Mật khẩu là bắt buộc')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/auth/login')).toBe(false);
  });

  it('429 hiện thông điệp khóa và vô hiệu hóa nút đăng nhập', async () => {
    mockApi({
      'GET /auth/me': notLoggedIn,
      'GET /health': health,
      'POST /auth/login': errorResponse(429, 'TOO_MANY_ATTEMPTS', 'Đăng nhập sai quá nhiều lần, tài khoản bị khóa tạm thời 15 phút', undefined, { 'Retry-After': '900' }),
    });
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(await screen.findByLabelText(/Tên đăng nhập/), 'admin');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'x');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('khóa tạm thời 15 phút');
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeDisabled();
  });

  it('503 IMPORT_IN_PROGRESS hiện câu hướng dẫn thử lại sau', async () => {
    mockApi({
      'GET /auth/me': notLoggedIn,
      'GET /health': health,
      'POST /auth/login': errorResponse(503, 'IMPORT_IN_PROGRESS', 'Hệ thống đang nhập dữ liệu, các thao tác lưu tạm dừng — vui lòng thử lại sau ít phút'),
    });
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(await screen.findByLabelText(/Tên đăng nhập/), 'admin');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'x');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Hệ thống đang nhập dữ liệu, vui lòng thử lại sau ít phút.');
  });

  it('bảo trì (health = RESTORE_FAILED) thay form bằng khối đỏ', async () => {
    mockApi({ 'GET /auth/me': notLoggedIn, 'GET /health': jsonResponse(200, { ...healthOk, maintenance: 'RESTORE_FAILED' }) });
    renderApp('/login');

    expect(await screen.findByRole('alert')).toHaveTextContent('Hệ thống đang bảo trì do lỗi khôi phục dữ liệu');
    expect(screen.queryByRole('button', { name: 'Đăng nhập' })).not.toBeInTheDocument();
  });

  it('nút Hiện/Ẩn đổi kiểu ô mật khẩu', async () => {
    mockApi({ 'GET /auth/me': notLoggedIn, 'GET /health': health });
    const user = userEvent.setup();
    renderApp('/login');

    const password = await screen.findByLabelText(/^Mật khẩu/);
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(password).toHaveAttribute('type', 'text');
  });
});

describe('guard', () => {
  it('chưa đăng nhập vào /import → /login?next=/import, đăng nhập xong quay lại /import', async () => {
    mockApi({
      'GET /auth/me': notLoggedIn,
      'GET /health': health,
      'POST /auth/login': jsonResponse(200, { user: normalUser }),
      'GET /functions': jsonResponse(200, { data: [] }),
    });
    const user = userEvent.setup();
    const { router } = renderApp('/import');

    await screen.findByRole('heading', { name: 'Đăng nhập' });
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?next=%2Fimport');

    await user.type(screen.getByLabelText(/Tên đăng nhập/), 'user1');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'Matkhau123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('heading', { name: 'Nhập dữ liệu từ Excel' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/import');
  });

  it('đã đăng nhập vào /login → chuyển /employees', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: normalUser }), 'GET /health': health });
    const { router } = renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Danh sách nhân sự' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employees');
  });

  it('USER vào /admin/users → /403; sidebar không có phân hệ QUẢN TRỊ PHẦN MỀM', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: normalUser }), 'GET /health': health });
    const { router } = renderApp('/admin/users');

    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/403');

    await userEvent.setup().click(screen.getByRole('link', { name: 'Về danh sách nhân sự' }));
    const nav = await screen.findByRole('navigation', { name: 'Menu chính' });
    expect(within(nav).queryByText('QUẢN TRỊ PHẦN MỀM')).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Tài khoản' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Danh sách nhân sự' })).toHaveAttribute('aria-current', 'page');
  });

  it('ADMIN vào được /admin/users và thấy phân hệ QUẢN TRỊ PHẦN MỀM', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: adminUser }), 'GET /health': health });
    renderApp('/admin/users');

    expect(await screen.findByRole('heading', { name: 'Tài khoản' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Menu chính' });
    expect(within(nav).getByText('QUẢN TRỊ PHẦN MỀM')).toBeInTheDocument();
    expect(within(nav).getAllByRole('link')).toHaveLength(21);
    expect(await screen.findByText('Phiên bản 0.1.0')).toBeInTheDocument();
  });

  it('đường dẫn lạ → trang 404', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: normalUser }), 'GET /health': health });
    renderApp('/khong-co-trang-nay');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
  });

  it('401 giữa phiên → về /login kèm thông báo hết phiên', async () => {
    mockApi({
      'GET /auth/me': jsonResponse(200, { user: normalUser }),
      'GET /health': health,
      'POST /auth/logout': jsonResponse(204),
    });
    const { router } = renderApp('/employees');
    await screen.findByRole('heading', { name: 'Danh sách nhân sự' });

    const { apiFetch } = await import('../api/client');
    mockApi({ 'GET /x': errorResponse(401, 'UNAUTHENTICATED', 'hết phiên'), 'GET /health': health });
    await apiFetch('/x').catch(() => undefined);

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByText('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.')).toBeInTheDocument();
  });
});

describe('đổi mật khẩu bắt buộc', () => {
  const mustChange = { ...normalUser, mustChangePassword: true };

  it('bị ép sang /change-password, không có sidebar và nút Hủy', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: mustChange }), 'GET /health': health });
    const { router } = renderApp('/employees');

    expect(await screen.findByRole('heading', { name: 'Đổi mật khẩu' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/change-password');
    expect(screen.getByText('Bạn cần đổi mật khẩu trước khi tiếp tục.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Menu chính' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy' })).not.toBeInTheDocument();
  });

  it('kiểm tra client: mật khẩu yếu và nhập lại không khớp', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: mustChange }), 'GET /health': health });
    const user = userEvent.setup();
    renderApp('/change-password');

    await user.type(await screen.findByLabelText(/Mật khẩu hiện tại/), 'cu');
    await user.type(screen.getByLabelText(/^Mật khẩu mới/), 'abcdefgh');
    await user.type(screen.getByLabelText(/Nhập lại/), 'khac');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(await screen.findByText('Mật khẩu phải gồm cả chữ và số')).toBeInTheDocument();
    expect(screen.getByText('Mật khẩu nhập lại không khớp')).toBeInTheDocument();
  });

  it('lỗi 400 theo trường từ server hiện dưới ô tương ứng', async () => {
    mockApi({
      'GET /auth/me': jsonResponse(200, { user: mustChange }),
      'GET /health': health,
      'POST /auth/change-password': errorResponse(400, 'VALIDATION_ERROR', 'Mật khẩu hiện tại không đúng', { currentPassword: 'Mật khẩu hiện tại không đúng' }),
    });
    const user = userEvent.setup();
    renderApp('/change-password');

    await user.type(await screen.findByLabelText(/Mật khẩu hiện tại/), 'sai');
    await user.type(screen.getByLabelText(/^Mật khẩu mới/), 'Moi12345');
    await user.type(screen.getByLabelText(/Nhập lại/), 'Moi12345');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    const field = screen.getByLabelText(/Mật khẩu hiện tại/);
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('Mật khẩu hiện tại không đúng')).toBeInTheDocument();
  });

  it('đổi thành công → toast và vào danh sách nhân sự', async () => {
    const { calls } = mockApi({
      'GET /auth/me': jsonResponse(200, { user: mustChange }),
      'GET /health': health,
      'POST /auth/change-password': jsonResponse(200, { user: normalUser }),
    });
    const user = userEvent.setup();
    const { router } = renderApp('/change-password');

    await user.type(await screen.findByLabelText(/Mật khẩu hiện tại/), 'Cu123456');
    await user.type(screen.getByLabelText(/^Mật khẩu mới/), 'Moi12345');
    await user.type(screen.getByLabelText(/Nhập lại/), 'Moi12345');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(await screen.findByRole('heading', { name: 'Danh sách nhân sự' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employees');
    expect(screen.getByText('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/change-password')?.body).toEqual({ currentPassword: 'Cu123456', newPassword: 'Moi12345' });
  });
});

describe('layout', () => {
  it('ô "Mở theo Mã CBVC" chuẩn hóa IN HOA rồi chuyển tới /employees/code/<mã>', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: normalUser }), 'GET /health': health });
    const user = userEvent.setup();
    const { router } = renderApp('/employees');
    await screen.findByRole('heading', { name: 'Danh sách nhân sự' });

    await user.type(screen.getByRole('textbox', { name: 'Mở hồ sơ theo Mã CBVC' }), ' cb001{Enter}');
    expect(router.state.location.pathname).toBe('/employees/code/CB001');
  });

  it('phím "/" đưa focus vào ô tra cứu Mã CBVC', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: normalUser }), 'GET /health': health });
    const user = userEvent.setup();
    renderApp('/employees');
    await screen.findByRole('heading', { name: 'Danh sách nhân sự' });

    await user.keyboard('/');
    expect(screen.getByRole('textbox', { name: 'Mở hồ sơ theo Mã CBVC' })).toHaveFocus();
  });

  it('đăng xuất gọi POST /auth/logout rồi về /login', async () => {
    const { calls } = mockApi({
      'GET /auth/me': jsonResponse(200, { user: normalUser }),
      'GET /health': health,
      'POST /auth/logout': jsonResponse(204),
    });
    const user = userEvent.setup();
    const { router } = renderApp('/employees');
    await screen.findByRole('heading', { name: 'Danh sách nhân sự' });

    await user.click(screen.getByRole('button', { name: /Cán Bộ Một/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toBe('');
    expect(calls.some((c) => c.method === 'POST' && c.path === '/auth/logout')).toBe(true);
  });

  it('nút menu tài khoản luôn có tên truy cập là họ tên (kể cả khi chữ bị ẩn ở màn nhỏ)', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, { user: normalUser }), 'GET /health': health });
    renderApp('/employees');
    await screen.findByRole('heading', { name: 'Danh sách nhân sự' });

    const button = screen.getByRole('button', { name: /Cán Bộ Một/ });
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(within(button).getByText('Cán Bộ Một')).toHaveClass('sr-only');
  });

  it('đăng xuất xóa danh sách "Hồ sơ mở gần đây"', async () => {
    mockApi({
      'GET /auth/me': jsonResponse(200, { user: normalUser }),
      'GET /health': health,
      'POST /auth/logout': jsonResponse(204),
    });
    rememberProfile({ id: 1, staffCode: 'CB001', fullName: 'Nguyễn Văn A' });
    const user = userEvent.setup();
    renderApp('/employees');
    await screen.findByRole('heading', { name: 'Danh sách nhân sự' });

    await user.click(screen.getByRole('button', { name: /Cán Bộ Một/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));

    await waitFor(() => expect(readRecentProfiles()).toEqual([]));
  });
});

describe('safeNextPath', () => {
  it('chỉ nhận đường dẫn nội bộ', () => {
    expect(safeNextPath('/employees?page=2')).toBe('/employees?page=2');
    expect(safeNextPath('//evil.com')).toBeNull();
    expect(safeNextPath('http://evil.com')).toBeNull();
    expect(safeNextPath('/\\evil.com')).toBeNull();
    expect(safeNextPath('/javascript:alert(1)')).toBeNull();
    expect(safeNextPath('')).toBeNull();
    expect(safeNextPath(null)).toBeNull();
  });
});
