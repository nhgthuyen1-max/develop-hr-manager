import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, ChevronDown, ContactRound, MapPin } from 'lucide-react';
import { isApiError } from '../../api/client';
import { employeeQueryKey, fetchEmployee, type EmployeeDetail, type Ref } from '../../api/employees';
import { useFunctions } from '../../api/functions';
import { PLANNING_MAX_ENTRIES, useLoadedPlanningCount } from '../../api/planning';
import { useEmployeeCourses } from '../../api/training';
import { useLoadedRecordLists } from '../../api/records';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDeleteDialog } from '../../components/ui/ConfirmDeleteDialog';
import { ErrorState, SkeletonAvatar, SkeletonCard, SkeletonText } from '../../components/ui/EmptyState';
import { panelId, tabId, Tabs, type TabItem } from '../../components/ui/Tabs';
import { countPendingPosition } from '../../features/dynamic/pendingPosition';
import { RecordTab } from '../../features/dynamic/RecordTab';
import { useDeepLinkTab } from './deepLink';
import { PlanningTab } from './planning/PlanningTab';
import { TrainingTab } from './training/TrainingTab';
import { cn } from '../../utils/cn';
import { isoToDisplay } from '../../utils/date';
import { rememberProfile } from '../../utils/recentProfiles';
import { ResourceNotFound } from '../errors/ErrorPages';
import { ProfileHeader } from './ProfileHeader';
import { EmployeeHistory } from './EmployeeHistory';
import { INFO_TABS, type EmployeeFieldSpec } from './employeeForm';
import { linkButtonClass } from './List';

const TAB_PREFIX = 'employee-view';
const INFO_TAB = 'info';
const HISTORY_TAB = 'history';
const PLANNING_TAB = 'planning';
const TRAINING_TAB = 'training';
const STATIC_TABS = [INFO_TAB, TRAINING_TAB, PLANNING_TAB, HISTORY_TAB] as const;
const NOT_FOUND_DESCRIPTION = 'Không tìm thấy hồ sơ (có thể đã bị xóa).';

const GROUP_ICON: Record<string, ReactNode> = {
  'Định danh & công tác': <Briefcase />,
  'Liên hệ & giấy tờ': <ContactRound />,
  'Địa chỉ & phân nhóm': <MapPin />,
};

const Dash = () => (
  <span aria-label="Chưa có dữ liệu" className="text-ink-500">
    —
  </span>
);

function refText(ref: Ref | null | undefined): ReactNode {
  if (!ref) return <Dash />;
  return (
    <>
      {ref.name}
      {ref.deleted && <span className="ml-1 text-ink-500">(đã xóa)</span>}
    </>
  );
}

/** Giá trị chỉ đọc của một trường thông tin chung. */
function fieldValue(employee: EmployeeDetail, spec: EmployeeFieldSpec): ReactNode {
  const record = employee as unknown as Record<string, unknown>;
  const value = record[spec.key];
  switch (spec.kind) {
    case 'unit':
    case 'department':
    case 'lookup':
      return refText(record[spec.key.replace(/Id$/, '')] as Ref | null);
    case 'gender':
      return value === 'MALE' ? 'Nam' : value === 'FEMALE' ? 'Nữ' : <Dash />;
    case 'status':
      return value === 'LEFT' ? 'Nghỉ việc' : 'Đang làm việc';
    case 'date':
      return value ? (
        <>
          {isoToDisplay(String(value))}
          {spec.key === 'dateOfBirth' && <span className="ml-1 text-ink-500">({employee.age} tuổi)</span>}
        </>
      ) : (
        <Dash />
      );
    default:
      return value ? <span className={cn(spec.kind === 'multiline' && 'whitespace-pre-wrap')}>{String(value)}</span> : <Dash />;
  }
}

