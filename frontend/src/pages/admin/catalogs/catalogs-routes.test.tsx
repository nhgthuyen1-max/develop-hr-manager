import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers } from '../../../test/fixtures';
import { adminUser, healthOk, jsonResponse, mockApi, normalUser } from '../../../test/mockApi';
import { renderApp } from '../../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const empty = jsonResponse(200, { data: [], total: 0 });
const handlers = (user: typeof adminUser | typeof normalUser) => ({
  ...layoutHandlers(),
  'GET /auth/me': jsonResponse(200, { user }),
  'GET /health': jsonResponse(200, healthOk),
  'GET /lookups/types': jsonResponse(200, { data: [] }),
  'GET /lookup-catalogs': empty,
  'GET /units': empty,
});

describe('route /admin/catalogs', () => {
  it('ADMIN: menu "Danh mục" trỏ /admin/catalogs', async () => {
    mockApi(handlers(adminUser));
    renderApp('/admin/catalogs');
    const menu = await screen.findByRole('navigation', { name: 'Menu chính' });
    expect(within(menu).getByRole('link', { name: 'Danh mục' })).toHaveAttribute('href', '/admin/catalogs');
  });

  it('USER vào /admin/catalogs hoặc /admin/lookups → /403', async () => {
    mockApi(handlers(normalUser));
    const first = renderApp('/admin/catalogs');
    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
    expect(first.router.state.location.pathname).toBe('/403');
    first.unmount();
    const second = renderApp('/admin/lookups');
    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
    expect(second.router.state.location.pathname).toBe('/403');
  });

  it('/admin/lookups chuyển hướng (replace) sang /admin/catalogs; ?type=X thành ?c=X', async () => {
    mockApi(handlers(adminUser));
    const plain = renderApp('/admin/lookups');
    await waitFor(() => expect(plain.router.state.location.pathname).toBe('/admin/catalogs'));
    expect(plain.router.state.location.search).toBe('');
    plain.unmount();
    const typed = renderApp('/admin/lookups?type=ETHNICITY');
    await waitFor(() => expect(typed.router.state.location.pathname).toBe('/admin/catalogs'));
    expect(typed.router.state.location.search).toBe('?c=ETHNICITY');
  });
});
