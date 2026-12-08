import type { ReactNode } from 'react';
import { Cake, IdCard, Mail, Phone } from 'lucide-react';
import type { EmployeeDetail } from '../../api/employees';
import { Breadcrumb, type BreadcrumbItem } from '../../components/layout/Breadcrumb';
import { usePageTitle } from '../../components/layout/usePageTitle';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { isoToDisplay } from '../../utils/date';

interface ProfileHeaderProps {
  employee: EmployeeDetail;
  breadcrumb: BreadcrumbItem[];
  /** Vùng nút bên phải (nút `primary` duy nhất). */
  actions?: ReactNode;
}

function QuickInfo({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="text-ink-500 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      {children}
    </li>
  );
}

/**
 * Đầu hồ sơ (UI-SPEC 19.6.2): breadcrumb + thẻ có avatar, `h1` "Mã — Họ tên", chức vụ · khoa/phòng,
 * thông tin nhanh (chỉ hiện mục có giá trị), trạng thái và nút hành động. Dữ liệu lấy từ `EmployeeDetail` đã tải.
 */
export function ProfileHeader({ employee, breadcrumb, actions }: ProfileHeaderProps) {
  const label = `${employee.staffCode} — ${employee.fullName}`;
  usePageTitle(label);
  const working = employee.status === 'WORKING';
  const workplace = [employee.department?.name, employee.unit?.name].filter(Boolean).join(', ');
  const subtitle = [employee.position?.name, workplace].filter(Boolean).join(' · ');
  const avatarClass = 'max-lg:!h-16 max-lg:!w-16 max-lg:!text-2xl';

  return (
    <div className="mb-4">
      <Breadcrumb items={breadcrumb} />
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <Avatar name={employee.fullName} src={employee.photoUrl} seed={employee.id} size={96} alt={`Ảnh đại diện của ${employee.fullName}`} className={avatarClass} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 tabIndex={-1} className="text-2xl font-semibold focus:outline-none">{label}</h1>
              <Badge tone={working ? 'success' : 'neutral'} dot={working}>
                {working ? 'Đang làm việc' : 'Đã nghỉ việc'}
              </Badge>
            </div>
            {subtitle && <p className="mt-1 text-ink-600">{subtitle}</p>}
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-700">
              {employee.phone && <QuickInfo icon={<Phone />}>{employee.phone}</QuickInfo>}
              {employee.email && <QuickInfo icon={<Mail />}>{employee.email}</QuickInfo>}
              {employee.dateOfBirth && (
                <QuickInfo icon={<Cake />}>
                  {isoToDisplay(employee.dateOfBirth)} ({employee.age} tuổi)
                </QuickInfo>
              )}
              {employee.employeeType && <QuickInfo icon={<IdCard />}>{employee.employeeType.name}</QuickInfo>}
            </ul>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full [&>*]:max-sm:flex-1">{actions}</div>}
        </div>
      </Card>
    </div>
  );
}