function InfoPanel({ employee }: { employee: EmployeeDetail }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {INFO_TABS.flatMap((tab) => tab.groups).map((group, index) => (
        <Card key={group.title} role="region" aria-label={group.title}>
          <CardHeader as="h2" title={group.title} icon={GROUP_ICON[group.title]} divider />
          <dl className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {index === 0 && (
              <div>
                <dt className="text-sm text-ink-600">Mã CBVC</dt>
                <dd className="font-mono">{employee.staffCode}</dd>
              </div>
            )}
            {group.fields
              .filter((spec) => spec.key !== 'leftDate' || employee.status === 'LEFT')
              .map((spec) => (
                <div key={spec.key} className={cn('min-w-0 break-words', spec.kind === 'multiline' && 'sm:col-span-2 lg:col-span-1 xl:col-span-2')}>
                  <dt className="text-sm text-ink-600">{spec.label}</dt>
                  <dd>{fieldValue(employee, spec)}</dd>
                </div>
              ))}
          </dl>
        </Card>
      ))}
    </div>
  );
}

/** `/employees/:id`: xem hồ sơ chỉ đọc (thông tin chung, tab chức năng, lịch sử cho ADMIN). */
export function EmployeeViewPage() {
  const params = useParams();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const query = useQuery({ queryKey: employeeQueryKey(id), queryFn: () => fetchEmployee(id), enabled: valid });

  if (!valid || (isApiError(query.error) && query.error.status === 404)) {
    return <ResourceNotFound title="Không tìm thấy hồ sơ" description={NOT_FOUND_DESCRIPTION} />;
  }
  if (query.isError) return <ErrorState title="Không tải được hồ sơ" error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) {
    return (
      <>
        <PageHeader title="Hồ sơ nhân sự" breadcrumb={[{ label: 'Nhân sự' }, { label: 'Danh sách', to: '/employees' }, { label: 'Hồ sơ nhân sự' }]} />
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">Đang tải dữ liệu…</span>
          <Card className="flex items-center gap-4 p-5">
            <SkeletonAvatar size={96} />
            <SkeletonText lines={3} className="flex-1" />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonCard lines={6} />
            <SkeletonCard lines={6} />
          </div>
        </div>
      </>
    );
  }
  return <EmployeeView employee={query.data} />;
}

