import { createBrowserRouter, createMemoryRouter, Navigate, type RouteObject } from 'react-router-dom';
import { GuestOnly, RequireAdmin, RequireAuth } from './auth/guards';
import { AppLayout } from './components/layout/AppLayout';
import { ForbiddenPage, NotFoundPage } from './pages/errors/ErrorPages';
import { EmployeeListPage } from './pages/employees/List';
import { ChangePasswordPage } from './pages/login/ChangePasswordPage';
import { LoginPage } from './pages/login/LoginPage';
import { PlaceholderPage } from './pages/placeholder/PlaceholderPage';

const placeholder = (path: string, title: string): RouteObject => ({ path, element: <PlaceholderPage title={title} /> });

/** Cây route theo UI-SPEC 4.1. Màn hình của F04+ tạm là `PlaceholderPage` cho tới khi làm task đó. */
export const routes: RouteObject[] = [
  { element: <GuestOnly />, children: [{ path: '/login', element: <LoginPage /> }] },
  {
    element: <RequireAuth />,
    children: [
      { path: '/change-password', element: <ChangePasswordPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <Navigate to="/employees" replace /> },
          { path: '/employees', element: <EmployeeListPage /> },
          placeholder('/employees/new', 'Thêm nhân sự mới'),
          placeholder('/employees/code/:staffCode', 'Mở hồ sơ theo Mã CBVC'),
          placeholder('/employees/:id', 'Hồ sơ nhân sự'),
          placeholder('/employees/:id/edit', 'Sửa hồ sơ nhân sự'),
          placeholder('/import', 'Nhập từ Excel'),
          placeholder('/import/history', 'Lịch sử nhập'),
          placeholder('/stats', 'Thống kê'),
          {
            element: <RequireAdmin />,
            children: [
              placeholder('/admin/functions', 'Chức năng'),
              placeholder('/admin/functions/:id', 'Thiết kế chức năng'),
              placeholder('/admin/lookups', 'Danh mục'),
              placeholder('/admin/users', 'Tài khoản'),
              placeholder('/admin/audit', 'Nhật ký'),
              placeholder('/admin/trash', 'Thùng rác'),
              placeholder('/admin/system', 'Hệ thống'),
            ],
          },
        ],
      },
    ],
  },
  { path: '/403', element: <ForbiddenPage /> },
  { path: '/404', element: <NotFoundPage /> },
  { path: '*', element: <NotFoundPage /> },
];

export const createAppRouter = () => createBrowserRouter(routes);
export const createTestRouter = (initialEntries: string[]) => createMemoryRouter(routes, { initialEntries });
