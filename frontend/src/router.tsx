import { createBrowserRouter, createMemoryRouter, Navigate, type RouteObject } from 'react-router-dom';
import { GuestOnly, RequireAdmin, RequireAuth } from './auth/guards';
import { RouteErrorBoundary } from './components/RouteErrorBoundary';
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
import { CatalogsPage } from './pages/admin/catalogs/CatalogsPage';
import { LookupsRedirect } from './pages/admin/catalogs/LookupsRedirect';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { StatsPage } from './pages/stats/StatsPage';
import { AuditPage } from './pages/admin/audit/AuditPage';
import { SystemPage } from './pages/admin/system/SystemPage';
import { TrashPage } from './pages/admin/trash/TrashPage';
import { UsersPage } from './pages/admin/users/UsersPage';
import { ImportHistoryPage } from './pages/import/ImportHistory';
import { ImportPage } from './pages/import/ImportPage';
import { MissingInfoPage } from './pages/missing-info/MissingInfoPage';
import { ReviewPage } from './pages/appointment/ReviewPage';
import { LibraryPage } from './pages/library/LibraryPage';
import { PendingWorkHistoryPage } from './pages/planning/PendingWorkHistoryPage';
import { PlanningListPage } from './pages/planning/PlanningListPage';
import { CriteriaSourcesPage } from './pages/admin/position-standards/CriteriaSourcesPage';
import { TrainingLinksPage } from './pages/admin/training-links/TrainingLinksPage';
import { TrainingReportConfigPage } from './pages/admin/training-report-config/TrainingReportConfigPage';
import { TrainingListPage } from './pages/training/TrainingListPage';
import { ClassStatsPage } from './pages/training-reports/ClassStatsPage';
import { YearReportPage } from './pages/training-reports/YearReportPage';
import { PositionStandardsPage } from './pages/admin/position-standards/PositionStandardsPage';

/** Cây route theo UI-SPEC 4.1. */
const appRoutes: RouteObject[] = [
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
          { path: '/employees/missing-info', element: <MissingInfoPage /> },
          { path: '/employees/code/:staffCode', element: <EmployeeByCodePage /> },
          { path: '/employees/:id', element: <EmployeeViewPage /> },
          { path: '/employees/:id/edit', element: <EmployeeEditPage /> },
          { path: '/import', element: <ImportPage /> },
          { path: '/import/history', element: <ImportHistoryPage /> },
          { path: '/dashboard', element: <DashboardPage /> },
          { path: '/stats', element: <StatsPage /> },
          { path: '/training', element: <TrainingListPage /> },
          { path: '/training/classes', element: <ClassStatsPage /> },
          { path: '/training/reports', element: <YearReportPage /> },
          { path: '/planning', element: <PlanningListPage /> },
          { path: '/planning/pending', element: <PendingWorkHistoryPage /> },
          { path: '/appointment/review', element: <ReviewPage /> },
          { path: '/library', element: <LibraryPage /> },
          {
            element: <RequireAdmin />,
            children: [
              { path: '/admin/functions', element: <FunctionListPage /> },
              { path: '/admin/functions/:id', element: <FunctionDetailPage /> },
              { path: '/admin/catalogs', element: <CatalogsPage /> },
              { path: '/admin/lookups', element: <LookupsRedirect /> },
              { path: '/admin/position-standards', element: <PositionStandardsPage /> },
              { path: '/admin/criteria-sources', element: <CriteriaSourcesPage /> },
              { path: '/admin/training-links', element: <TrainingLinksPage /> },
              { path: '/admin/training-report-config', element: <TrainingReportConfigPage /> },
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

/** Route gốc không có đường dẫn: chỉ để gắn `errorElement` cho mọi route con. */
export const routes: RouteObject[] = [{ errorElement: <RouteErrorBoundary />, children: appRoutes }];

export const createAppRouter = () => createBrowserRouter(routes);
export const createTestRouter = (initialEntries: string[]) => createMemoryRouter(routes, { initialEntries });