function EmployeeView({ employee }: { employee: EmployeeDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAdmin = useIsAdmin();
  const functions = useFunctions();
  const definitions = functions.data ?? [];
  const lists = useLoadedRecordLists(employee.id, definitions.map((definition) => definition.id));
  const planningCount = useLoadedPlanningCount(employee.id);
  const trainingCourses = useEmployeeCourses(employee.id);
  const [tab, setTab] = useState(INFO_TAB);
  const [visited, setVisited] = useState<Set<string>>(() => new Set([INFO_TAB]));
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    rememberProfile({ id: employee.id, staffCode: employee.staffCode, fullName: employee.fullName });
  }, [employee.id, employee.staffCode, employee.fullName]);

  const changeTab = (key: string) => {
    setTab(key);
    setVisited((current) => new Set(current).add(key));
  };

  const deepRecord = useDeepLinkTab({ staticTabs: STATIC_TABS, definitions, ready: functions.isSuccess, enabled: true, onTab: changeTab });

  const items: TabItem[] = [
    { key: INFO_TAB, label: 'Thông tin chung' },
    ...definitions.map((definition) => {
      const records = lists.get(definition.id);
      const warn = records && countPendingPosition(definition, records) > 0 ? ' ⚠' : '';
      return { key: `fn-${definition.id}`, label: records === undefined ? definition.name : `${definition.name} (${records.length})${warn}` };
    }),
    { key: TRAINING_TAB, label: trainingCourses.data ? `Đào tạo, bồi dưỡng (${trainingCourses.data.length})` : 'Đào tạo, bồi dưỡng' },
    { key: PLANNING_TAB, label: planningCount === undefined ? 'Quy hoạch' : `Quy hoạch (${planningCount}/${PLANNING_MAX_ENTRIES})` },
    ...(isAdmin ? [{ key: HISTORY_TAB, label: 'Lịch sử thay đổi' }] : []),
  ];
  const label = `${employee.staffCode} — ${employee.fullName}`;

  return (
    <>
      <ProfileHeader
        employee={employee}
        breadcrumb={[{ label: 'Nhân sự' }, { label: 'Danh sách', to: '/employees' }, { label }]}
        actions={
          <>
            <Link to={`/employees/${employee.id}/edit`} className={linkButtonClass(true)}>
              Sửa hồ sơ
            </Link>
            {isAdmin && (
              <div className="relative">
                <Button aria-haspopup="menu" aria-expanded={menuOpen} icon={<ChevronDown className="h-4 w-4" aria-hidden="true" />} onClick={() => setMenuOpen((open) => !open)}>
                  Thêm
                </Button>
                {menuOpen && (
                  <ul role="menu" className="absolute right-0 z-popover mt-1 min-w-40 rounded-md border border-line bg-surface py-1 shadow-lg">
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        className="w-full px-3 py-2 text-left text-danger-700 hover:bg-danger-50"
                        onClick={() => {
                          setMenuOpen(false);
                          setDeleting(true);
                        }}
                      >
                        Xóa hồ sơ
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}
          </>
        }
      />

      <div>
        <div className="min-w-0">
          <Tabs label="Nhóm thông tin hồ sơ" idPrefix={TAB_PREFIX} items={items} value={tab} onChange={changeTab} />
          <div role="tabpanel" id={panelId(TAB_PREFIX, INFO_TAB)} aria-labelledby={tabId(TAB_PREFIX, INFO_TAB)} hidden={tab !== INFO_TAB} className="pt-4">
            <InfoPanel employee={employee} />
          </div>
          {definitions
            .filter((definition) => visited.has(`fn-${definition.id}`))
            .map((definition) => {
              const key = `fn-${definition.id}`;
              return (
                <div key={key} role="tabpanel" id={panelId(TAB_PREFIX, key)} aria-labelledby={tabId(TAB_PREFIX, key)} hidden={tab !== key} className="pt-4">
                  <RecordTab employeeId={employee.id} employee={employee} definition={definition} readOnly openRecordId={deepRecord?.functionId === definition.id ? deepRecord.recordId : undefined} />
                </div>
              );
            })}
          {visited.has(TRAINING_TAB) && (
            <div role="tabpanel" id={panelId(TAB_PREFIX, TRAINING_TAB)} aria-labelledby={tabId(TAB_PREFIX, TRAINING_TAB)} hidden={tab !== TRAINING_TAB} className="pt-4">
              <TrainingTab employee={employee} />
            </div>
          )}
          {visited.has(PLANNING_TAB) && (
            <div role="tabpanel" id={panelId(TAB_PREFIX, PLANNING_TAB)} aria-labelledby={tabId(TAB_PREFIX, PLANNING_TAB)} hidden={tab !== PLANNING_TAB} className="pt-4">
              <PlanningTab employee={employee} readOnly />
            </div>
          )}
          {isAdmin && visited.has(HISTORY_TAB) && (
            <div role="tabpanel" id={panelId(TAB_PREFIX, HISTORY_TAB)} aria-labelledby={tabId(TAB_PREFIX, HISTORY_TAB)} hidden={tab !== HISTORY_TAB} className="pt-4">
              <EmployeeHistory employeeId={employee.id} />
            </div>
          )}
        </div>
      </div>

      {deleting && (
        <ConfirmDeleteDialog
          target={{ entity: 'employee', id: employee.id }}
          title={`hồ sơ ${label}`}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            // Đánh dấu cũ nhưng không tải lại ngay (trang này sắp đóng): lần mở sau sẽ gặp 404.
            void queryClient.invalidateQueries({ queryKey: employeeQueryKey(employee.id), refetchType: 'none' });
            void queryClient.invalidateQueries({ queryKey: ['employees'] });
            navigate('/employees');
          }}
        />
      )}
    </>
  );
}
