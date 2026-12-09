import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FunctionDefinition } from '../../api/functions';

export interface DeepLinkRecord {
  functionId: number;
  recordId: number;
}

interface Options {
  /** Các khóa tab cố định hợp lệ (vd `planning`, `info1`). */
  staticTabs: readonly string[];
  definitions: FunctionDefinition[];
  /** Định nghĩa chức năng đã tải xong (mới dò được `?tab=<mã chức năng>`). */
  ready: boolean;
  enabled: boolean;
  onTab: (key: string) => void;
}

/**
 * Đường dẫn sâu (UI-SPEC 15.12, 21.7): `?tab=planning` | `?tab=<mã chức năng>` | `?tab=fn-<id chức năng>` [`&recordId=<id>`].
 * Mở đúng tab một lần; trả về bản ghi cần tự mở hộp Sửa (nếu có `recordId`).
 */
export function useDeepLinkTab({ staticTabs, definitions, ready, enabled, onTab }: Options): DeepLinkRecord | null {
  const [params] = useSearchParams();
  const requested = params.get('tab');
  const rawRecord = params.get('recordId');
  const recordId = rawRecord && /^\d+$/.test(rawRecord) ? Number(rawRecord) : null;
  const applied = useRef(false);
  const definition = requested ? definitions.find((candidate) => candidate.code === requested || `fn-${candidate.id}` === requested) : undefined;

  useEffect(() => {
    if (applied.current || !enabled || !requested) return;
    if (staticTabs.includes(requested)) {
      applied.current = true;
      onTab(requested);
    } else if (ready) {
      applied.current = true;
      if (definition) onTab(`fn-${definition.id}`);
    }
    // onTab đổi theo state của trang; chỉ áp dụng một lần khi đủ dữ liệu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ready, requested, definition]);

  return definition && recordId !== null ? { functionId: definition.id, recordId } : null;
}
