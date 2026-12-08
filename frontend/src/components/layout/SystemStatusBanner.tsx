import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, TriangleAlert } from 'lucide-react';
import { isGateError, onApiError } from '../../api/client';
import { fetchSystemStatus, SYSTEM_STATUS_QUERY_KEY } from '../../api/system';
import { useAuth } from '../../auth/AuthProvider';
import { CopyButton } from '../ui/CopyButton';
import { useToast } from '../ui/Toast';

/** Chu kỳ thăm dò khi cổng ghi đang đóng (UI-SPEC 5.4). */
export const GATE_POLL_MS = 5_000;
/** Chu kỳ kiểm tra nền khi chưa biết cổng đóng (bắt trường hợp mở trang đúng lúc đang nhập). */
const IDLE_CHECK_MS = 30_000;

let pollMs = GATE_POLL_MS;
/** Chỉnh chu kỳ thăm dò (dùng trong kiểm thử để khỏi chờ 5 s thật). */
export const setGatePollInterval = (ms: number): void => {
  pollMs = ms;
};

export const OPEN_AGAIN_MESSAGE = 'Hệ thống đã sẵn sàng, bạn có thể lưu lại.';

/**
 * Banner cổng ghi. Bật khi client nhận 503 của cổng ghi hoặc khi kiểm tra nền thấy `writeGate ≠ OPEN`;
 * khi bật thì thăm dò `/api/system/status` mỗi 5 s, tự ẩn khi `OPEN` (kèm toast, tải lại mọi dữ liệu).
 */
export function SystemStatusBanner() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [watching, setWatching] = useState(false);

  useEffect(() => onApiError((error) => isGateError(error) && setWatching(true)), []);

  useEffect(() => {
    if (watching) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      fetchSystemStatus().then(
        (status) => status.writeGate !== 'OPEN' && setWatching(true),
        () => undefined,
      );
    }, IDLE_CHECK_MS);
    return () => window.clearInterval(timer);
  }, [watching]);

  const status = useQuery({
    queryKey: SYSTEM_STATUS_QUERY_KEY,
    queryFn: fetchSystemStatus,
    enabled: watching,
    refetchInterval: pollMs,
    retry: false,
  });

  const gate = status.data?.writeGate;
  useEffect(() => {
    if (!watching || gate !== 'OPEN') return;
    setWatching(false);
    queryClient.removeQueries({ queryKey: SYSTEM_STATUS_QUERY_KEY });
    toast.success(OPEN_AGAIN_MESSAGE);
    void queryClient.invalidateQueries();
  }, [watching, gate, queryClient, toast]);

  if (!watching || !status.data || gate === 'OPEN') return null;
  const data = status.data;

  if (data.writeGate === 'RESTORE_FAILED') {
    return (
      <div role="alert" className="sticky top-0 z-banner mb-4 rounded-md border border-danger-200 bg-danger-50 p-3 text-danger-700 shadow-sm">
        <p className="flex items-center gap-2 font-semibold">
          <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
          Hệ thống đang bảo trì do lỗi khôi phục dữ liệu. Vui lòng liên hệ quản trị.
        </p>
        {data.backupPath && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            Bản sao lưu: <code className="font-mono">{data.backupPath}</code>. Chạy <code className="font-mono">{`restore.cmd "${data.backupPath}"`}</code> trên máy chủ.
            <CopyButton label="Sao chép lệnh khôi phục" text={`restore.cmd "${data.backupPath}"`} />
          </p>
        )}
      </div>
    );
  }

  const ownImport = data.writeGate === 'IMPORTING' && pathname === '/import' && data.importedBy === user?.fullName;
  if (ownImport) return null;

  return (
    <div role="status" className="sticky top-0 z-banner mb-4 flex items-center gap-2 rounded-md border border-warn-200 bg-warn-50 p-3 text-warn-800 shadow-sm">
      <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
      {data.writeGate === 'IMPORTING' ? (
        <p>
          Hệ thống đang nhập dữ liệu{data.importedBy ? <> (do <strong>{data.importedBy}</strong> thực hiện)</> : null}. Các thao tác lưu tạm dừng — vui lòng thử lại sau ít phút.
        </p>
      ) : (
        <p>Hệ thống đang khôi phục dữ liệu, vui lòng chờ…</p>
      )}
    </div>
  );
}
