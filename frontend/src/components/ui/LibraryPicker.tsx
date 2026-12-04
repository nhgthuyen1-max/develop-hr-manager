import { useId, useRef, useState } from 'react';
import { Paperclip, TriangleAlert } from 'lucide-react';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import {
  findLibraryItem,
  LIBRARY_EXTENSIONS,
  uploadLibraryFile,
  useLibrary,
  validateLibraryFile,
  type LibraryItem,
} from '../../api/library';
import { formatDateTimeVN } from '../../utils/date';
import { formatBytes } from '../../utils/format';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { Button } from './Button';
import { ErrorState, Skeleton } from './EmptyState';
import { FileStatusLink } from './FileStatusLink';
import { FileTypeIcon, fileTypeLabel } from './FileTypeIcon';
import { FieldShell, Input } from './Input';
import { Modal } from './Modal';
import { Pagination } from './Pagination';
import { Tabs } from './Tabs';
import { useToast } from './Toast';

/** Tệp thư viện đã chọn: chỉ `id` được gửi lên backend; `name`/`size` để hiển thị. */
export interface LibrarySelection {
  id: number;
  name: string;
  size?: number;
}

const PICKER_PAGE_SIZE = 25;
const DUPLICATE_PICKED_MESSAGE = 'Tệp này đã có trong thư viện nên không tải thêm. Đã chọn tệp có sẵn.';

const toSelection = (item: LibraryItem): LibrarySelection => ({ id: item.id, name: item.name, size: item.size });

interface DialogProps {
  initial: LibrarySelection | null;
  onSelect: (selection: LibrarySelection) => void;
  onClose: () => void;
}

