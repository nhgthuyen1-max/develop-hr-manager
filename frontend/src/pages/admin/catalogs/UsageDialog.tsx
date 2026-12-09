import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Database, LayoutList, Scale, Users } from 'lucide-react';
import { isApiError, type ApiError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import { useCatalogs, type UsageEntry, type UsageList } from '../../../api/catalogs';
import { useFunctions } from '../../../api/functions';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Modal } from '../../../components/ui/Modal';
import { Skeleton } from '../../../components/ui/EmptyState';

/** Lấy `{usages, more}` từ `details` lồng của lỗi 409 (không có thì danh sách rỗng). */
export function usageListOf(error: ApiError): UsageList {
  const raw = error.rawDetails;
  if (raw && typeof raw === 'object' && Array.isArray((raw as { usages?: unknown }).usages)) {
    // `FIELD_IN_USE` trả danh sách chuỗi mô tả sẵn; các lỗi khác trả đối tượng theo `kind`.
    const { usages, more } = raw as { usages: Array<UsageEntry | string>; more?: number };
    return { usages: usages.map((entry) => (typeof entry === 'string' ? { kind: 'text', label: entry } : entry)), more: typeof more === 'number' ? more : 0 };
  }
  return { usages: [], more: 0 };
}

interface Row {
  key: string;
  icon: ReactNode;
  text: string;
  to?: string;
}

const ICON = 'h-4 w-4 shrink-0 text-ink-600';
const COUNT_ICONS: Record<string, { icon: ReactNode; to?: string }> = {
  employees: { icon: <Users className={ICON} aria-hidden="true" /> },
  planning: { icon: <Scale className={ICON} aria-hidden="true" />, to: '/planning' },
  standards: { icon: <Scale className={ICON} aria-hidden="true" />, to: '/admin/position-standards' },
  ranks: { icon: <Database className={ICON} aria-hidden="true" />, to: '/admin/criteria-sources' },
  experience: { icon: <Database className={ICON} aria-hidden="true" />, to: '/admin/criteria-sources' },
  records: { icon: <LayoutList className={ICON} aria-hidden="true" /> },
  items: { icon: <BookOpen className={ICON} aria-hidden="true" /> },
  courses: { icon: <LayoutList className={ICON} aria-hidden="true" /> },
};

/** Dự phòng: kind lạ vẫn hiện được (nhãn/thông điệp nếu có), không để trắng hộp thoại. */
const fallbackText = (usage: { label?: unknown; message?: unknown }): string =>
  typeof usage.label === 'string' ? usage.label : typeof usage.message === 'string' ? usage.message : 'Một nơi dùng khác';

/** Một dòng nơi dùng theo `kind` (UI-SPEC 20.7). Tra mã danh mục và id chức năng từ tên để làm liên kết [Mở]. */
function toRow(usage: UsageEntry, index: number, catalogCodeByName: Map<string, string>, functionIdByName: Map<string, number>): Row {
  const key = `${usage.kind}-${index}`;
  if (usage.kind === 'catalogField') {
    const u = usage as { catalog: string; field: string };
    const code = catalogCodeByName.get(u.catalog);
    return { key, icon: <BookOpen className={ICON} aria-hidden="true" />, text: `Danh mục ${u.catalog} › trường ${u.field}`, to: code ? `/admin/catalogs?c=${encodeURIComponent(code)}&tab=fields` : undefined };
  }
  if (usage.kind === 'functionField') {
    const u = usage as { function: string; field: string };
    const id = functionIdByName.get(u.function);
    return { key, icon: <LayoutList className={ICON} aria-hidden="true" />, text: `Chức năng ${u.function} › trường ${u.field}`, to: id ? `/admin/functions/${id}` : '/admin/functions' };
  }
  if (usage.kind === 'criteriaSource') {
    const u = usage as { criterion: string; function: string };
    return { key, icon: <Scale className={ICON} aria-hidden="true" />, text: `Nguồn tiêu chí ${u.criterion} (chức năng ${u.function})`, to: '/admin/criteria-sources' };
  }
  const known = COUNT_ICONS[usage.kind];
  const count = (usage as { count?: unknown }).count;
  const label = (usage as { label?: unknown }).label;
  const text = typeof count === 'number' && typeof label === 'string' ? `${count} ${label}` : fallbackText(usage as { label?: unknown; message?: unknown });
  return { key, icon: known?.icon ?? <Database className={ICON} aria-hidden="true" />, text, to: known?.to };
}

