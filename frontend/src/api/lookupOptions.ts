import type { ComboboxOption } from '../components/ui/Combobox';
import type { CodeItem } from './lookups';

/** Mã mục hệ thống "Không" của danh mục Chức vụ. */
export const SYSTEM_POSITION_CODE = 'KHONG';

export const rankText = (rankLevel: number): string => `Cấp ${rankLevel}`;

/**
 * Tùy chọn Combobox cho mục danh mục chung. Chức vụ: phụ đề "Cấp N", "Không" ghim đầu,
 * và với `ranked` chỉ giữ chức vụ có cấp (mục đang được chọn mà không có cấp vẫn phải hiện nên không lọc mục `keep`).
 */
export function lookupOptions(items: CodeItem[] | undefined, type: string, opts: { ranked?: boolean; keep?: number | null } = {}): ComboboxOption[] {
  const isPosition = type === 'POSITION';
  let list = [...(items ?? [])];
  if (isPosition && opts.ranked) list = list.filter((item) => typeof item.rankLevel === 'number' || item.id === opts.keep);
  if (isPosition) {
    const pinned = (item: CodeItem) => (item.code.toUpperCase() === SYSTEM_POSITION_CODE ? 0 : 1);
    const rank = (item: CodeItem) => (opts.ranked ? (item.rankLevel ?? Number.MAX_SAFE_INTEGER) : 0);
    list.sort((a, b) => pinned(a) - pinned(b) || rank(a) - rank(b) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'));
  }
  return list.map((item) => ({
    value: item.id,
    label: item.name,
    code: item.code,
    isActive: item.isActive,
    deleted: item.deleted,
    description: isPosition && typeof item.rankLevel === 'number' ? rankText(item.rankLevel) : undefined,
  }));
}
