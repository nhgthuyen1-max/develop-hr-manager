import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { SystemStatusBanner } from './SystemStatusBanner';
import { StaffCodeBox } from './StaffCodeBox';
import { UserMenu } from './UserMenu';

/** Khung chung: skip link, sidebar theo vai trò, thanh trên (tra Mã CBVC, menu người dùng), nội dung. */
export function AppLayout({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const firstRender = useRef(true);

  // Chuyển route SPA → đưa focus về h1 của trang mới (UI-SPEC mục 10.8).
  useEffect(() => {
    setNavOpen(false);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.querySelector<HTMLElement>('main h1')?.focus();
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setNavOpen(false);
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [navOpen]);

  return (
    <div className="flex h-full">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded focus:bg-surface focus:px-3 focus:py-2"
      >
        Bỏ qua tới nội dung chính
      </a>
      <Sidebar open={navOpen} onNavigate={() => setNavOpen(false)} />
      {navOpen && <div aria-hidden="true" className="fixed inset-0 z-10 bg-black/40 xl:hidden" onClick={() => setNavOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-topbar flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Mở menu"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((value) => !value)}
              className="rounded p-2 hover:bg-canvas xl:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <StaffCodeBox />
          </div>
          <UserMenu />
        </header>
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto p-3 focus:outline-none sm:p-6">
          <div className="mx-auto max-w-[1600px]">
            <SystemStatusBanner />
            {children ?? <Outlet />}
          </div>
        </main>
      </div>
    </div>
  );
}
