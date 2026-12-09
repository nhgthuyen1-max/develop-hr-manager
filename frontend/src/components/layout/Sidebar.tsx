import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChartColumn, ClipboardCheck, ClipboardList, Database, FileSpreadsheet, FolderOpen, History, LayoutDashboard, LayoutList, ListChecks, PanelLeftClose, PanelLeftOpen, Scale, Server, Trash2, UserCog, Users, Wrench, type LucideIcon } from 'lucide-react';
import { fetchHealth } from '../../api/health';
import { usePendingBadge } from '../../api/planning';
import { useIsAdmin } from '../../auth/AuthProvider';
import { cn } from '../../utils/cn';
import { Badge } from '../ui/Badge';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Chỉ sáng khi đường dẫn khớp đúng (vd `/planning` không sáng ở `/planning/pending`). */
  end?: boolean;
}

const PERSONNEL_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/employees', label: 'Danh sách nhân sự', icon: Users, end: true },
  { to: '/import', label: 'Nhập nhân sự từ Excel', icon: FileSpreadsheet },
  { to: '/employees/missing-info', label: 'Rà soát thông tin còn thiếu', icon: ClipboardList },
  { to: '/stats', label: 'Thống kê', icon: ChartColumn },
];

const PLANNING_ADD_ITEM: NavItem = { to: '/planning', label: 'Thêm chức vụ quy hoạch', icon: ListChecks, end: true };
const STANDARDS_ITEM: NavItem = { to: '/admin/position-standards', label: 'Tiêu chuẩn chức vụ', icon: Scale };
const PLANNING_TAIL_ITEMS: NavItem[] = [
  { to: '/appointment/review', label: 'Rà soát tiêu chuẩn', icon: ClipboardCheck },
];

const PENDING_ITEM: NavItem = { to: '/planning/pending', label: 'Chuẩn hóa chức vụ cũ', icon: Wrench };

const ADMIN_ITEMS: NavItem[] = [
  { to: '/admin/functions', label: 'Chức năng', icon: LayoutList },
  { to: '/admin/catalogs', label: 'Danh mục', icon: BookOpen },
  { to: '/admin/criteria-sources', label: 'Nguồn dữ liệu tiêu chí', icon: Database },
  { to: '/library', label: 'Thư viện tệp', icon: FolderOpen },
  { to: '/admin/users', label: 'Tài khoản', icon: UserCog },
  { to: '/admin/audit', label: 'Nhật ký', icon: History },
  { to: '/admin/trash', label: 'Thùng rác', icon: Trash2 },
  { to: '/admin/system', label: 'Hệ thống', icon: Server },
];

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

/** Một phân hệ: tiêu đề (không phải liên kết) + danh sách mục, ngăn cách bằng đường kẻ. */
function Section({ id, title, collapsed, children }: { id: string; title: string; collapsed: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-4 border-t border-line pt-4 first:mt-0 first:border-t-0 first:pt-0">
      <h2 id={id} className={cn('px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-sidebar-muted', collapsed && 'lg:sr-only')}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function NavGroup({ items, onNavigate, collapsed, badges = {} }: { items: NavItem[]; onNavigate: () => void; collapsed: boolean; badges?: Record<string, number> }) {
  return (
    <ul className="flex flex-col gap-0.5 px-2">
      {items.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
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
            {badges[to] !== undefined && <PendingBadge count={badges[to]} collapsed={collapsed} />}
          </NavLink>
        </li>
      ))}
    </ul>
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
  const pending = usePendingBadge();
  const planningItems = [PLANNING_ADD_ITEM, ...(isAdmin ? [STANDARDS_ITEM] : []), ...PLANNING_TAIL_ITEMS, ...(pending.data ? [PENDING_ITEM] : [])];
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, staleTime: Infinity, retry: false });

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
        <Section id="nav-personnel" title="QUẢN LÝ THÔNG TIN NHÂN SỰ" collapsed={collapsed}>
          <NavGroup items={PERSONNEL_ITEMS} onNavigate={onNavigate} collapsed={collapsed} />
        </Section>
        <Section id="nav-planning" title="QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ" collapsed={collapsed}>
          <NavGroup items={planningItems} onNavigate={onNavigate} collapsed={collapsed} badges={pending.data ? { [PENDING_ITEM.to]: pending.data } : {}} />
        </Section>
        {isAdmin && (
          <Section id="nav-admin" title="QUẢN TRỊ PHẦN MỀM" collapsed={collapsed}>
            <NavGroup items={ADMIN_ITEMS} onNavigate={onNavigate} collapsed={collapsed} />
          </Section>
        )}
      </nav>
      <div className={cn('flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-2', collapsed && 'lg:justify-center lg:px-0')}>
        {health.data && <p className={cn('text-xs text-sidebar-muted', collapsed && 'lg:sr-only')}>Phiên bản {health.data.version}</p>}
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
    </aside>
  );
}
