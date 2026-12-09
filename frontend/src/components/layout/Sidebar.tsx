import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { fetchHealth } from '../../api/health';
import { usePendingBadge } from '../../api/planning';
import { useIsAdmin } from '../../auth/AuthProvider';
import { cn } from '../../utils/cn';
import { Badge } from '../ui/Badge';
import { isItemActive, NAV_GROUPS, type NavGroupDef, type NavItem } from './navConfig';
import { useNavGroups } from './useNavGroups';

/** Huy hiệu số chuỗi ghi cũ chờ chuẩn hóa: có chữ, không chỉ dựa vào màu (UI-SPEC 15.3). Thu gọn → chấm số nhỏ góc icon. */
function PendingBadge({ count, collapsed }: { count: number; collapsed: boolean }) {
  const label = `${count} chuỗi ghi cũ còn chờ chuẩn hóa`;
  return (
    <span aria-label={label} title={label} className={cn('ml-auto', collapsed && 'lg:absolute lg:right-1 lg:top-0.5 lg:ml-0')}>
      <Badge tone="warn" size="sm" className={cn(collapsed && 'lg:px-1 lg:text-[10px] lg:leading-4')}>
        {count}
      </Badge>
    </span>
  );
}

const pendingLabel = (count: number) => `${count} chuỗi ghi cũ còn chờ chuẩn hóa`;

interface SidebarGroupProps {
  group: NavGroupDef;
  items: NavItem[];
  pathname: string;
  /** Rail 72px (chỉ có tác dụng từ 1024px). */
  collapsed: boolean;
  /** Phân hệ đang thu. */
  folded: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  /** Số chuỗi chờ chuẩn hóa: hiện ở tiêu đề phân hệ Quy hoạch khi thu (không giấu cảnh báo). */
  pendingCount?: number;
}