export interface UsageDialogProps {
  /** Tiêu đề, vd `Không thể xóa danh mục "Xếp loại lương"`; chế độ xem: `Nơi dùng "Xếp loại lương"`. */
  title: string;
  /** Không có = đang tải (chế độ xem nơi dùng). */
  list?: UsageList;
  /** `true`: mở từ "Xem nơi dùng" (không có Callout chặn, nút Đóng là nút chính). */
  viewOnly?: boolean;
  /** Ẩn thay vì xóa (nút chính); không truyền = đối tượng không ẩn được (danh mục hệ thống, xóa trường). */
  onHide?: () => Promise<void>;
  /** Đối tượng đã ẩn từ trước: thay nút bằng chữ "Đã ẩn sẵn". */
  alreadyHidden?: boolean;
  onClose: () => void;
}

/** Hộp thoại nơi dùng (409 khi xóa, hoặc "Xem nơi dùng"): liệt kê nơi dùng và gợi ý ẩn thay vì xóa (UI-SPEC 20.7). */
export function UsageDialog({ title, list, viewOnly = false, onHide, alreadyHidden = false, onClose }: UsageDialogProps) {
  const catalogs = useCatalogs();
  const functions = useFunctions();
  const [hiding, setHiding] = useState(false);
  const [hideError, setHideError] = useState<string | null>(null);
  const titleFocus = useRef<HTMLDivElement>(null);

  const catalogCodeByName = new Map((catalogs.data ?? []).map((c) => [c.name, c.code]));
  const functionIdByName = new Map((functions.data ?? []).map((f) => [f.name, f.id]));
  const rows = (list?.usages ?? []).map((usage, index) => toRow(usage, index, catalogCodeByName, functionIdByName));
  const total = rows.length + (list?.more ?? 0);

  const hide = async () => {
    if (!onHide) return;
    setHiding(true);
    setHideError(null);
    try {
      await onHide();
      onClose();
    } catch (cause) {
      setHideError(isApiError(cause) ? errorMessage(cause) : 'Không ẩn được. Thử lại sau.');
    } finally {
      setHiding(false);
    }
  };

  const showHide = !viewOnly && onHide !== undefined && !alreadyHidden;
  return (
    <Modal
      title={title}
      role="alertdialog"
      size="md"
      busy={hiding}
      initialFocusRef={titleFocus}
      onClose={onClose}
      footer={
        <>
          {alreadyHidden && !viewOnly && <span className="mr-auto self-center text-ink-600">Đã ẩn sẵn</span>}
          <Button variant={showHide ? 'secondary' : 'primary'} disabled={hiding} onClick={onClose}>Đóng</Button>
          {showHide && <Button variant="primary" loading={hiding} loadingText="Đang ẩn…" onClick={() => void hide()}>Ẩn thay vì xóa</Button>}
        </>
      }
    >
      <div ref={titleFocus} tabIndex={-1} className="space-y-3 focus:outline-none">
        {!viewOnly && (
          <Callout tone="warn">
            Đang được dùng ở {total > 0 ? `${total} nơi` : 'nơi khác'}.{' '}
            {onHide || alreadyHidden
              ? 'Bạn có thể ẩn để không chọn được cho dữ liệu mới, hoặc gỡ các liên kết rồi xóa.'
              : 'Hãy gỡ các liên kết rồi xóa lại.'}
          </Callout>
        )}
        {hideError && <Callout tone="danger">{hideError}</Callout>}
        {list === undefined ? (
          <div role="status" aria-busy="true" className="space-y-2">
            <span className="sr-only">Đang tải nơi dùng…</span>
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        ) : rows.length === 0 ? (
          <p>{viewOnly ? 'Chưa được dùng ở đâu. Bạn có thể xóa.' : 'Không có thông tin nơi dùng.'}</p>
        ) : (
          <div>
            <h3 className="mb-1 text-sm font-semibold text-ink-600">Nơi đang dùng</h3>
            <ul aria-label="Nơi đang dùng" className="divide-y divide-line rounded border border-line">
              {rows.map((row) => (
                <li key={row.key} className="flex items-center gap-2 px-3 py-2">
                  {row.icon}
                  <span className="min-w-0 flex-1">{row.text}</span>
                  {row.to && <Link to={row.to} onClick={onClose} className="shrink-0 text-primary-700 hover:underline" aria-label={`Mở: ${row.text}`}>Mở</Link>}
                </li>
              ))}
            </ul>
            {(list.more ?? 0) > 0 && <p className="mt-2 text-ink-600">… và {list.more} nơi khác</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
