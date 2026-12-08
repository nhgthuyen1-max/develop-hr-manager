import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu, PanelLeft } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { SystemStatusBanner } from './SystemStatusBanner';
import { StaffCodeBox } from './StaffCodeBox';
import { UserMenu } from './UserMenu';

const SIDEBAR_KEY = 'hr.sidebar';

/** Thu gọn mặc định ở 1024–1279px; lựa chọn của người dùng được nhớ trong trình duyệt (`hr.sidebar`). */
function initialCollapsed(): boolean {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_KEY);
    if (stored === 'collapsed') return true;
    if (stored === 'expanded') return false;
  } catch {
    // localStorage bị chặn: dùng mặc định theo độ rộng.
  }
  return typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px) and (max-width: 1279px)').matches;
}

/** Khung chung: skip link, sidebar theo vai trò, thanh trên (tra Mã CBVC, menu người dùng), nội dung. */
export function AppLayout({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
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

  const toggleCollapsed = () =>
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(SIDEBAR_KEY, value ? 'expanded' : 'collapsed');
      } catch {
        // Không lưu được thì chỉ áp dụng cho phiên này.
      }
      return !value;
    });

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
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded focus:bg-primary-600 focus:px-3 focus:py-2 focus:text-white focus:shadow-md"
      >
        Bỏ qua tới nội dung chính
      </a>
      <Sidebar open={navOpen} collapsed={collapsed} onNavigate={() => setNavOpen(false)} onToggleCollapsed={toggleCollapsed} />
      {navOpen && <div aria-hidden="true" className="fixed inset-0 z-10 bg-slate-900/50 lg:hidden" onClick={() => setNavOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-topbar flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Mở menu"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((value) => !value)}
              className="rounded p-2 hover:bg-surface-muted lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
              onClick={toggleCollapsed}
              className="hidden rounded p-2 text-ink-600 hover:bg-surface-muted lg:inline-flex"
            >
              <PanelLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <StaffCodeBox />
          </div>
          <UserMenu />
        </header>
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto p-3 focus:outline-none sm:p-4 xl:p-6">
          <div className="mx-auto max-w-[1440px]">
            <SystemStatusBanner />
            {children ?? <Outlet />}
          </div>
        </main>
      </div>
    </div>
  );
}