/** Tab 1: tìm + chọn tệp có sẵn (radiogroup). */
function LibraryTab({ selection, onSelectionChange, onConfirm, notice }: {
  selection: LibrarySelection | null;
  onSelectionChange: (value: LibrarySelection) => void;
  onConfirm: () => void;
  notice: string | null;
}) {
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(text.trim(), 300);
  const library = useLibrary({ q: q || undefined, page, pageSize: PICKER_PAGE_SIZE });
  const items = library.data?.data ?? [];
  const pinned = selection !== null && !items.some((item) => item.id === selection.id);

  return (
    <div className="flex flex-col gap-3">
      {notice && <p role="status" className="rounded border border-primary-600 bg-primary-50 p-2 text-sm text-primary-700">{notice}</p>}
      <Input
        label="Tìm theo tên tệp"
        placeholder="Tìm theo tên tệp…"
        autoFocus
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setPage(1);
        }}
      />
      {pinned && <p className="text-sm">Đã chọn: <strong>{selection.name}</strong></p>}
      {library.isError ? (
        <ErrorState title="Không tải được thư viện" error={library.error} onRetry={() => void library.refetch()} />
      ) : library.isPending ? (
        <div role="status" aria-label="Đang tải" className="flex flex-col gap-2">
          {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-8 w-full" />)}
        </div>
      ) : items.length === 0 ? (
        <p className="py-4 text-center text-ink-600">
          {q ? 'Không có tệp phù hợp trong thư viện.' : 'Thư viện chưa có tệp nào. Hãy tải tệp mới.'}
        </p>
      ) : (
        <fieldset role="radiogroup" aria-label="Tệp trong thư viện" className="flex flex-col">
          {items.map((item) => (
            <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 hover:bg-primary-50">
              <input
                type="radio"
                name="library-file"
                checked={selection?.id === item.id}
                onChange={() => onSelectionChange(toSelection(item))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    onSelectionChange(toSelection(item));
                    onConfirm();
                  }
                }}
              />
              <FileTypeIcon name={item.name} />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <span className="text-xs text-ink-600">{fileTypeLabel(item.originalName)}</span>
              <span className="text-xs text-ink-600">{formatBytes(item.size)}</span>
              <span className="text-xs text-ink-600">{formatDateTimeVN(item.createdAt).slice(0, 10)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {library.data && library.data.total > PICKER_PAGE_SIZE && (
        <Pagination page={page} pageSize={PICKER_PAGE_SIZE} total={library.data.total} pageSizes={[PICKER_PAGE_SIZE]} onChange={(next) => setPage(next)} />
      )}
    </div>
  );
}

/** Tab 2: tải tệp mới lên thư viện rồi chọn luôn; trùng nội dung → chọn tệp có sẵn. */
function UploadTab({ onUploaded, onDuplicate }: { onUploaded: (selection: LibrarySelection) => void; onDuplicate: (id: number, fileName: string) => Promise<void> }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const choose = (candidate: File | undefined) => {
    if (!candidate) return;
    const invalid = validateLibraryFile(candidate);
    setError(invalid);
    setFile(invalid ? null : candidate);
  };

  const upload = async () => {
    if (!file) return;
    setError(null);
    setProgress(0);
    try {
      const result = await uploadLibraryFile(file, setProgress);
      if (result.duplicate) await onDuplicate(result.id, file.name);
      else onUploaded({ id: result.id, name: file.name, size: file.size });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  return (
    <div className="flex flex-col gap-3">
      <FieldShell id={inputId} label="Tệp mới" error={error ?? undefined} hint="PDF, DOC, DOCX, XLS, XLSX, JPG, PNG — tối đa 10 MB. Nên tìm trong thư viện trước để tránh trùng.">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          className="sr-only"
          accept={LIBRARY_EXTENSIONS.map((extension) => `.${extension}`).join(',')}
          onChange={(event) => {
            choose(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy} icon={<Paperclip className="h-4 w-4" aria-hidden="true" />} onClick={() => inputRef.current?.click()}>
            Chọn tệp…
          </Button>
          {file && (
            <>
              <span>{file.name} · {formatBytes(file.size)}</span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setFile(null)}>Bỏ chọn</Button>
            </>
          )}
        </div>
      </FieldShell>
      {busy && <progress role="progressbar" aria-label="Đang tải lên" max={100} value={Math.round((progress ?? 0) * 100)} className="h-2 w-full" />}
      <div>
        <Button variant="primary" disabled={!file} loading={busy} loadingText="Đang tải lên…" onClick={() => void upload()}>
          Tải lên và chọn
        </Button>
      </div>
    </div>
  );
}

/** Hộp "Chọn tệp quyết định" (UI-SPEC 15.10b): tab "Chọn từ thư viện" mặc định, tab "Tải tệp mới". */
export function LibraryPickerDialog({ initial, onSelect, onClose }: DialogProps) {
  const toast = useToast();
  const [tab, setTab] = useState<'library' | 'upload'>('library');
  const [selection, setSelection] = useState<LibrarySelection | null>(initial);
  const [notice, setNotice] = useState<string | null>(null);

  const confirm = () => selection && onSelect(selection);
  const handleDuplicate = async (id: number, uploadedName: string) => {
    // Backend chỉ trả `id`: tra tên tệp có sẵn trong thư viện; không thấy thì dùng tên tệp vừa chọn.
    let item: LibraryItem | null = null;
    try {
      item = await findLibraryItem(id);
    } catch (cause) {
      if (isApiError(cause) && cause.isNetworkError) throw cause;
    }
    setSelection(item ? toSelection(item) : { id, name: uploadedName });
    setNotice(DUPLICATE_PICKED_MESSAGE);
    setTab('library');
  };

  return (
    <Modal
      title="Chọn tệp quyết định"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" disabled={selection === null} onClick={confirm}>Chọn tệp</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Tabs
          label="Nguồn tệp"
          idPrefix="library-picker"
          value={tab}
          onChange={(key) => setTab(key as 'library' | 'upload')}
          items={[{ key: 'library', label: 'Chọn từ thư viện' }, { key: 'upload', label: 'Tải tệp mới' }]}
        />
        <div role="tabpanel" id={`library-picker-panel-${tab}`} aria-labelledby={`library-picker-tab-${tab}`}>
          {tab === 'library' ? (
            <LibraryTab selection={selection} onSelectionChange={(value) => { setSelection(value); setNotice(null); }} onConfirm={confirm} notice={notice} />
          ) : (
            <UploadTab
              onDuplicate={handleDuplicate}
              onUploaded={(created) => {
                toast.success('Đã thêm vào thư viện và chọn tệp');
                onSelect(created);
              }}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}

interface LibraryPickerProps {
  value: LibrarySelection | null;
  onChange: (value: LibrarySelection | null) => void;
  label?: string;
  disabled?: boolean;
  error?: string;
  /** Mục quy hoạch từng có tệp nhưng tệp đã bị xóa khỏi thư viện. */
  missing?: boolean;
}

/** Ô "Tệp quyết định": chưa chọn → nút mở hộp chọn; đã chọn → tên + Tải xuống + Đổi tệp + Gỡ tệp. */
export function LibraryPicker({ value, onChange, label = 'Tệp quyết định', disabled, error, missing }: LibraryPickerProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const openButton = (text: string) => (
    <Button disabled={disabled} onClick={() => setOpen(true)}>{text}</Button>
  );

  return (
    <FieldShell id={id} label={label} error={error} hint={value || missing ? undefined : 'Ưu tiên chọn tệp đã có trong thư viện.'}>
      <div id={id} className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
        {value ? (
          <>
            <FileStatusLink file={value} />
            {value.size !== undefined && <span className="text-sm text-ink-600">{formatBytes(value.size)}</span>}
            {!disabled && (
              <>
                {openButton('Đổi tệp')}
                <Button size="sm" variant="ghost" onClick={() => onChange(null)}>Gỡ tệp</Button>
              </>
            )}
          </>
        ) : missing ? (
          <>
            <span className="inline-flex items-center gap-1 rounded border border-warn-500 bg-warn-50 px-2 py-1 text-sm text-warn-800">
              <TriangleAlert className="h-4 w-4" aria-hidden="true" />
              Tệp đã bị xóa khỏi thư viện
            </span>
            {openButton('Chọn tệp khác')}
          </>
        ) : (
          openButton('Chọn tệp từ thư viện…')
        )}
      </div>
      {open && (
        <LibraryPickerDialog
          initial={value}
          onClose={() => setOpen(false)}
          onSelect={(selection) => {
            setOpen(false);
            onChange(selection);
          }}
        />
      )}
    </FieldShell>
  );
}
