import { useState } from 'react';
import { type FunctionSummary, createFunction, slugify, updateFunction } from '../../../api/functionAdmin';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput } from '../../../components/ui/NumberInput';
import { TextArea } from '../../../components/ui/TextArea';
import { hasUnmappedError, toSubmitError, type SubmitError } from '../formErrors';

interface Props {
  /** Có `existing` → sửa (mã chỉ đọc); không có → thêm. */
  existing?: FunctionSummary;
  onClose: () => void;
  onSaved: (saved: FunctionSummary) => void;
}

const KNOWN = ['name', 'code', 'sortOrder', 'description'];

/** Thêm/sửa chức năng: mã tự sinh từ tên, sửa được trước khi lưu, sau đó không đổi. */
export function FunctionFormModal({ existing, onClose, onSaved }: Props) {
  const [name, setName] = useState(existing?.name ?? '');
  const [code, setCode] = useState(existing?.code ?? '');
  const [codeTouched, setCodeTouched] = useState(false);
  const [sortOrder, setSortOrder] = useState(existing ? String(existing.sortOrder) : '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [error, setError] = useState<SubmitError | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const changeName = (value: string) => {
    setName(value);
    if (!existing && !codeTouched) setCode(slugify(value));
  };

  const submit = async () => {
    if (!name.trim()) return setLocalError('Tên chức năng là bắt buộc');
    setLocalError(null);
    setBusy(true);
    setError(null);
    const order = sortOrder.trim() === '' ? undefined : Number(sortOrder);
    try {
      const saved = existing
        ? await updateFunction(existing.id, { name: name.trim(), description: description.trim(), sortOrder: order })
        : await createFunction({ name: name.trim(), code: code.trim() || undefined, description: description.trim() || undefined, sortOrder: order });
      onSaved(saved);
    } catch (cause) {
      setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={existing ? 'Sửa thông tin chức năng' : 'Thêm chức năng'}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void submit()}>Lưu</Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error && hasUnmappedError(error, KNOWN) && <p role="alert" className="text-danger-700">{error.message}</p>}
        <Input label="Tên chức năng" required maxLength={100} value={name} error={localError ?? error?.fields.name} onChange={(event) => changeName(event.target.value)} />
        <Input
          label="Mã chức năng"
          value={code}
          readOnly={Boolean(existing)}
          maxLength={50}
          className="font-mono"
          error={error?.fields.code}
          hint="Mã dùng trong tên tệp biểu mẫu nhập; không đổi được sau khi tạo."
          onChange={(event) => {
            setCodeTouched(true);
            setCode(event.target.value);
          }}
        />
        <NumberInput label="Thứ tự tab" integer value={sortOrder} error={error?.fields.sortOrder} onChange={setSortOrder} />
        <TextArea label="Mô tả" rows={3} maxLength={500} value={description} error={error?.fields.description} onChange={(event) => setDescription(event.target.value)} />
      </form>
    </Modal>
  );
}
