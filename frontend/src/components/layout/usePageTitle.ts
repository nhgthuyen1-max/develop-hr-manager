import { useEffect } from 'react';

/** Cập nhật `document.title` theo từng trang: "<Tiêu đề> — HR Manager". */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} — HR Manager`;
  }, [title]);
}
