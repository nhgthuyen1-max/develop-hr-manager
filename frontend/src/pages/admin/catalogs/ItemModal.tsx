import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  createCatalogItem, fetchCatalogItems, updateCatalogItem, type CatalogDetail, type ItemWrite,
} from '../../../api/catalogs';
import { GATE_ERROR_CODES, GATE_SAVE_MESSAGE, isApiError } from '../../../api/client';
import type { LookupItem } from '../../../api/lookups';
import { Button } from '../../../components/ui/Button';
import { Callout } from '../../../components/ui/Callout';
import { Drawer } from '../../../components/ui/Drawer';
import { Input } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { Switch } from '../../../components/ui/Switch';
import { useUnsavedChangesGuard } from '../../../components/ui/UnsavedChangesGuard';
import { VersionConflictDialog } from '../../../components/ui/VersionConflictDialog';
import { buildZod, toFormValues, toRecordData, type FieldValue, type InputField, type RecordFormValues } from '../../../features/dynamic/buildZod';
import { FieldInput } from '../../../features/dynamic/FieldInput';
import { useDependentOptions } from '../../../features/dynamic/useDependentOptions';
import { toSubmitError, type SubmitError } from '../formErrors';

interface Props {
  catalog: CatalogDetail;
  /** Có `item` → sửa (mã khóa). */
  item?: LookupItem;
  onClose: () => void;
  onSaved: (saved: LookupItem, created: boolean) => void;
}

const FORM_ID = 'catalog-item-form';
const BASE_KEYS = ['code', 'name', 'sortOrder', 'rankLevel'];

/**
 * `data` gửi lên (quy tắc M2, UI-SPEC 20.5): khi sửa, giữ NGUYÊN mọi khóa đang có (kể cả của trường đã xóa/không hiện trong form),
 * ghi đè các khóa người dùng sửa, bỏ khóa trường bị xóa trống và không bao giờ gửi khóa `lookup_attr` (chỉ đọc).
 */
export function buildItemData(fields: InputField[], values: RecordFormValues, existing: Record<string, unknown> = {}): Record<string, unknown> {
  const data: Record<string, unknown> = { ...existing };
  for (const field of fields) delete data[field.key];
  return { ...data, ...toRecordData(fields, values) };
}

