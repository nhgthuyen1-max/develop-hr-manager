import { matchPath } from 'react-router-dom';
import { BookOpen, ChartColumn, ClipboardCheck, ClipboardList, Database, FileChartColumn, FileSpreadsheet, FolderOpen, GraduationCap, History, Layers, LayoutDashboard, LayoutList, Link2, ListChecks, Scale, Server, SlidersHorizontal, Trash2, UserCog, Users, Wrench, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Chỉ sáng khi đường dẫn khớp đúng (vd `/planning` không sáng ở `/planning/pending`). */
  end?: boolean;
}

export type NavGroupId = 'personnel' | 'training' | 'planning' | 'admin';

/** Dữ liệu phụ thuộc người dùng quyết định mục nào hiện trong phân hệ. */
export interface NavContext {
  isAdmin: boolean;
  /** Số chuỗi ghi cũ chờ chuẩn hóa; > 0 mới có mục "Chuẩn hóa chức vụ cũ". */
  pending: number;
}

export interface NavGroupDef {
  id: NavGroupId;
  /** Chuỗi tiêu đề nguyên văn (tên truy cập của `h2`). */
  title: string;
  adminOnly?: boolean;
  items: (context: NavContext) => NavItem[];
}

export const PENDING_ITEM: NavItem = { to: '/planning/pending', label: 'Chuẩn hóa chức vụ cũ', icon: Wrench };

const PERSONNEL_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/employees', label: 'Danh sách nhân sự', icon: Users, end: true },
  { to: '/import', label: 'Nhập nhân sự từ Excel', icon: FileSpreadsheet },
  { to: '/employees/missing-info', label: 'Rà soát thông tin còn thiếu', icon: ClipboardList },
  { to: '/stats', label: 'Thống kê', icon: ChartColumn },
];

const TRAINING_ITEMS: NavItem[] = [
  { to: '/training', label: 'Thông tin đào tạo, bồi dưỡng', icon: GraduationCap, end: true },
  { to: '/training/classes', label: 'Thống kê theo lớp', icon: Layers },
  { to: '/training/reports', label: 'Báo cáo năm', icon: FileChartColumn },
];

const PLANNING_ADD_ITEM: NavItem = { to: '/planning', label: 'Thêm chức vụ quy hoạch', icon: ListChecks, end: true };
const STANDARDS_ITEM: NavItem = { to: '/admin/position-standards', label: 'Tiêu chuẩn chức vụ', icon: Scale };
const PLANNING_TAIL_ITEMS: NavItem[] = [{ to: '/appointment/review', label: 'Rà soát tiêu chuẩn', icon: ClipboardCheck }];

const ADMIN_ITEMS: NavItem[] = [
  { to: '/admin/functions', label: 'Chức năng', icon: LayoutList },
  { to: '/admin/catalogs', label: 'Danh mục', icon: BookOpen },
  { to: '/admin/criteria-sources', label: 'Nguồn dữ liệu tiêu chí', icon: Database },
  { to: '/admin/training-links', label: 'Liên kết đào tạo', icon: Link2 },
  { to: '/admin/training-report-config', label: 'Cấu hình báo cáo đào tạo', icon: SlidersHorizontal },
  { to: '/library', label: 'Thư viện tệp', icon: FolderOpen },
  { to: '/admin/users', label: 'Tài khoản', icon: UserCog },
  { to: '/admin/audit', label: 'Nhật ký', icon: History },
  { to: '/admin/trash', label: 'Thùng rác', icon: Trash2 },
  { to: '/admin/system', label: 'Hệ thống', icon: Server },
];

/** Các phân hệ theo thứ tự hiển thị; thêm phân hệ mới chỉ cần thêm một phần tử. */
export const NAV_GROUPS: NavGroupDef[] = [
  { id: 'personnel', title: 'QUẢN LÝ THÔNG TIN NHÂN SỰ', items: () => PERSONNEL_ITEMS },
  { id: 'training', title: 'ĐÀO TẠO, BỒI DƯỠNG', items: () => TRAINING_ITEMS },
  {
    id: 'planning',
    title: 'QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ',
    items: ({ isAdmin, pending }) => [PLANNING_ADD_ITEM, ...(isAdmin ? [STANDARDS_ITEM] : []), ...PLANNING_TAIL_ITEMS, ...(pending > 0 ? [PENDING_ITEM] : [])],
  },
  { id: 'admin', title: 'QUẢN TRỊ PHẦN MỀM', adminOnly: true, items: () => ADMIN_ITEMS },
];

export const ALL_NAV_GROUP_IDS: NavGroupId[] = NAV_GROUPS.map((group) => group.id);

/** Cùng điều kiện với `NavLink` nên khớp `aria-current="page"`. */
export function isItemActive(item: NavItem, pathname: string): boolean {
  return matchPath({ path: item.to, end: !!item.end }, pathname) !== null;
}

/**
 * Phân hệ chứa trang: phân hệ có mục đang sáng; riêng `/employees/*` (hồ sơ, thêm mới, theo mã)
 * và `/training/*` không có mục sáng nhưng vẫn thuộc phân hệ tương ứng.
 */
export function groupOfPath(pathname: string, groups: NavGroupDef[] = NAV_GROUPS): NavGroupId | null {
  const everything: NavContext = { isAdmin: true, pending: 1 };
  const found = groups.find((group) => group.items(everything).some((item) => isItemActive(item, pathname)));
  if (found) return found.id;
  if (matchPath({ path: '/employees/*', end: true }, pathname)) return 'personnel';
  if (matchPath({ path: '/training/*', end: true }, pathname)) return 'training';
  return null;
}
