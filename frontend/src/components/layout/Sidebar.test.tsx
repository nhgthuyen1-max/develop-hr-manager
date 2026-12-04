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

describe('sidebar nhóm QUY HOẠCH – BỔ NHIỆM', () => {
  it('USER thấy nhóm Quy hoạch (3 mục) nhưng không thấy QUẢN TRỊ / Tiêu chuẩn chức vụ', async () => {
    setup(normalUser, errorResponse(409, 'CONFLICT', 'Chưa chuyển đổi'));
    renderApp('/planning');
    const menu = await nav();
    expect(within(menu).getByText('QUY HOẠCH – BỔ NHIỆM')).toBeInTheDocument();
    for (const name of ['Quy hoạch', 'Rà soát tiêu chuẩn', 'Thư viện tệp']) expect(within(menu).getByRole('link', { name })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: /Tiêu chuẩn chức vụ/ })).not.toBeInTheDocument();
    expect(within(menu).queryByText('QUẢN TRỊ')).not.toBeInTheDocument();
  });

  it('ADMIN thấy thêm "Tiêu chuẩn chức vụ" trong QUẢN TRỊ', async () => {
    setup(adminUser, errorResponse(409, 'CONFLICT', 'Chưa chuyển đổi'));
    renderApp('/admin/position-standards');
    const menu = await nav();
    expect(within(menu).getByRole('link', { name: 'Tiêu chuẩn chức vụ' })).toHaveAttribute('aria-current', 'page');
  });

  it('mục "Chuẩn hóa chức vụ cũ" có huy hiệu số chuỗi chờ và không làm sáng mục "Quy hoạch"', async () => {
    setup(normalUser, jsonResponse(200, { data: [group], total: 12, page: 1, pageSize: 1 }));
    renderApp('/planning/pending');
    const menu = await nav();
    const pending = await within(menu).findByRole('link', { name: /Chuẩn hóa chức vụ cũ/ });
    expect(pending).toHaveAttribute('aria-current', 'page');
    expect(within(pending).getByLabelText('12 chuỗi ghi cũ còn chờ chuẩn hóa')).toHaveTextContent('12');
    expect(within(menu).getByRole('link', { name: 'Quy hoạch' })).not.toHaveAttribute('aria-current');
  });

  it('ẩn mục "Chuẩn hóa chức vụ cũ" khi 0 chuỗi chờ', async () => {
    const { calls } = setup(normalUser, jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 1 }));
    renderApp('/planning');
    const menu = await nav();
    await vi.waitFor(() => expect(calls.some((c) => c.path === '/planning/work-history/pending')).toBe(true));
    expect(within(menu).queryByRole('link', { name: /Chuẩn hóa chức vụ cũ/ })).not.toBeInTheDocument();
  });
});

describe('route khung của Quy hoạch', () => {
  it.each([
    ['/planning', 'Quy hoạch'],
    ['/planning/pending', 'Chuẩn hóa chức vụ cũ'],
    ['/appointment/review', 'Rà soát tiêu chuẩn quy hoạch'],
    ['/library', 'Thư viện tệp'],
  ])('%s mở được cho USER', async (path, title) => {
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
});
