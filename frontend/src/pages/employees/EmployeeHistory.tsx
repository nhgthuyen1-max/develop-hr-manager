import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchEmployeeAudit, type AuditAction, type AuditRow } from '../../api/audit';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Drawer } from '../../components/ui/Drawer';
import { Pagination } from '../../components/ui/Pagination';
import { Table, type TableColumn } from '../../components/ui/Table';
import { formatDateTimeVN } from '../../utils/date';

export const ACTION_LABEL: Record<AuditAction, string> = {
  CREATE: 'Tạo',
  UPDATE: 'Sửa',
  DELETE: 'Xóa',
  RESTORE: 'Khôi phục',
  PURGE: 'Xóa vĩnh viễn',
  IMPORT: 'Nhập Excel',
  IMPORT_ROLLBACK: 'Hoàn tác nhập Excel',
  LOGIN_FAILED: 'Đăng nhập sai',
  BACKUP: 'Sao lưu',
};
export const ENTITY_LABEL: Record<string, string> = {
  employee: 'Hồ sơ',
  record: 'Bản ghi chức năng',
  function: 'Chức năng',
  field: 'Trường',
  catalog: 'Danh mục',
  catalogItem: 'Mục danh mục',
  lookup: 'Danh mục chung',
  unit: 'Đơn vị',
  department: 'Khoa/phòng',
  user: 'Tài khoản',
  import: 'Phiên nhập',
  backup: 'Sao lưu',
  libraryFile: 'Tệp thư viện',
  planningEntry: 'Mục quy hoạch',
  criteriaSource: 'Nguồn tiêu chí',
  positionStandard: 'Tiêu chuẩn chức vụ',
  dataConversion: 'Chuyển đổi dữ liệu',
};

/** Khóa JSON của nhật ký → nhãn tiếng Việt hay gặp (khóa khác hiện nguyên). */
const KEY_LABEL: Record<string, string> = {
  staffCode: 'Mã CBVC',
  fullName: 'Họ tên',
  photoFileId: 'Ảnh đại diện',
  functionId: 'Chức năng',
  fileName: 'Tên tệp',
  target: 'Đối tượng nhập',
  mode: 'Chế độ nhập',
  created: 'Thêm mới',
  updated: 'Cập nhật',
  unchanged: 'Không đổi',
  skipped: 'Bỏ qua',
  backupId: 'Mã bản sao lưu',
  reason: 'Lý do',
  message: 'Thông báo',
  row: 'Dòng lỗi',
  method: 'Cách hoàn tác',
};

const ACTION_TONE: Record<AuditAction, BadgeTone> = {
  CREATE: 'success',
  UPDATE: 'info',
  DELETE: 'danger',
  RESTORE: 'success',
  PURGE: 'danger',
  IMPORT: 'info',
  IMPORT_ROLLBACK: 'warn',
  LOGIN_FAILED: 'warn',
  BACKUP: 'neutral',
};

/** Chip hành động nhật ký (tông theo mức nghiêm trọng, luôn có chữ). */
export function ActionBadge({ action }: { action: AuditAction }) {
  return <Badge tone={ACTION_TONE[action] ?? 'neutral'}>{ACTION_LABEL[action] ?? action}</Badge>;
}

const show = (value: unknown): string => (value === null || value === undefined || value === '' ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value));

export interface ChangedValue {
  key: string;
  before: unknown;
  after: unknown;
}

/** Các khóa có giá trị khác nhau giữa `before` và `after`. */
export function changedValues(row: Pick<AuditRow, 'before' | 'after'>): ChangedValue[] {
  const before = row.before ?? {};
  const after = row.after ?? {};
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map((key) => ({ key, before: before[key], after: after[key] }));
}

/** Tóm tắt trong cột "Chi tiết": lần đổi mã hiện "Mã CBVC: CB001 → CB100". */
export function staffCodeChange(row: AuditRow): string | null {
  const before = row.before?.staffCode;
  const after = row.after?.staffCode;
  return row.entity === 'employee' && row.action === 'UPDATE' && typeof before === 'string' && typeof after === 'string' && before !== after ? `Mã CBVC: ${before} → ${after}` : null;
}

/** Bảng trước/sau của một dòng nhật ký; `extra` hiện phía trên bảng (liên kết, ghi chú). */
export function DiffDialog({ row, onClose, extra }: { row: AuditRow; onClose: () => void; extra?: ReactNode }) {
  const changes = changedValues(row);
  return (
    <Drawer title="Thay đổi" size="md" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Đóng</Button>}>
      {extra}
      {changes.length === 0 ? (
        <p>Không có chi tiết thay đổi.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Giá trị trước và sau khi thay đổi</caption>
          <thead>
            <tr className="text-ink-600">
              <th scope="col" className="py-1 pr-3">Trường</th>
              <th scope="col" className="py-1 pr-3">Trước</th>
              <th scope="col" className="py-1">Sau</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.key} className="border-t border-line align-top">
                <th scope="row" className="py-1 pr-3 font-medium">{KEY_LABEL[change.key] ?? change.key}</th>
                <td className="py-1 pr-3 break-words">{show(change.before)}</td>
                <td className="py-1 break-words">{show(change.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Drawer>
  );
}

/** Tab "Lịch sử thay đổi" của một hồ sơ (chỉ ADMIN). */
export function EmployeeHistory({ employeeId }: { employeeId: number }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [viewing, setViewing] = useState<AuditRow | null>(null);
  const history = useQuery({
    queryKey: ['audit', 'employee', employeeId, page, pageSize],
    queryFn: () => fetchEmployeeAudit(employeeId, page, pageSize),
    placeholderData: keepPreviousData,
  });

  const columns: TableColumn<AuditRow>[] = [
    { key: 'time', header: 'Thời điểm', nowrap: true, cell: (row) => formatDateTimeVN(row.createdAt) },
    { key: 'user', header: 'Người thực hiện', cell: (row) => row.userFullName ?? row.username ?? '—' },
    { key: 'action', header: 'Hành động', cell: (row) => <ActionBadge action={row.action} /> },
    { key: 'entity', header: 'Đối tượng', cell: (row) => ENTITY_LABEL[row.entity] ?? row.entity },
    {
      key: 'detail',
      header: 'Chi tiết',
      cell: (row) => {
        const codeChange = staffCodeChange(row);
        return (
          <span className="flex flex-wrap items-center gap-2">
            {codeChange && <span className="font-mono text-sm">{codeChange}</span>}
            {changedValues(row).length > 0 && (
              <button type="button" className="text-primary-700 hover:underline" onClick={() => setViewing(row)}>
                Xem thay đổi
              </button>
            )}
          </span>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-2">
      <Table
        caption="Lịch sử thay đổi"
        columns={columns}
        rows={history.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={history.isPending || history.isPlaceholderData}
        skeletonRows={3}
        error={history.isError ? history.error : undefined}
        onRetry={() => void history.refetch()}
        empty={<EmptyState title="Chưa có thay đổi nào" />}
      />
      {history.data && history.data.total > 0 && (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={history.data.total}
          onChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
        />
      )}
      {viewing && <DiffDialog row={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
