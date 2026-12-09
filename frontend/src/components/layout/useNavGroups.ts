import { useCallback, useEffect, useRef, useState } from 'react';
import { ALL_NAV_GROUP_IDS, groupOfPath, type NavGroupId } from './navConfig';

/** Khóa `localStorage` lưu danh sách id các phân hệ đang thu (UI-SPEC 24.5). */
export const NAV_COLLAPSED_KEY = 'hr.nav.collapsed';

/** Đọc giá trị đã lưu: JSON hỏng, không phải mảng chuỗi → rỗng (bung hết); id lạ bị lọc, giữ thứ tự chuẩn. */
export function parseCollapsed(raw: string | null, validIds: readonly NavGroupId[] = ALL_NAV_GROUP_IDS): NavGroupId[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === 'string')) return [];
    return validIds.filter((id) => parsed.includes(id));
  } catch {
    return [];
  }
}

function readStored(): NavGroupId[] {
  try {
    return parseCollapsed(window.localStorage.getItem(NAV_COLLAPSED_KEY));
  } catch {
    return []; // localStorage bị chặn: bung hết
  }
}

function writeStored(value: NavGroupId[]) {
  try {
    window.localStorage.setItem(NAV_COLLAPSED_KEY, JSON.stringify(value));
  } catch {
    // Không lưu được thì chỉ giữ trong phiên hiện tại.
  }
}

export interface NavGroupsState {
  isCollapsed: (id: NavGroupId) => boolean;
  toggle: (id: NavGroupId) => void;
  setAllCollapsed: (collapsed: boolean) => void;
  /** Mọi phân hệ đang hiển thị đều đang thu. */
  allCollapsed: boolean;
}

/**
 * Trạng thái thu/bung của các phân hệ sidebar. `visibleIds` là các phân hệ đang render (vai trò hiện tại);
 * id không hiển thị vẫn được nhớ nhưng không tính vào "tất cả". Điều hướng tới trang thuộc một phân hệ
 * đang thu thì phân hệ đó tự bung (chỉ phụ thuộc đường dẫn, nên người dùng tự thu rồi ở nguyên trang thì giữ).
 */
export function useNavGroups(visibleIds: readonly NavGroupId[], pathname: string): NavGroupsState {
  const [collapsed, setCollapsed] = useState<NavGroupId[]>(readStored);
  const [seenPath, setSeenPath] = useState<string | null>(null);
  const persisted = useRef(JSON.stringify(collapsed));

  if (seenPath !== pathname) {
    setSeenPath(pathname);
    const owner = groupOfPath(pathname);
    if (owner && visibleIds.includes(owner) && collapsed.includes(owner)) setCollapsed(collapsed.filter((id) => id !== owner));
  }

  useEffect(() => {
    const raw = JSON.stringify(collapsed);
    if (raw === persisted.current) return;
    persisted.current = raw;
    writeStored(collapsed);
  }, [collapsed]);

  const isCollapsed = useCallback((id: NavGroupId) => collapsed.includes(id), [collapsed]);
  const toggle = useCallback(
    (id: NavGroupId) => setCollapsed((current) => ALL_NAV_GROUP_IDS.filter((g) => (g === id ? !current.includes(g) : current.includes(g)))),
    [],
  );
  const visibleKey = visibleIds.join(',');
  const setAllCollapsed = useCallback(
    (value: boolean) => {
      const visible = visibleKey.split(',');
      setCollapsed((current) => ALL_NAV_GROUP_IDS.filter((g) => (visible.includes(g) ? value : current.includes(g))));
    },
    [visibleKey],
  );
  const allCollapsed = visibleIds.length > 0 && visibleIds.every((id) => collapsed.includes(id));

  return { isCollapsed, toggle, setAllCollapsed, allCollapsed };
}
