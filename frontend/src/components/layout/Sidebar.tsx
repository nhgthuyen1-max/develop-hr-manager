import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChartColumn, ClipboardCheck, Database, FileSpreadsheet, FolderOpen, History, LayoutList, ListChecks, Scale, Server, Trash2, UserCog, Users, Wrench, type LucideIcon } from 'lucide-react';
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

const PERSONNEL_ITEMS: NavItem[] = [
  { to: '/employees', label: 'Danh sách nhân sự', icon: Users },
  { to: '/import', label: 'Nhập nhân sự từ Excel', icon: FileSpreadsheet },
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
  { to: '/admin/lookups', label: 'Danh mục', icon: BookOpen },
  { to: '/admin/criteria-sources', label: 'Nguồn dữ liệu tiêu chí', icon: Database },
  { to: '/library', label: 'Thư viện tệp', icon: FolderOpen },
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

/** Một phân hệ: tiêu đề (không phải liên kết) + danh sách mục, ngăn cách bằng đường kẻ. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-3 border-t border-white/10 pt-3 first:mt-0 first:border-t-0 first:pt-0">
      <h2 id={id} className="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{title}</h2>
      {children}
    </section>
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
  const planningItems = [PLANNING_ADD_ITEM, ...(isAdmin ? [STANDARDS_ITEM] : []), ...PLANNING_TAIL_ITEMS, ...(pending.data ? [PENDING_ITEM] : [])];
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
        <Section id="nav-personnel" title="QUẢN LÝ THÔNG TIN NHÂN SỰ">
          <NavGroup items={PERSONNEL_ITEMS} onNavigate={onNavigate} />
        </Section>
        <Section id="nav-planning" title="QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ">
          <NavGroup items={planningItems} onNavigate={onNavigate} badges={pending.data ? { [PENDING_ITEM.to]: pending.data } : {}} />
        </Section>
        {isAdmin && (
          <Section id="nav-admin" title="QUẢN TRỊ PHẦN MỀM">
            <NavGroup items={ADMIN_ITEMS} onNavigate={onNavigate} />
          </Section>
        )}
      </nav>
      {health.data && <p className="px-4 py-3 text-xs text-gray-400">Phiên bản {health.data.version}</p>}
    </aside>
  );
}
