import { useState } from 'react';
import { createGroupItem, updateGroupItem, type LookupGroup } from '../../../api/lookupAdmin';
import type { CodeItem } from '../../../api/lookups';
import { Button } from '../../../components/ui/Button';
import { Combobox, type ComboboxOption } from '../../../components/ui/Combobox';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { NumberInput } from '../../../components/ui/NumberInput';
import { Switch } from '../../../components/ui/Switch';
import { toSubmitError, type SubmitError } from '../formErrors';

interface Props {
  group: Exclude<LookupGroup, { kind: 'lookup' }>;
  groupLabel: string;
  /** Có `item` → sửa (mã và đơn vị khóa). */
  item?: CodeItem;
  /** Danh sách đơn vị để chọn (chỉ cho khoa/phòng). */
  unitOptions: ComboboxOption[];
  defaultUnitId: number | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Thêm/sửa một đơn vị hoặc khoa/phòng. Mã không đổi sau khi tạo. */
export function UnitItemModal({ group, groupLabel, item, unitOptions, defaultUnitId, onClose, onSaved }: Props) {
  const [code, setCode] = useState(item?.code ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [sortOrder, setSortOrder] = useState(item ? String(item.sortOrder) : '');
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [unitId, setUnitId] = useState<number | null>(defaultUnitId);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const missing: Record<string, string> = {};
    if (!item && !code.trim()) missing.code = 'Mã là bắt buộc';
    if (!name.trim()) missing.name = 'Tên là bắt buộc';
    if (!item && group.kind === 'department' && unitId === null) missing.unitId = 'Đơn vị là bắt buộc';
    setLocal(missing);
    if (Object.keys(missing).length > 0) return;
    setBusy(true);
    setError(null);
    const order = sortOrder.trim() === '' ? undefined : Number(sortOrder);
    try {
      if (item) {
        await updateGroupItem(group, item.id, { name: name.trim(), sortOrder: order, isActive });
      } else {
        await createGroupItem(group, { code: code.trim(), name: name.trim(), sortOrder: order, isActive, ...(group.kind === 'department' && unitId !== null ? { unitId } : {}) });
      }
      onSaved();
    } catch (cause) {
      setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };

  const fieldError = (key: string) => local[key] ?? error?.fields[key];
  const mapped = ['code', 'name', 'sortOrder', 'unitId'];
  const general = error && !Object.keys(error.fields).some((key) => mapped.includes(key)) ? error.message : null;

  return (
    <Modal
      title={item ? `Sửa mục ${item.name}` : `Thêm vào ${groupLabel}`}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void submit()}>Lưu</Button>
        </>
      }
    >
      <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        {general && <p role="alert" className="text-danger-700">{general}</p>}
        {group.kind === 'department' && (
          <Combobox label="Đơn vị" required clearable={false} options={unitOptions} value={unitId} disabled={Boolean(item)} error={fieldError('unitId')} onChange={(value) => setUnitId(value === null ? null : Number(value))} />
        )}
        <Input label="Mã" required maxLength={50} readOnly={Boolean(item)} className="font-mono" value={code} error={fieldError('code')} hint="Không đổi được sau khi tạo." onChange={(event) => setCode(event.target.value)} />
        <Input label="Tên" required maxLength={200} value={name} error={fieldError('name')} onChange={(event) => setName(event.target.value)} />
        <NumberInput label="Thứ tự" integer value={sortOrder} error={fieldError('sortOrder')} onChange={setSortOrder} />
        <div>
          <Switch label="Hiển thị" checked={isActive} onChange={setIsActive} />
          <p className="text-xs text-ink-600">Tắt = ẩn khỏi danh sách chọn khi nhập mới; hồ sơ cũ vẫn hiện tên.</p>
        </div>
      </form>
    </Modal>
  );
}
