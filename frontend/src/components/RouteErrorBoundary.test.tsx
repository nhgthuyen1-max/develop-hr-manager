import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, referenceHandlers } from '../test/fixtures';
import { jsonResponse, mockApi } from '../test/mockApi';
import { renderApp } from '../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

describe('RouteErrorBoundary', () => {
  it('lỗi lúc render hiện thông báo tiếng Việt và nút "Tải lại trang"', async () => {
    // Danh sách chứa phần tử null -> trang ném lỗi khi render.
    mockApi({ ...layoutHandlers(), ...referenceHandlers(), 'GET /functions': jsonResponse(200, {}), 'GET /employees': jsonResponse(200, { data: [null], total: 1, page: 1, pageSize: 50 }) });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Lỗi render là chủ ý: chặn jsdom in lại lỗi "Uncaught" ra stderr.
    const swallow = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', swallow);
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    renderApp('/employees');

    expect(await screen.findByText('Đã xảy ra lỗi không mong muốn')).toBeInTheDocument();
    expect(screen.queryByText(/Unexpected Application Error/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tải lại trang' }));
    expect(reload).toHaveBeenCalledOnce();
    window.removeEventListener('error', swallow);
  });
});
