import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorResponse, jsonResponse, mockApi, adminUser, healthOk, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';
import { coursePage, linkConfig, typeLookup } from '../../test/trainingFixtures';

afterEach(() => vi.unstubAllGlobals());

const PENDING = 'GET /planning/work-history/pending';
const group = { text: 'Phó khoa', sample: ['Phó khoa'], rowCount: 4, employeeCount: 3 };

const setup = (user: { role: 'ADMIN' | 'USER' } & Record<string, unknown>, pending: Response) =>
  mockApi({ 'GET /auth/me': jsonResponse(200, { user }), 'GET /health': jsonResponse(200, healthOk), [PENDING]: pending });

const nav = async () => screen.findByRole('navigation', { name: 'Menu chính' });

const HEADINGS = ['QUẢN LÝ THÔNG TIN NHÂN SỰ', 'ĐÀO TẠO, BỒI DƯỠNG', 'QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ', 'QUẢN TRỊ PHẦN MỀM'];
const linksOf = (menu: HTMLElement, heading: string) =>
  within(within(menu).getByRole('heading', { name: heading }).closest('section') as HTMLElement).getAllByRole('link').map((link) => link.textContent);

describe('sidebar 4 phân hệ', () => {
  it('USER thấy 3 phân hệ đầu (không có Tiêu chuẩn chức vụ), không thấy Quản trị', async () => {
    setup(normalUser, errorResponse(409, 'CONFLICT', 'Chưa chuyển đổi'));
    renderApp('/planning');
    const menu = await nav();
    expect(within(menu).getAllByRole('heading').map((h) => h.textContent)).toEqual(HEADINGS.slice(0, 3));
    expect(linksOf(menu, HEADINGS[0])).toEqual(['Tổng quan', 'Danh sách nhân sự', 'Nhập nhân sự từ Excel', 'Rà soát thông tin còn thiếu', 'Thống kê']);
    expect(linksOf(menu, HEADINGS[1])).toEqual(['Thông tin đào tạo, bồi dưỡng', 'Thống kê theo lớp', 'Báo cáo năm']);
    expect(linksOf(menu, HEADINGS[2])).toEqual(['Thêm chức vụ quy hoạch', 'Rà soát tiêu chuẩn']);
    expect(within(menu).queryByRole('link', { name: 'Thư viện tệp' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: /Tiêu chuẩn chức vụ/ })).not.toBeInTheDocument();
  });

  it('ADMIN thấy đủ 4 phân hệ đúng thứ tự; Tiêu chuẩn chức vụ nằm ở phân hệ 2 và sáng khi đang mở', async () => {
    setup(adminUser, jsonResponse(200, { data: [group], total: 12, page: 1, pageSize: 1 }));
    renderApp('/admin/position-standards');
    const menu = await nav();
    expect(within(menu).getAllByRole('heading').map((h) => h.textContent)).toEqual(HEADINGS);
    await within(menu).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ });
    expect(linksOf(menu, HEADINGS[2])).toEqual(['Thêm chức vụ quy hoạch', 'Tiêu chuẩn chức vụ', 'Rà soát tiêu chuẩn', 'Chuẩn hóa chức vụ cũ12']);
    expect(linksOf(menu, HEADINGS[3])).toEqual(['Chức năng', 'Danh mục', 'Nguồn dữ liệu tiêu chí', 'Liên kết đào tạo', 'Cấu hình báo cáo đào tạo', 'Thư viện tệp', 'Tài khoản', 'Nhật ký', 'Thùng rác', 'Hệ thống']);
    expect(within(menu).getByRole('link', { name: 'Tiêu chuẩn chức vụ' })).toHaveAttribute('aria-current', 'page');
    expect(within(menu).getByRole('link', { name: 'Thêm chức vụ quy hoạch' })).not.toHaveAttribute('aria-current');
  });

  it('mục "Chuẩn hóa chức vụ cũ" có huy hiệu số chuỗi chờ và không làm sáng mục "Quy hoạch"', async () => {
    setup(normalUser, jsonResponse(200, { data: [group], total: 12, page: 1, pageSize: 1 }));
    renderApp('/planning/pending');
    const menu = await nav();
    const pending = await within(menu).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ });
    expect(pending).toHaveAttribute('aria-current', 'page');
    expect(within(pending).getByLabelText('12 chuỗi ghi cũ còn chờ chuẩn hóa')).toHaveTextContent('12');
    expect(within(menu).getByRole('link', { name: 'Thêm chức vụ quy hoạch' })).not.toHaveAttribute('aria-current');
  });

  it('ẩn mục "Chuẩn hóa chức vụ cũ" khi 0 chuỗi chờ', async () => {
    const { calls } = setup(normalUser, jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 1 }));
    renderApp('/planning');
    const menu = await nav();
    await vi.waitFor(() => expect(calls.some((c) => c.path === '/planning/work-history/pending')).toBe(true));
    expect(within(menu).queryByRole('link', { name: /Chuẩn hóa chức vụ cũ/ })).not.toBeInTheDocument();
  });
});

