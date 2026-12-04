import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChartColumn, ClipboardCheck, FileSpreadsheet, FolderOpen, History, LayoutList, ListChecks, Scale, Server, Trash2, UserCog, Users, Wrench, type LucideIcon } from 'lucide-react';
import { fetchHealth } from '../../api/health';
import { usePendingBadge } from '../../api/planning';
import { useIsAdmin } from '../../auth/AuthProvider';
import { cn } from '../../utils/cn';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Chỉ sáng khi đường dẫn khớp đúng (vd `/planning` không sáng ở `/planning/pending`). */
  end?: boolean;
}

const MAIN_ITEMS: NavItem[] = [
  { to: '/employees', label: 'Nhân sự', icon: Users },
  { to: '/import', label: 'Nhập từ Excel', icon: FileSpreadsheet },
  { to: '/stats', label: 'Thống kê', icon: ChartColumn },
];

const PLANNING_ITEMS: NavItem[] = [
  { to: '/planning', label: 'Quy hoạch', icon: ListChecks, end: true },
  { to: '/appointment/review', label: 'Rà soát tiêu chuẩn', icon: ClipboardCheck },
  { to: '/library', label: 'Thư viện tệp', icon: FolderOpen },
];

const PENDING_ITEM: NavItem = { to: '/planning/pending', label: 'Chuẩn hóa chức vụ cũ', icon: Wrench };

const ADMIN_ITEMS: NavItem[] = [
  { to: '/admin/functions', label: 'Chức năng', icon: LayoutList },
  { to: '/admin/lookups', label: 'Danh mục', icon: BookOpen },
  { to: '/admin/position-standards', label: 'Tiêu chuẩn chức vụ', icon: Scale },
  { to: '/admin/users', label: 'Tài khoản', icon: UserCog },
  { to: '/admin/audit', label: 'Nhật ký', icon: History },
  { to: '/admin/trash', label: 'Thùng rác', icon: Trash2 },
  { to: '/admin/system', label: 'Hệ thống', icon: Server },
];

/** Chip số chuỗi ghi cũ chờ chuẩn hóa: có chữ, không chỉ dựa vào màu (UI-SPEC 15.3). */
function PendingBadge({ count }: { count: number }) {
  return (
    <span
      aria-label={`${count} chuỗi ghi cũ còn chờ chuẩn hóa`}
      title={`${count} chuỗi ghi cũ còn chờ chuẩn hóa`}
      className="ml-auto rounded-full border border-warn-500 bg-warn-50 px-2 text-xs font-semibold text-warn-800"
    >
      {count}
    </span>
  );
}

function NavGroup({ items, onNavigate, badges = {} }: { items: NavItem[]; onNavigate: () => void; badges?: Record<string, number> }) {
  return (
    <ul className="flex flex-col">
      {items.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'on-dark flex h-10 items-center gap-3 border-l-4 px-4 text-sidebar-text hover:bg-sidebar-active',
                isActive ? 'border-primary-600 bg-sidebar-active' : 'border-transparent',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label}
            {badges[to] !== undefined && <PendingBadge count={badges[to]} />}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const isAdmin = useIsAdmin();
  const pending = usePendingBadge();
  const planningItems = pending.data ? [...PLANNING_ITEMS, PENDING_ITEM] : PLANNING_ITEMS;
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, staleTime: Infinity, retry: false });

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-sidebar flex w-60 flex-col bg-sidebar transition-transform xl:static xl:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
      )}
    >
      <div className="flex h-14 items-center px-4 text-lg font-semibold text-white">HR Manager</div>
      <nav aria-label="Menu chính" className="flex-1 overflow-y-auto">
        <NavGroup items={MAIN_ITEMS} onNavigate={onNavigate} />
        <p className="mt-4 px-4 pb-1 text-xs font-semibold tracking-wide text-gray-400">QUY HOẠCH – BỔ NHIỆM</p>
        <NavGroup items={planningItems} onNavigate={onNavigate} badges={pending.data ? { [PENDING_ITEM.to]: pending.data } : {}} />
        {isAdmin && (
          <>
            <p className="mt-4 px-4 pb-1 text-xs font-semibold tracking-wide text-gray-400">QUẢN TRỊ</p>
            <NavGroup items={ADMIN_ITEMS} onNavigate={onNavigate} />
          </>
        )}
      </nav>
      {health.data && <p className="px-4 py-3 text-xs text-gray-400">Phiên bản {health.data.version}</p>}
    </aside>
  );
}
