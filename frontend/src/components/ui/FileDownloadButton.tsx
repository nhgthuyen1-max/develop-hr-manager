import { useState } from 'react';
import { Paperclip } from 'lucide-react';
import { downloadAttachment } from '../../api/files';
import { errorMessage } from '../../api/errors';
import { useToast } from './Toast';

/** Liên kết tải tệp đính kèm (`GET /api/files/:id`) về máy bằng tên gốc. */
export function FileDownloadButton({ fileId, name }: { fileId: number; name?: string | null }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const text = name ?? 'Tệp đính kèm';
  return (
    <button
      type="button"
      disabled={busy}
      title={`Tải ${text}`}
      className="inline-flex items-center gap-1 text-primary-700 hover:underline disabled:opacity-60"
      onClick={(event) => {
        event.stopPropagation();
        setBusy(true);
        downloadAttachment(fileId, name ?? undefined)
          .catch((cause: unknown) => toast.error(errorMessage(cause)))
          .finally(() => setBusy(false));
      }}
    >
      <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
      {text}
    </button>
  );
}
