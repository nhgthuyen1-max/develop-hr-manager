import { useState } from 'react';
import { downloadLibraryFile } from '../../api/library';
import { errorMessage } from '../../api/errors';
import { isApiError } from '../../api/client';
import { FileTypeIcon } from './FileTypeIcon';
import { useToast } from './Toast';

export const LIBRARY_FILE_MISSING_MESSAGE = 'Không tìm thấy tệp (có thể đã bị xóa)';

/** Liên kết tên tệp thư viện → tải xuống (fetch → blob để bắt 404). */
export function FileStatusLink({ file, truncate = false }: { file: { id: number; name: string }; truncate?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      title={`Tải ${file.name}`}
      className="inline-flex max-w-full items-center gap-1 text-primary-700 hover:underline disabled:opacity-60"
      onClick={(event) => {
        event.stopPropagation();
        setBusy(true);
        downloadLibraryFile(file.id, file.name)
          .catch((cause: unknown) => toast.error(isApiError(cause) && cause.status === 404 ? LIBRARY_FILE_MISSING_MESSAGE : errorMessage(cause)))
          .finally(() => setBusy(false));
      }}
    >
      <FileTypeIcon name={file.name} />
      <span className={truncate ? 'max-w-[12rem] truncate' : undefined}>{file.name}</span>
    </button>
  );
}
