import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createCatalog, fetchCatalog, updateCatalog, type LookupCatalog } from '../../../api/catalogs';
import { GATE_ERROR_CODES, GATE_SAVE_MESSAGE, isApiError } from '../../../api/client';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput } from '../../../components/ui/NumberInput';
import { Switch } from '../../../components/ui/Switch';
import { TextArea } from '../../../components/ui/TextArea';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { toSubmitError, type SubmitError } from '../formErrors';
import { CATALOG_CODE_PATTERN, slugifyCatalogCode } from './catalogCode';

interface Props {
  /** Có = sửa (mã khóa); không có = tạo mới. */
  catalog?: LookupCatalog;
  onClose: () => void;
  onSaved: (saved: LookupCatalog, created: boolean) => void;
}

const CODE_MESSAGE = 'Mã gồm chữ in hoa A–Z, số và dấu _, bắt đầu bằng chữ, dài 2–50 ký tự.';
const MAX_REACHED = /tối đa/i;

/** Modal tạo/sửa danh mục (UI-SPEC 20.4): mã tự sinh từ tên khi tạo (sửa được), khóa sau khi tạo. */
export function CatalogModal({ catalog, onClose, onSaved }: Props) {
  const editing = catalog !== undefined;
  const [current, setCurrent] = useState(catalog);
  const [name, setName] = useState(catalog?.name ?? '');
  const [code, setCode] = useState(catalog?.code ?? '');
  const [codeTouched, setCodeTouched] = useState(false);
  const [description, setDescription] = useState(catalog?.description ?? '');
  const [sortOrder, setSortOrder] = useState(catalog ? String(catalog.sortOrder) : '');
  const [isActive, setIsActive] = useState(catalog?.isActive ?? true);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);

  const snapshot = (...parts: unknown[]) => JSON.stringify(parts);
  const initial = useRef(snapshot(catalog?.name ?? '', catalog?.code ?? '', catalog?.description ?? '', catalog ? String(catalog.sortOrder) : '', catalog?.isActive ?? true));
  const dirty = snapshot(name, code, description, sortOrder, isActive) !== initial.current;
  const [confirmClose, setConfirmClose] = useState(false);
  /** Esc/Hủy/X: đã sửa dở thì hỏi lại trước khi bỏ. */
  const requestClose = () => (dirty ? setConfirmClose(true) : onClose());

  const isSystem = current?.isSystem === true;
  const changeName = (value: string) => {
    setName(value);
    if (!editing && !codeTouched) setCode(slugifyCatalogCode(value));
  };

  const validate = (): boolean => {
    const problems: Record<string, string> = {};
    if (!name.trim() || name.trim().length > 100) problems.name = 'Nhập tên danh mục (tối đa 100 ký tự).';
    if (!editing && !CATALOG_CODE_PATTERN.test(code.trim().toUpperCase())) problems.code = CODE_MESSAGE;
    if (description.length > 500) problems.description = 'Mô tả tối đa 500 ký tự.';
    const order = sortOrder.trim() === '' ? undefined : Number(sortOrder);
    if (editing && order !== undefined && (!Number.isInteger(order) || order < 0)) problems.sortOrder = 'Thứ tự phải là số nguyên không âm.';
    setLocal(problems);
    return Object.keys(problems).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    setError(null);
    try {
      const text = description.trim();
      const saved = current
        ? await updateCatalog(current.id, {
            name: name.trim(),
            description: text === '' ? null : text,
            ...(sortOrder.trim() === '' ? {} : { sortOrder: Number(sortOrder) }),
            ...(isSystem ? {} : { isActive }),
            version: current.version,
          })
        : await createCatalog({ name: name.trim(), code: code.trim().toUpperCase(), ...(text === '' ? {} : { description: text }) });
      onSaved(saved, !current);
    } catch (cause) {
      if (isApiError(cause) && cause.status === 409 && cause.code === 'VERSION_CONFLICT') setConflict(true);
      else setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };

  const reload = async () => {
    if (!current) return;
    setReloading(true);
    try {
      const fresh = await fetchCatalog(current.id);
      setCurrent(fresh);
      setName(fresh.name);
      setDescription(fresh.description ?? '');
      setSortOrder(String(fresh.sortOrder));
      setIsActive(fresh.isActive);
      setConflict(false);
    } catch (cause) {
      setError(toSubmitError(cause));
      setConflict(false);
    } finally {
      setReloading(false);
    }
  };

  const fieldError = (key: string) => local[key] ?? error?.fields[key];
  const mapped = ['code', 'name', 'description', 'sortOrder'];
  const hasFieldError = error !== null && Object.keys(error.fields).some((key) => mapped.includes(key));
  const limitReached = error !== null && error.status === 409 && MAX_REACHED.test(error.message);
  const general = error && !hasFieldError ? (error.status === 503 && GATE_ERROR_CODES.includes(error.code) ? GATE_SAVE_MESSAGE : error.message) : null;
  const inTrash = (text: string | undefined) => text !== undefined && /Thùng rác/.test(text);
  const trashLink = (
    <Link to="/admin/trash" className="ml-1 underline">
      Mở Thùng rác
    </Link>
  );

  return (
    <>
      <Modal
        title={editing ? 'Sửa danh mục' : 'Tạo danh mục'}
        size="md"
        busy={busy}
        onClose={requestClose}
        footer={
          <>
            <Button onClick={requestClose} disabled={busy}>Hủy</Button>
            <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void submit()}>Lưu</Button>
          </>
        }
      >
        <form className="flex flex-col gap-3" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {limitReached && <Callout tone="warn">Đã đạt tối đa 200 danh mục. Hãy xóa hoặc ẩn danh mục không dùng.</Callout>}
          {general && !limitReached && <Callout tone="danger">{general}</Callout>}
          <Input label="Tên danh mục" required maxLength={100} value={name} error={fieldError('name')} onChange={(event) => changeName(event.target.value)} />
          {inTrash(error?.fields.name) && <p className="text-sm text-ink-600">Danh mục cùng tên đang ở Thùng rác — khôi phục thay vì tạo mới.{trashLink}</p>}
          <div className="flex flex-col gap-1">
            <Input
              label="Mã danh mục"
              required
              maxLength={50}
              className="font-mono"
              readOnly={editing}
              value={code}
              error={fieldError('code')}
              hint={editing ? 'Mã không đổi được sau khi tạo vì các trường liên kết dùng mã này.' : 'Dùng chữ in hoa, số và dấu _, bắt đầu bằng chữ.'}
              onChange={(event) => {
                setCodeTouched(true);
                setCode(event.target.value.toUpperCase());
              }}
            />
            {!editing && (
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-ink-600" aria-live="polite">
                  Mã sẽ là: <code className="font-mono">{code.trim() || '—'}</code>
                </p>
                {codeTouched && (
                  <Button size="sm" variant="ghost" onClick={() => { setCode(slugifyCatalogCode(name)); setCodeTouched(false); }}>
                    Sinh lại từ tên
                  </Button>
                )}
              </div>
            )}
            {inTrash(error?.fields.code) && <p className="text-sm text-ink-600">Mã đã được dùng, có thể bởi danh mục đã xóa — xem Thùng rác.{trashLink}</p>}
          </div>
          <TextArea label="Mô tả" rows={3} maxLength={500} value={description} error={fieldError('description')} onChange={(event) => setDescription(event.target.value)} />
          {editing && (
            <>
              <NumberInput label="Thứ tự" integer value={sortOrder} error={fieldError('sortOrder')} onChange={setSortOrder} />
              {isSystem ? (
                <p className="text-sm text-ink-600">Danh mục hệ thống luôn hiển thị</p>
              ) : (
                <Switch label="Hiển thị" checked={isActive} onChange={setIsActive} />
              )}
            </>
          )}
        </form>
      </Modal>
      {confirmClose && (
        <Modal
          title="Bạn có thay đổi chưa lưu"
          size="sm"
          role="alertdialog"
          onClose={() => setConfirmClose(false)}
          footer={
            <>
              <Button variant="danger-ghost" onClick={onClose}>Bỏ thay đổi</Button>
              <Button variant="primary" onClick={() => setConfirmClose(false)}>Tiếp tục sửa</Button>
            </>
          }
        >
          <p>Đóng lúc này sẽ bỏ các thay đổi chưa lưu của danh mục.</p>
        </Modal>
      )}
      {conflict && <VersionConflictDialog subject="danh mục" busy={reloading} onReload={() => void reload()} onKeep={() => setConflict(false)} />}
    </>
  );
}