describe('mục Rà soát thông tin còn thiếu', () => {
  it('USER thấy mục; ở /employees/missing-info chỉ mục này sáng, "Danh sách nhân sự" không sáng', async () => {
    mockApi({
      'GET /auth/me': jsonResponse(200, { user: normalUser }),
      'GET /health': jsonResponse(200, healthOk),
      'GET /planning/work-history/pending': errorResponse(409, 'CONFLICT', 'x'),
      'GET /missing-info/fields': jsonResponse(200, { general: [], photo: [], functions: [], training: [] }),
      'GET /units': jsonResponse(200, { data: [], total: 0 }),
      'GET /lookups/EMPLOYEE_TYPE': jsonResponse(200, { data: [], total: 0 }),
    });
    renderApp('/employees/missing-info');
    const menu = await nav();
    expect(within(menu).getByRole('link', { name: 'Rà soát thông tin còn thiếu' })).toHaveAttribute('aria-current', 'page');
    expect(within(menu).getByRole('link', { name: 'Danh sách nhân sự' })).not.toHaveAttribute('aria-current');
  });
});

describe('phân hệ Đào tạo, bồi dưỡng (DT-F02)', () => {
  it('USER và ADMIN đều vào được /training; mục menu sáng; phân hệ nằm giữa Nhân sự và Quy hoạch', async () => {
    for (const user of [normalUser, adminUser]) {
      mockApi({
        'GET /auth/me': jsonResponse(200, { user }),
        'GET /health': jsonResponse(200, healthOk),
        [PENDING]: errorResponse(409, 'CONFLICT', 'x'),
        'GET /training-courses': jsonResponse(200, coursePage([])),
        'GET /training/link-config': jsonResponse(200, { data: linkConfig() }),
        'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
        'GET /units': jsonResponse(200, { data: [], total: 0 }),
      });
      const view = renderApp('/training');
      expect(await screen.findByRole('heading', { level: 1, name: 'Thông tin đào tạo, bồi dưỡng' })).toBeInTheDocument();
      const menu = await nav();
      expect(within(menu).getByRole('link', { name: 'Thông tin đào tạo, bồi dưỡng' })).toHaveAttribute('aria-current', 'page');
      const headings = within(menu).getAllByRole('heading').map((h) => h.textContent);
      expect(headings.indexOf('ĐÀO TẠO, BỒI DƯỠNG')).toBe(1);
      view.unmount();
    }
  });

  it('/admin/training-links: ADMIN mở được và thấy mục "Liên kết đào tạo"; USER không thấy mục và bị đưa tới /403', async () => {
    setup(adminUser, errorResponse(409, 'CONFLICT', 'x'));
    const admin = renderApp('/admin/training-links');
    expect(await screen.findByRole('heading', { level: 1, name: 'Liên kết đào tạo' })).toBeInTheDocument();
    expect(within(await nav()).getByRole('link', { name: 'Liên kết đào tạo' })).toHaveAttribute('aria-current', 'page');
    admin.unmount();

    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    const { router } = renderApp('/admin/training-links');
    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/403');
    expect(screen.queryByRole('link', { name: 'Liên kết đào tạo' })).not.toBeInTheDocument();
  });
});

