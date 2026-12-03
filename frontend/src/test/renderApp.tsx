import { render } from '@testing-library/react';
import { App, createQueryClient } from '../App';
import { createTestRouter } from '../router';

/** Render toàn bộ ứng dụng tại một đường dẫn (MemoryRouter + QueryClient mới). */
export function renderApp(path: string) {
  const router = createTestRouter([path]);
  const result = render(<App router={router} queryClient={createQueryClient()} />);
  return { router, ...result };
}
