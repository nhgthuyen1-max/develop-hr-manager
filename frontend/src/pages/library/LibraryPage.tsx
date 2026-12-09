import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { isApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import {
  downloadLibraryFile,
  LIBRARY_EXTENSIONS,
  LIBRARY_QUERY_KEY,
  findLibraryItem,
  renameLibraryFile,
  uploadLibraryFile,
  useLibrary,
  validateLibraryFile,
  type LibraryItem,
} from '../../api/library';
import { useIsAdmin } from '../../auth/AuthProvider';
import { PageHeader } from '../../components/layout/PageHeader';
import { Callout } from '../../components/ui/Callout';
import { Button } from '../../components/ui/Button';
import { ConfirmDeleteDialog } from '../../components/ui/ConfirmDeleteDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LIBRARY_FILE_MISSING_MESSAGE } from '../../components/ui/FileStatusLink';
import { FileTypeIcon, fileTypeLabel } from '../../components/ui/FileTypeIcon';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { VersionConflictDialog } from '../../components/ui/VersionConflictDialog';
import { cn } from '../../utils/cn';
import { formatDateTimeVN } from '../../utils/date';
import { formatBytes } from '../../utils/format';
import { useDebouncedValue } from '../../utils/useDebouncedValue';

const PAGE_SIZE = 50;
const HIGHLIGHT_MS = 2000;
const DUPLICATE_MESSAGE = 'Tệp này đã có trong thư viện, không tải thêm bản sao.';
const NAME_MAX = 255;

const positiveInt = (value: string | null): number => (value && /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : 1);

/** Hộp "Đổi tên hiển thị" (ADMIN): để trống = dùng lại tên gốc; 409 → hộp xung đột phiên bản. */
function RenameDialog({ item, onClose, onSaved }: { item: LibraryItem; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(item);
  const [name, setName] = useState(item.displayName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);

  const save = async () => {
    const trimmed = name.trim();
    if (trimmed.length > NAME_MAX) return setError(`Tên quá dài (tối đa ${NAME_MAX} ký tự)`);
    setBusy(true);
    setError(null);
    try {
      await renameLibraryFile(current.id, trimmed === '' ? null : trimmed, current.version);
      toast.success('Đã đổi tên tệp');
      onSaved();
    } catch (cause) {
      if (isApiError(cause) && cause.status === 409 && cause.code === 'VERSION_CONFLICT') setConflict(true);
      else setError(isApiError(cause) ? (cause.details.displayName ?? cause.message) : errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const reload = async () => {
    setReloading(true);
    try {
      const fresh = await findLibraryItem(current.id);
      void queryClient.invalidateQueries({ queryKey: LIBRARY_QUERY_KEY });
      if (!fresh) {
        toast.error(LIBRARY_FILE_MISSING_MESSAGE);
        onClose();
        return;
      }
      setCurrent(fresh);
      setName(fresh.displayName ?? '');
      setConflict(false);
    } catch (cause) {
      setError(errorMessage(cause));
      setConflict(false);
    } finally {
      setReloading(false);
    }
  };

  return (
    <>
      <Modal
        title="Đổi tên hiển thị"
        size="sm"
        busy={busy}
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose} disabled={busy}>Hủy</Button>
            <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void save()}>Lưu</Button>
          </>
        }
      >
        <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <Input
            label="Tên hiển thị"
            value={name}
            maxLength={NAME_MAX}
            error={error ?? undefined}
            hint={`Để trống để dùng lại tên gốc: ${current.originalName}`}
            onChange={(event) => setName(event.target.value)}
          />
        </form>
      </Modal>
      {conflict && <VersionConflictDialog subject="tệp" busy={reloading} onReload={() => void reload()} onKeep={() => setConflict(false)} />}
    </>
  );
}

/** `/library`: thư viện tệp dùng chung (UI-SPEC 15.10a). */
export function LibraryPage() {
  const toast = useToast();
  const isAdmin = useIsAdmin();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const page = positiveInt(params.get('page'));
  const [searchText, setSearchText] = useState(q);
  const debounced = useDebouncedValue(searchText.trim(), 300);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [pendingReveal, setPendingReveal] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<LibraryItem | null>(null);
  const [deleting, setDeleting] = useState<LibraryItem | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const library = useLibrary({ q: q || undefined, page, pageSize: PAGE_SIZE });
  const rows = useMemo(() => library.data?.data ?? [], [library.data]);

  const updateParams = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };

  // Ô tìm: chờ 300 ms sau lần gõ cuối rồi mới đẩy lên URL (đổi tìm kiếm về trang 1).
  useEffect(() => {
    if (debounced === q) return;
    updateParams({ q: debounced || undefined, page: undefined });
    // updateParams đổi theo params; chỉ chạy khi nội dung ô tìm (đã trễ) đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const highlight = (id: number) => {
    setHighlightId(id);
    window.setTimeout(() => setHighlightId((current) => (current === id ? null : current)), HIGHLIGHT_MS);
  };

  // "Xem tệp có sẵn": đã về trang đầu không tìm kiếm → tô sáng dòng; không có trong trang → hướng dẫn tìm theo tên.
  useEffect(() => {
    if (pendingReveal === null || !library.data || library.isFetching) return;
    if (rows.some((row) => row.id === pendingReveal)) highlight(pendingReveal);
    else toast.info('Tệp có sẵn không nằm ở trang đầu — hãy tìm theo tên tệp.');
    setPendingReveal(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReveal, library.data, library.isFetching]);

  const reveal = (id: number) => {
    if (rows.some((row) => row.id === id)) return highlight(id);
    setSearchText('');
    updateParams({ q: undefined, page: undefined });
    setPendingReveal(id);
  };

  const refresh = () => void queryClient.invalidateQueries({ queryKey: LIBRARY_QUERY_KEY });

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setUploading(true);
    setUploadError(null);
    const problems: string[] = [];
    let added = 0;
    let duplicates = 0;
    let lastDuplicateId: number | null = null;
    let lastAddedId: number | null = null;
    let lastAddedName = '';
    for (const file of files) {
      const invalid = validateLibraryFile(file);
      if (invalid) {
        problems.push(files.length > 1 ? `${file.name}: ${invalid}` : invalid);
        continue;
      }
      try {
        const result = await uploadLibraryFile(file);
        if (result.duplicate) {
          duplicates += 1;
          lastDuplicateId = result.id;
        } else {
          added += 1;
          lastAddedId = result.id;
          lastAddedName = file.name;
        }
      } catch (cause) {
        problems.push(files.length > 1 ? `${file.name}: ${errorMessage(cause)}` : errorMessage(cause));
      }
    }
    setUploading(false);
    if (problems.length > 0) setUploadError(problems.join(' · '));
    if (added > 0 || duplicates > 0) {
      refresh();
      if (added > 0) {
        setSearchText('');
        updateParams({ q: undefined, page: undefined });
        if (lastAddedId !== null) highlight(lastAddedId);
      }
    }
    if (files.length === 1) {
      if (added === 1) toast.success(`Đã thêm vào thư viện: ${lastAddedName}`);
      else if (duplicates === 1 && lastDuplicateId !== null) {
        const id = lastDuplicateId;
        toast.info(DUPLICATE_MESSAGE, { label: 'Xem tệp có sẵn', onClick: () => reveal(id) });
      }
      return;
    }
    if (added > 0 || duplicates > 0) {
      const parts = [`Đã thêm ${added} tệp`];
      if (duplicates > 0) parts.push(`${duplicates} tệp đã có sẵn trong thư viện`);
      if (problems.length > 0) parts.push(`${problems.length} tệp lỗi`);
      toast.info(`${parts.join(', ')}.`);
    }
  };

  const download = async (item: LibraryItem) => {
    try {
      await downloadLibraryFile(item.id, item.name);
    } catch (cause) {
      if (isApiError(cause) && cause.status === 404) {
        toast.error(LIBRARY_FILE_MISSING_MESSAGE);
        refresh();
      } else toast.error(errorMessage(cause));
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void uploadFiles(Array.from(event.dataTransfer.files));
  };

  const columns: TableColumn<LibraryItem>[] = [
    {
      key: 'name',
      header: 'Tên tệp',
      cell: (row) => (
        <span className="flex items-start gap-2 py-1">
          <FileTypeIcon name={row.originalName} className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {row.name}
            {row.displayName && <span className="block text-xs text-ink-600">Tên gốc: {row.originalName}</span>}
          </span>
        </span>
      ),
    },
    { key: 'type', header: 'Loại', cell: (row) => fileTypeLabel(row.originalName) },
    { key: 'size', header: 'Kích thước', align: 'right', nowrap: true, cell: (row) => formatBytes(row.size) },
    { key: 'createdAt', header: 'Ngày tải lên', nowrap: true, cell: (row) => formatDateTimeVN(row.createdAt).slice(0, 10) },
    {
      key: 'actions',
      header: 'Thao tác',
      nowrap: true,
      cell: (row) => (
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" aria-label={`Tải xuống ${row.name}`} onClick={() => void download(row)}>Tải xuống</Button>
          {isAdmin && (
            <>
              <Button size="sm" variant="ghost" aria-label={`Đổi tên ${row.name}`} onClick={() => setRenaming(row)}>Đổi tên</Button>
              <Button size="sm" variant="ghost" aria-label={`Xóa ${row.name}`} onClick={() => setDeleting(row)}>Xóa</Button>
            </>
          )}
        </span>
      ),
    },
  ];

  const uploadButton = (
    <Button variant="primary" loading={uploading} loadingText="Đang tải lên…" icon={<Upload className="h-4 w-4" aria-hidden="true" />} onClick={() => inputRef.current?.click()}>
      Tải tệp lên
    </Button>
  );

  const empty = q ? (
    <EmptyState title="Không tìm thấy tệp phù hợp" action={<Button onClick={() => { setSearchText(''); updateParams({ q: undefined, page: undefined }); }}>Xóa tìm kiếm</Button>} />
  ) : (
    <EmptyState title="Thư viện chưa có tệp nào" description="Tải lên tệp đầu tiên, ví dụ quyết định quy hoạch." action={uploadButton} />
  );

  return (
    <div>
      <PageHeader title="Thư viện tệp" breadcrumb={[{ label: 'Quản trị' }, { label: 'Thư viện tệp' }]} actions={uploadButton} />
      <input
        ref={inputRef}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Chọn tệp để tải lên"
        accept={LIBRARY_EXTENSIONS.map((extension) => `.${extension}`).join(',')}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void uploadFiles(files);
        }}
      />
      <p className="mb-3 text-ink-600">Tệp dùng chung (quyết định, văn bản…). Tìm trước khi tải để tránh trùng.</p>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Input
          label="Tìm theo tên tệp"
          wrapperClassName="w-80 max-w-full"
          placeholder="Tìm theo tên tệp…"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <p className="text-sm text-ink-600">PDF, DOC, DOCX, XLS, XLSX, JPG, PNG · tối đa 10 MB</p>
      </div>
      {uploadError && <Callout tone="danger" className="mb-3">{uploadError}</Callout>}
      <div
        className={cn('rounded-md', dragging && 'ring-2 ring-primary-600')}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <Table
          caption="Danh sách tệp thư viện"
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          loading={library.isPending}
          error={library.isError ? library.error : undefined}
          onRetry={() => void library.refetch()}
          empty={empty}
          rowClassName={(row) => (row.id === highlightId ? 'bg-success-50' : undefined)}
        />
      </div>
      {library.data && library.data.total > 0 && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={library.data.total} pageSizes={[PAGE_SIZE]} onChange={(next) => updateParams({ page: next === 1 ? undefined : String(next) })} />
      )}
      {renaming && <RenameDialog key={renaming.id} item={renaming} onClose={() => setRenaming(null)} onSaved={() => { setRenaming(null); refresh(); }} />}
      {deleting && (
        <ConfirmDeleteDialog target={{ entity: 'libraryFile', id: deleting.id }} title={`Tệp: ${deleting.name}`} onClose={() => setDeleting(null)} onDeleted={refresh} />
      )}
    </div>
  );
}