/** Drawer thêm/sửa biểu ghi danh mục: Mã/Tên/Thứ tự/Hiển thị (+ Cấp bậc cho Chức vụ) và "Thông tin riêng" bằng bộ nhập dùng chung. */
export function ItemModal({ catalog, item, onClose, onSaved }: Props) {
  const editing = item !== undefined;
  const fields = catalog.fields as InputField[];
  const [current, setCurrent] = useState(item);
  const [code, setCode] = useState(item?.code ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [sortOrder, setSortOrder] = useState(item ? String(item.sortOrder) : '');
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [rankLevel, setRankLevel] = useState(typeof item?.rankLevel === 'number' ? String(item.rankLevel) : '');
  const [values, setValues] = useState<RecordFormValues>(() => toFormValues(fields, item?.data));
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<SubmitError | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const invalidDates = useRef(new Set<string>());
  const snapshot = (...parts: unknown[]) => JSON.stringify(parts);
  const initial = useRef(snapshot(item?.code ?? '', item?.name ?? '', item ? String(item.sortOrder) : '', item?.isActive ?? true, typeof item?.rankLevel === 'number' ? String(item.rankLevel) : '', values));
  const dirty = snapshot(code, name, sortOrder, isActive, rankLevel, values) !== initial.current;
  const guard = useUnsavedChangesGuard(dirty);

  const schema = useMemo(() => buildZod(fields), [fields]);
  const setValue = (key: string, value: FieldValue) => setValues((previous) => ({ ...previous, [key]: value }));
  const dependent = useDependentOptions(fields, { getValues: () => values, setValue });
  const context = { fields, values };

  const isPosition = catalog.code === 'POSITION';
  const isSystem = current?.isSystem === true;
  const hadRank = typeof current?.rankLevel === 'number';

  const validate = (): boolean => {
    const problems: Record<string, string> = {};
    if (!editing && !code.trim()) problems.code = 'Mã là bắt buộc';
    else if (code.trim().length > 50) problems.code = 'Mã tối đa 50 ký tự';
    if (!name.trim()) problems.name = 'Tên là bắt buộc';
    else if (name.trim().length > 200) problems.name = 'Tên tối đa 200 ký tự';
    const rank = rankLevel.trim() === '' ? null : Number(rankLevel);
    if (isPosition && rank !== null && (!Number.isInteger(rank) || rank < 1 || rank > 20)) problems.rankLevel = 'Cấp bậc từ 1 đến 20';
    const parsed = schema.safeParse(values);
    if (!parsed.success) for (const issue of parsed.error.issues) problems[String(issue.path[0])] ??= issue.message;
    for (const field of fields) if (invalidDates.current.has(field.key)) problems[field.key] = `${field.label}: ngày không hợp lệ (dd/MM/yyyy)`;
    setLocal(problems);
    return Object.keys(problems).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    setError(null);
    const data = buildItemData(fields, values, current?.data);
    const rank = rankLevel.trim() === '' ? null : Number(rankLevel);
    const order = sortOrder.trim() === '' ? undefined : Number(sortOrder);
    try {
      if (current) {
        const rankChanged = isPosition && !current.isSystem && rank !== (typeof current.rankLevel === 'number' ? current.rankLevel : null);
        const body: ItemWrite = { name: name.trim(), sortOrder: order, isActive, data, version: current.version, ...(rankChanged ? { rankLevel: rank } : {}) };
        onSaved(await updateCatalogItem(catalog.code, current.id, body), false);
      } else {
        const created = await createCatalogItem(catalog.code, { code: code.trim(), name: name.trim(), sortOrder: order, isActive, data });
        // Backend chỉ nhận cấp bậc khi sửa (PATCH) nên gán sau khi tạo.
        const saved = isPosition && rank !== null ? await updateCatalogItem(catalog.code, created.id, { rankLevel: rank }) : created;
        onSaved(saved, true);
      }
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
      const fresh = (await fetchCatalogItems(catalog.code)).find((candidate) => candidate.id === current.id);
      if (!fresh) {
        setError({ message: 'Biểu ghi không còn tồn tại (có thể đã bị xóa).', fields: {}, status: 404, code: 'NOT_FOUND' });
      } else {
        setCurrent(fresh);
        setName(fresh.name);
        setSortOrder(String(fresh.sortOrder));
        setIsActive(fresh.isActive);
        setRankLevel(typeof fresh.rankLevel === 'number' ? String(fresh.rankLevel) : '');
        setValues(toFormValues(fields, fresh.data));
        setError(null);
      }
      setConflict(false);
    } catch (cause) {
      setError(toSubmitError(cause));
      setConflict(false);
    } finally {
      setReloading(false);
    }
  };

  const keyOf = (detailKey: string) => (detailKey.startsWith('data.') ? detailKey.slice(5) : detailKey);
  const serverErrors = Object.fromEntries(Object.entries(error?.fields ?? {}).map(([detailKey, message]) => [keyOf(detailKey), message]));
  const fieldError = (key: string) => local[key] ?? serverErrors[key];
  const known = new Set([...BASE_KEYS, ...fields.map((field) => field.key)]);
  const unmapped = error !== null && !Object.keys(serverErrors).some((key) => known.has(key));
  const general = error && unmapped ? (error.status === 503 && GATE_ERROR_CODES.includes(error.code) ? GATE_SAVE_MESSAGE : error.message) : null;
  const leftover = Object.entries(serverErrors).filter(([key]) => !known.has(key)).map(([, message]) => message);

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <>
      <Drawer
        title={editing ? `Sửa biểu ghi — ${current?.code}` : `Thêm biểu ghi — ${catalog.name}`}
        size="md"
        busy={busy}
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose} disabled={busy}>Hủy</Button>
            <Button variant="primary" type="submit" form={FORM_ID} loading={busy} loadingText="Đang lưu…">Lưu</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate className="flex flex-col gap-3" onKeyDown={onKeyDown} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {(general || leftover.length > 0) && <Callout tone="danger">{general ?? leftover.join('. ')}</Callout>}
          <Input label="Mã" required maxLength={50} className="font-mono" readOnly={editing} value={code} error={fieldError('code')} hint={editing ? 'Không đổi được sau khi tạo.' : undefined} onChange={(event) => setCode(event.target.value)} />
          <Input label="Tên" required maxLength={200} value={name} error={fieldError('name')} onChange={(event) => setName(event.target.value)} />
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <NumberInput label="Thứ tự" integer value={sortOrder} error={fieldError('sortOrder')} onChange={setSortOrder} />
            <Switch label="Hiển thị" checked={isActive} disabled={isSystem} title={isSystem ? 'Mục hệ thống, không ẩn được' : undefined} onChange={setIsActive} />
          </div>
          {isPosition && (
            <div>
              <NumberInput
                label="Cấp bậc"
                integer
                value={isSystem ? '' : rankLevel}
                disabled={isSystem}
                error={fieldError('rankLevel')}
                onChange={setRankLevel}
                hint={
                  isSystem
                    ? 'Mục "Không" không có cấp bậc.'
                    : 'Cấp 1 thấp nhất. Ví dụ: Điều dưỡng trưởng = 1, Phó trưởng khoa = 2, Trưởng khoa = 3, Phó giám đốc = 4, Giám đốc = 5. Để trống nếu chức vụ này không dùng để quy hoạch (vd Nhân viên).'
                }
              />
              {hadRank && rankLevel.trim() === '' && !isSystem && (
                <Callout tone="warn" className="mt-1">Chức vụ không còn cấp bậc sẽ không chọn được khi quy hoạch/rà soát; các mục quy hoạch cũ vẫn giữ.</Callout>
              )}
            </div>
          )}
          {fields.length > 0 && (
            <>
              <h3 className="mt-2 border-t border-line pt-3 text-sm font-semibold text-ink-600">Thông tin riêng</h3>
              {fields.map((field) => (
                <FieldInput
                  key={field.key}
                  id={`item-${field.key}`}
                  field={field}
                  value={values[field.key] ?? null}
                  error={fieldError(field.key)}
                  context={context}
                  note={dependent.noteFor(field.key)}
                  excludeItemId={current?.id}
                  onChange={(value) => dependent.change(field.key, value, (next) => setValue(field.key, next))}
                  onDateValidity={(valid) => {
                    if (valid) invalidDates.current.delete(field.key);
                    else invalidDates.current.add(field.key);
                  }}
                />
              ))}
            </>
          )}
        </form>
      </Drawer>
      {guard.dialog}
      {conflict && <VersionConflictDialog subject="biểu ghi" busy={reloading} onReload={() => void reload()} onKeep={() => setConflict(false)} />}
    </>
  );
}