/** Một phân hệ: tiêu đề là nút thu/bung (UI-SPEC 24.3), danh sách mục; khi thu chỉ còn mục đang sáng. */
function SidebarGroup({ group, items, pathname, collapsed, folded, onToggle, onNavigate, pendingCount = 0 }: SidebarGroupProps) {
  const headingId = `nav-${group.id}`;
  const listId = `${headingId}-list`;
  const showPending = folded && pendingCount > 0;
  return (
    <section aria-labelledby={headingId} className="relative mt-4 border-t border-line pt-4 first:mt-0 first:border-t-0 first:pt-0">
      <h2 id={headingId}>
        <button
          type="button"
          aria-expanded={!folded}
          aria-controls={listId}
          title={collapsed ? group.title : undefined}
          onClick={onToggle}
          className={cn(
            'flex min-h-10 w-full items-center gap-2 rounded-md px-4 text-left text-xs font-semibold uppercase tracking-wide text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-text focus-visible:bg-sidebar-hover focus-visible:text-sidebar-text lg:min-h-8',
            collapsed && 'lg:min-h-6 lg:justify-center lg:px-0',
            showPending && 'pr-14',
          )}
        >
          <span className={cn('flex-1', collapsed && 'lg:sr-only')}>{group.title}</span>
          <ChevronDown
            aria-hidden="true"
            className={cn('h-4 w-4 shrink-0 text-ink-500 transition-transform duration-150 motion-reduce:transition-none', folded && '-rotate-90')}
          />
        </button>
      </h2>
      {showPending && (
        <span
          aria-label={pendingLabel(pendingCount)}
          title={pendingLabel(pendingCount)}
          className={cn('pointer-events-none absolute right-9 top-4 mt-1', collapsed && 'lg:right-1 lg:top-3 lg:mt-0')}
        >
          <Badge tone="warn" size="sm" className={cn(collapsed && 'lg:px-1 lg:text-[10px] lg:leading-4')}>
            {pendingCount}
          </Badge>
        </span>
      )}
      <ul id={listId} className={cn('flex-col gap-0.5 px-2', folded && !items.some((item) => isItemActive(item, pathname)) ? 'hidden' : 'flex')}>
        {items.map((item) => (
          <li key={item.to} hidden={folded && !isItemActive(item, pathname)}>
            <NavItemLink item={item} collapsed={collapsed} onNavigate={onNavigate} badge={!folded && item.to === '/planning/pending' && pendingCount > 0 ? pendingCount : undefined} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function NavItemLink({ item, collapsed, onNavigate, badge }: { item: NavItem; collapsed: boolean; onNavigate: () => void; badge?: number }) {
  const { to, label, icon: Icon, end } = item;
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      title={label}
      className={({ isActive }) =>
        cn(
          'relative flex h-9 items-center gap-3 rounded-md px-3 text-base font-medium transition-colors',
          collapsed && 'lg:justify-center lg:px-0',
          isActive ? 'bg-sidebar-active font-semibold text-primary-700' : 'text-sidebar-text hover:bg-sidebar-hover',
        )
      }
    >
      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      <span className={cn('truncate', collapsed && 'lg:sr-only')}>{label}</span>
      {badge !== undefined && <PendingBadge count={badge} collapsed={collapsed} />}
    </NavLink>
  );
}

interface SidebarProps {
  /** Ngăn kéo đang mở (< 1024px). */
  open: boolean;
  /** Chế độ thu gọn 72px (chỉ có tác dụng từ 1024px trở lên). */
  collapsed: boolean;
  onNavigate: () => void;
  onToggleCollapsed: () => void;
}

export function Sidebar({ open, collapsed, onNavigate, onToggleCollapsed }: SidebarProps) {
  const isAdmin = useIsAdmin();
  const { pathname } = useLocation();
  const pending = usePendingBadge();
  const pendingCount = pending.data ?? 0;
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, staleTime: Infinity, retry: false });
  const groups = NAV_GROUPS.filter((group) => isAdmin || !group.adminOnly);
  const nav = useNavGroups(groups.map((group) => group.id), pathname);
  const [announcement, setAnnouncement] = useState('');
  const toggleAll = () => {
    const next = !nav.allCollapsed;
    nav.setAllCollapsed(next);
    setAnnouncement(next ? 'Đã thu gọn tất cả phân hệ' : 'Đã bung tất cả phân hệ');
  };
  const allLabel = nav.allCollapsed ? 'Bung tất cả phân hệ' : 'Thu gọn tất cả phân hệ';
  const AllIcon = nav.allCollapsed ? ChevronsUpDown : ChevronsDownUp;

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-sidebar flex w-64 flex-col border-r border-line bg-sidebar transition-transform lg:static lg:translate-x-0 lg:transition-[width]',
        collapsed ? 'lg:w-[72px]' : 'lg:w-64',
        open ? 'translate-x-0 shadow-lg lg:shadow-none' : '-translate-x-full',
      )}
    >
      <div className={cn('flex h-14 shrink-0 items-center gap-3 border-b border-line px-4', collapsed && 'lg:justify-center lg:px-0')}>
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-600 text-sm font-semibold text-white">HR</span>
        <span className={cn('text-lg font-semibold text-ink-900', collapsed && 'lg:sr-only')}>HR Manager</span>
      </div>
      <nav aria-label="Menu chính" className="flex-1 overflow-y-auto py-4">
        {groups.map((group) => (
          <SidebarGroup
            key={group.id}
            group={group}
            items={group.items({ isAdmin, pending: pendingCount })}
            pathname={pathname}
            collapsed={collapsed}
            folded={nav.isCollapsed(group.id)}
            onToggle={() => nav.toggle(group.id)}
            onNavigate={onNavigate}
            pendingCount={group.id === 'planning' ? pendingCount : 0}
          />
        ))}
      </nav>
      <div className={cn('flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-2', collapsed && 'lg:justify-center lg:px-0')}>
        {health.data && <p className={cn('text-xs text-sidebar-muted', collapsed && 'lg:sr-only')}>Phiên bản {health.data.version}</p>}
        <div className={cn('flex items-center gap-1', collapsed && 'lg:flex-col')}>
          <button
            type="button"
            aria-label={allLabel}
            title={allLabel}
            onClick={toggleAll}
            className="inline-flex h-8 w-8 items-center justify-center rounded text-ink-600 hover:bg-sidebar-hover"
          >
            <AllIcon className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            onClick={onToggleCollapsed}
            className="hidden h-8 w-8 items-center justify-center rounded text-ink-600 hover:bg-sidebar-hover lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" /> : <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />}
          </button>
        </div>
        <p role="status" aria-label="Thông báo thanh bên" data-testid="sidebar-status" className="sr-only">{announcement}</p>
      </div>
    </aside>
  );
}