describe('mục menu báo cáo đào tạo (EX-F09)', () => {
  it.each([
    ['/training', 'Thông tin đào tạo, bồi dưỡng'],
    ['/training/classes', 'Thống kê theo lớp'],
    ['/training/reports', 'Báo cáo năm'],
    ['/admin/training-report-config', 'Cấu hình báo cáo đào tạo'],
  ])('%s: đúng một mục sáng (%s)', async (path, label) => {
    setup(adminUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp(path);
    const menu = await nav();
    await waitFor(() => expect(within(menu).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page'));
    expect(menu.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it('USER không thấy mục Cấu hình báo cáo đào tạo nhưng thấy 2 mục báo cáo', async () => {
    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/training/reports');
    const menu = await nav();
    expect(within(menu).getByRole('link', { name: 'Báo cáo năm' })).toBeInTheDocument();
    expect(within(menu).getByRole('link', { name: 'Thống kê theo lớp' })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: 'Cấu hình báo cáo đào tạo' })).not.toBeInTheDocument();
  });
});

describe('route khung của Quy hoạch', () => {
  it.each([
    ['/planning', 'Thêm chức vụ quy hoạch'],
    ['/planning/pending', 'Chuẩn hóa chức vụ cũ'],
    ['/appointment/review', 'Rà soát tiêu chuẩn quy hoạch'],
    ['/library', 'Thư viện tệp'],
  ])('%s mở được cho USER (route không đổi dù menu nằm ở Quản trị)', async (path, title) => {
    setup(normalUser, errorResponse(409, 'CONFLICT', 'Chưa chuyển đổi'));
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  it('/admin/position-standards: ADMIN mở được, USER → /403', async () => {
    setup(adminUser, errorResponse(409, 'CONFLICT', 'x'));
    const admin = renderApp('/admin/position-standards');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tiêu chuẩn chức vụ' })).toBeInTheDocument();
    admin.unmount();

    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    const { router } = renderApp('/admin/position-standards');
    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/403');
  });

  it('/admin/criteria-sources: ADMIN mở được, USER → /403', async () => {
    setup(adminUser, errorResponse(409, 'CONFLICT', 'x'));
    const admin = renderApp('/admin/criteria-sources');
    expect(await screen.findByRole('heading', { level: 1, name: 'Nguồn dữ liệu tiêu chí' })).toBeInTheDocument();
    admin.unmount();

    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    const { router } = renderApp('/admin/criteria-sources');
    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/403');
  });
});

describe('phân hệ thu gọn/bung (NAV-F01)', () => {
  const KEY = 'hr.nav.collapsed';
  const PLANNING = HEADINGS[2];
  const headerButton = (menu: HTMLElement, title: string) => within(menu).getByRole('button', { name: title });
  const stored = () => window.localStorage.getItem(KEY);
  const pendingResponse = jsonResponse(200, { data: [group], total: 12, page: 1, pageSize: 1 });

  it('mặc định bung hết: mọi nút tiêu đề aria-expanded=true, đủ liên kết', async () => {
    setup(adminUser, pendingResponse);
    renderApp('/employees');
    const menu = await nav();
    await within(menu).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ });
    for (const title of HEADINGS) expect(headerButton(menu, title)).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getAllByRole('link')).toHaveLength(5 + 3 + 4 + 10);
    expect(stored()).toBeNull();
  });

  it('bấm tiêu đề thu/bung phân hệ và nhớ trong localStorage', async () => {
    const user = userEvent.setup();
    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    await user.click(headerButton(menu, PLANNING));
    expect(headerButton(menu, PLANNING)).toHaveAttribute('aria-expanded', 'false');
    expect(within(menu).queryByRole('link', { name: 'Rà soát tiêu chuẩn' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('link', { name: 'Danh sách nhân sự' })).toBeInTheDocument();
    const list = menu.querySelector('#nav-planning-list');
    expect(list).toHaveClass('hidden');
    expect(list).not.toHaveClass('flex');
    expect(stored()).toBe('["planning"]');
    await user.click(headerButton(menu, PLANNING));
    expect(within(menu).getByRole('link', { name: 'Rà soát tiêu chuẩn' })).toBeInTheDocument();
    expect(stored()).toBe('[]');
  });

  it('Enter và Space trên nút tiêu đề bật/tắt', async () => {
    const user = userEvent.setup();
    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    headerButton(menu, PLANNING).focus();
    await user.keyboard('{Enter}');
    expect(headerButton(menu, PLANNING)).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard(' ');
    expect(headerButton(menu, PLANNING)).toHaveAttribute('aria-expanded', 'true');
  });

  it('thu phân hệ chứa trang hiện tại: chỉ còn dòng đang sáng', async () => {
    const user = userEvent.setup();
    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    await user.click(headerButton(menu, HEADINGS[0]));
    expect(headerButton(menu, HEADINGS[0])).toHaveAttribute('aria-expanded', 'false');
    expect(linksOf(menu, HEADINGS[0])).toEqual(['Danh sách nhân sự']);
    expect(within(menu).getByRole('link', { name: 'Danh sách nhân sự' })).toHaveAttribute('aria-current', 'page');
  });

  it('tự bung phân hệ chứa trang khi vào thẳng URL, ghi lại localStorage; điều hướng quay lại cũng tự bung', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(KEY, '["admin"]');
    setup(adminUser, errorResponse(409, 'CONFLICT', 'x'));
    const { router } = renderApp('/admin/users');
    const menu = await nav();
    expect(headerButton(menu, HEADINGS[3])).toHaveAttribute('aria-expanded', 'true');
    expect(stored()).toBe('[]');

    await user.click(headerButton(menu, HEADINGS[3]));
    expect(stored()).toBe('["admin"]');
    expect(linksOf(menu, HEADINGS[3])).toEqual(['Tài khoản']);
    await user.click(within(menu).getByRole('link', { name: 'Tổng quan' }));
    expect(router.state.location.pathname).toBe('/dashboard');
    expect(headerButton(menu, HEADINGS[3])).toHaveAttribute('aria-expanded', 'false');
    await router.navigate('/admin/audit');
    await vi.waitFor(() => expect(headerButton(menu, HEADINGS[3])).toHaveAttribute('aria-expanded', 'true'));
  });

  it('huy hiệu số chuỗi chờ hiện ở tiêu đề khi thu, nằm ngoài h2', async () => {
    const user = userEvent.setup();
    setup(adminUser, pendingResponse);
    renderApp('/employees');
    const menu = await nav();
    await within(menu).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ });
    await user.click(headerButton(menu, PLANNING));
    const badge = within(menu).getByLabelText('12 chuỗi ghi cũ còn chờ chuẩn hóa');
    expect(badge).toHaveTextContent('12');
    const heading = within(menu).getByRole('heading', { name: PLANNING });
    expect(heading).not.toContainElement(badge);
    expect(heading.textContent).toBe(PLANNING);
    expect(within(menu).getAllByRole('heading').map((h) => h.textContent)).toEqual(HEADINGS);
  });

  it('"Thu gọn tất cả phân hệ": thu hết (phân hệ chứa trang còn dòng sáng), đổi nhãn, đọc thông báo; bấm lại bung hết', async () => {
    const user = userEvent.setup();
    setup(adminUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    await user.click(screen.getByRole('button', { name: 'Thu gọn tất cả phân hệ' }));
    for (const title of HEADINGS) expect(headerButton(menu, title)).toHaveAttribute('aria-expanded', 'false');
    expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual(['Danh sách nhân sự']);
    expect(screen.getByRole('status')).toHaveTextContent('Đã thu gọn tất cả phân hệ');
    expect(stored()).toBe('["personnel","training","planning","admin"]');
    await user.click(screen.getByRole('button', { name: 'Bung tất cả phân hệ' }));
    for (const title of HEADINGS) expect(headerButton(menu, title)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Đã bung tất cả phân hệ');
    expect(screen.getByRole('button', { name: 'Thu gọn tất cả phân hệ' })).toBeInTheDocument();
  });

  it('USER: không có nút Quản trị, "thu tất cả" không ghi id admin', async () => {
    const user = userEvent.setup();
    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    expect(within(menu).queryByRole('button', { name: HEADINGS[3] })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thu gọn tất cả phân hệ' }));
    expect(stored()).toBe('["personnel","training","planning"]');
    expect(screen.getByRole('button', { name: 'Bung tất cả phân hệ' })).toBeInTheDocument();
  });

  it.each(['{oops', '[1,2]', '["xyz"]'])('localStorage hỏng (%s) → bung hết, không lỗi', async (raw) => {
    window.localStorage.setItem(KEY, raw);
    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    for (const title of HEADINGS.slice(0, 3)) expect(headerButton(menu, title)).toHaveAttribute('aria-expanded', 'true');
  });

  it('localStorage.setItem ném lỗi → thu/bung vẫn chạy trong phiên', async () => {
    const user = userEvent.setup();
    setup(normalUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      await user.click(headerButton(menu, PLANNING));
      expect(headerButton(menu, PLANNING)).toHaveAttribute('aria-expanded', 'false');
      await user.click(headerButton(menu, PLANNING));
      expect(headerButton(menu, PLANNING)).toHaveAttribute('aria-expanded', 'true');
    } finally {
      spy.mockRestore();
    }
  });

  it('thanh bên thu gọn 72px: mỗi tiêu đề vẫn là nút có tên = tên phân hệ và aria-expanded', async () => {
    window.localStorage.setItem('hr.sidebar', 'collapsed');
    setup(adminUser, errorResponse(409, 'CONFLICT', 'x'));
    renderApp('/employees');
    const menu = await nav();
    for (const title of HEADINGS) {
      const button = headerButton(menu, title);
      expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(button).toHaveAttribute('title', title);
    }
  });

  it('axe: bung, thu một phần, thu tất cả', async () => {
    const user = userEvent.setup();
    setup(adminUser, pendingResponse);
    renderApp('/employees');
    const menu = await nav();
    await within(menu).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ });
    const options = { rules: { 'color-contrast': { enabled: false } } };
    expect(await axe(menu, options)).toHaveNoViolations();
    await user.click(headerButton(menu, PLANNING));
    expect(await axe(menu, options)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Thu gọn tất cả phân hệ' }));
    expect(await axe(menu, options)).toHaveNoViolations();
  });
});
