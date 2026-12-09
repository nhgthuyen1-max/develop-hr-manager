import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorResponse, jsonResponse, mockApi, adminUser, healthOk, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const PENDING = 'GET /planning/work-history/pending';
const group = { text: 'Phó khoa', sample: ['Phó khoa'], rowCount: 4, employeeCount: 3 };

const setup = (user: { role: 'ADMIN' | 'USER' } & Record<string, unknown>, pending: Response) =>
  mockApi({ 'GET /auth/me': jsonResponse(200, { user }), 'GET /health': jsonResponse(200, healthOk), [PENDING]: pending });

const nav = async () => screen.findByRole('navigation', { name: 'Menu chính' });

const HEADINGS = ['QUẢN LÝ THÔNG TIN NHÂN SỰ', 'QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ', 'QUẢN TRỊ PHẦN MỀM'];
const linksOf = (menu: HTMLElement, heading: string) =>
  within(within(menu).getByRole('heading', { name: heading }).closest('section') as HTMLElement).getAllByRole('link').map((link) => link.textContent);

describe('sidebar 3 phân hệ', () => {
  it('USER thấy phân hệ 1 và 2 (không có Tiêu chuẩn chức vụ), không thấy phân hệ 3', async () => {
    setup(normalUser, errorResponse(409, 'CONFLICT', 'Chưa chuyển đổi'));
    renderApp('/planning');
    const menu = await nav();
    expect(within(menu).getAllByRole('heading').map((h) => h.textContent)).toEqual(HEADINGS.slice(0, 2));
    expect(linksOf(menu, HEADINGS[0])).toEqual(['Tổng quan', 'Danh sách nhân sự', 'Nhập nhân sự từ Excel', 'Rà soát thông tin còn thiếu', 'Thống kê']);
    expect(linksOf(menu, HEADINGS[1])).toEqual(['Thêm chức vụ quy hoạch', 'Rà soát tiêu chuẩn']);
    expect(within(menu).queryByRole('link', { name: 'Thư viện tệp' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: /Tiêu chuẩn chức vụ/ })).not.toBeInTheDocument();
  });

  it('ADMIN thấy đủ 3 phân hệ đúng thứ tự; Tiêu chuẩn chức vụ nằm ở phân hệ 2 và sáng khi đang mở', async () => {
    setup(adminUser, jsonResponse(200, { data: [group], total: 12, page: 1, pageSize: 1 }));
    renderApp('/admin/position-standards');
    const menu = await nav();
    expect(within(menu).getAllByRole('heading').map((h) => h.textContent)).toEqual(HEADINGS);
    await within(menu).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ });
    expect(linksOf(menu, HEADINGS[1])).toEqual(['Thêm chức vụ quy hoạch', 'Tiêu chuẩn chức vụ', 'Rà soát tiêu chuẩn', 'Chuẩn hóa chức vụ cũ12']);
    expect(linksOf(menu, HEADINGS[2])).toEqual(['Chức năng', 'Danh mục', 'Nguồn dữ liệu tiêu chí', 'Thư viện tệp', 'Tài khoản', 'Nhật ký', 'Thùng rác', 'Hệ thống']);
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
