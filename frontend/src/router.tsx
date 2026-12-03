import { createBrowserRouter, createMemoryRouter, Navigate, type RouteObject } from 'react-router-dom';
import { GuestOnly, RequireAdmin, RequireAuth } from './auth/guards';
import { AppLayout } from './components/layout/AppLayout';
import { ForbiddenPage, NotFoundPage } from './pages/errors/ErrorPages';
import { EmployeeByCodePage } from './pages/employees/ByCode';
import { EmployeeEditPage } from './pages/employees/Edit';
import { EmployeeListPage } from './pages/employees/List';
import { EmployeeViewPage } from './pages/employees/View';
import { ChangePasswordPage } from './pages/login/ChangePasswordPage';
import { LoginPage } from './pages/login/LoginPage';
import { FunctionDetailPage } from './pages/admin/functions/FunctionDetail';
import { FunctionListPage } from './pages/admin/functions/FunctionList';
import { LookupsPage } from './pages/admin/lookups/LookupsPage';
import { StatsPage } from './pages/stats/StatsPage';
import { AuditPage } from './pages/admin/audit/AuditPage';
import { SystemPage } from './pages/admin/system/SystemPage';
import { TrashPage } from './pages/admin/trash/TrashPage';
import { UsersPage } from './pages/admin/users/UsersPage';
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
          { path: '/employees/new', element: <EmployeeEditPage /> },
          { path: '/employees/code/:staffCode', element: <EmployeeByCodePage /> },
          { path: '/employees/:id', element: <EmployeeViewPage /> },
          { path: '/employees/:id/edit', element: <EmployeeEditPage /> },
          placeholder('/import', 'Nhập từ Excel'),
          placeholder('/import/history', 'Lịch sử nhập'),
          { path: '/stats', element: <StatsPage /> },
          {
            element: <RequireAdmin />,
            children: [
              { path: '/admin/functions', element: <FunctionListPage /> },
              { path: '/admin/functions/:id', element: <FunctionDetailPage /> },
              { path: '/admin/lookups', element: <LookupsPage /> },
              { path: '/admin/users', element: <UsersPage /> },
              { path: '/admin/audit', element: <AuditPage /> },
              { path: '/admin/trash', element: <TrashPage /> },
              { path: '/admin/system', element: <SystemPage /> },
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
