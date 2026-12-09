import { useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Controller, useForm, type Resolver } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { GATE_SAVE_MESSAGE, isApiError, isGateError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { FunctionDefinition } from '../../api/functions';
import { createRecord, fetchRecords, recordsKey, updateRecord, type RecordDto } from '../../api/records';
import { Button } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { Drawer } from '../../components/ui/Drawer';
import { useToast } from '../../components/ui/Toast';
import { VersionConflictDialog } from '../../components/ui/VersionConflictDialog';
import { buildZod, toFormValues, toRecordData, type RecordFormValues } from './buildZod';
import { catalogFor, FieldInput } from './FieldInput';
import { isPendingPositionRecord, legacyText, positionFieldOf } from './pendingPosition';
import { useDependentOptions } from './useDependentOptions';

const LARGE_FORM_FIELDS = 8; // quá ngưỡng này ngăn kéo rộng 720px, ngược lại 560px
const VERSION_CONFLICT = 'VERSION_CONFLICT';

interface RecordFormModalProps {
  employeeId: number;
  definition: FunctionDefinition;
  /** Có = sửa bản ghi này; không có = thêm mới. */
  record?: RecordDto;
  onClose: () => void;
}

/** Thêm/sửa một bản ghi chức năng trong ngăn kéo bên phải: mỗi trường là `FieldInput`, kiểm tra bằng `buildZod`, lỗi 400 map theo `key`. */
const MANAGED_CODES = ['FUNCTION_MANAGED_BY_TRAINING', 'RECORD_LINKED_TRAINING'];

export function RecordFormModal({ employeeId, definition, record, onClose }: RecordFormModalProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const fields = definition.fields;
  const schema = useMemo(() => buildZod(fields), [fields]);
  const [current, setCurrent] = useState<RecordDto | undefined>(record);
  const [generalError, setGeneralError] = useState<string | null>(null);
  // 409 phòng thủ: dữ liệu này nay do Đào tạo, bồi dưỡng quản lý (UI-SPEC 22).
  const [managedNotice, setManagedNotice] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const invalidDates = useRef(new Set<string>());

  const { control, handleSubmit, reset, setError, setValue, getValues, watch, formState } = useForm<RecordFormValues>({
    defaultValues: toFormValues(fields, record?.data),
    resolver: zodResolver(schema) as unknown as Resolver<RecordFormValues>,
    mode: 'onBlur',
    reValidateMode: 'onChange',
  });

  const dependent = useDependentOptions(fields, {
    getValues: () => getValues(),
    setValue: (key, value) => setValue(key, value, { shouldDirty: true }),
  });
  const context = { fields, values: watch() };

  const positionField = positionFieldOf(definition);
  const legacyNote = current && isPendingPositionRecord(definition, current) ? legacyText(definition, current.data) : '';
  const editing = current !== undefined;
  const title = `${editing ? 'Sửa' : 'Thêm'} ${definition.name}`;
  const knownKeys = useMemo(() => new Set(fields.map((field) => field.key)), [fields]);
  const afterSave = (message: string) => {
    void queryClient.invalidateQueries({ queryKey: recordsKey(employeeId, definition.id) });
    toast.success(message);
    onClose();
  };

  const submitRef = useRef<() => Promise<void>>();
  const submit = handleSubmit(async (values) => {
    const badDate = fields.find((field) => invalidDates.current.has(field.key));
    if (badDate) {
      setError(badDate.key, { type: 'manual', message: `${badDate.label}: ngày không hợp lệ (dd/MM/yyyy)` });
      return;
    }
    setGeneralError(null);
    setManagedNotice(false);
    const data = toRecordData(fields, values);
    try {
      if (current) {
        await updateRecord(employeeId, current.id, data, current.version);
        afterSave('Đã lưu bản ghi');
      } else {
        await createRecord(employeeId, definition.id, data);
        afterSave('Đã thêm bản ghi');
      }
    } catch (cause) {
      if (isApiError(cause) && cause.status === 409 && cause.code === VERSION_CONFLICT) {
        setConflict(true);
        return;
      }
      if (isGateError(cause)) {
        toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submitRef.current?.() });
        return;
      }
      if (isApiError(cause) && cause.status === 409 && MANAGED_CODES.includes(cause.code)) {
        setManagedNotice(true);
        return;
      }
      if (!isApiError(cause)) {
        setGeneralError(errorMessage(cause));
        return;
      }
      const leftover: string[] = [];
      // Backend có thể gắn lỗi theo `data.<khóa>` hoặc `<khóa>`.
      const keyOf = (detailKey: string) => (detailKey.startsWith('data.') ? detailKey.slice(5) : detailKey);
      for (const [detailKey, message] of Object.entries(cause.details)) {
        if (knownKeys.has(keyOf(detailKey))) setError(keyOf(detailKey), { type: 'server', message });
        else leftover.push(message);
      }
      const hasFieldErrors = Object.keys(cause.details).some((detailKey) => knownKeys.has(keyOf(detailKey)));
      setGeneralError(leftover.length > 0 ? leftover.join('. ') : hasFieldErrors ? null : errorMessage(cause));
    }
  });
  submitRef.current = () => submit();

  const reloadRecord = async () => {
    if (!current) return;
    setReloading(true);
    try {
      const fresh = (await fetchRecords(employeeId, definition.id)).find((candidate) => candidate.id === current.id);
      void queryClient.invalidateQueries({ queryKey: recordsKey(employeeId, definition.id) });
      if (!fresh) {
        toast.error('Bản ghi không còn tồn tại (có thể đã bị xóa).');
        onClose();
        return;
      }
      setCurrent(fresh);
      reset(toFormValues(fields, fresh.data));
      setConflict(false);
      setGeneralError(null);
    } catch (cause) {
      setGeneralError(errorMessage(cause));
      setConflict(false);
    } finally {
      setReloading(false);
    }
  };

  const busy = formState.isSubmitting;
  return (
    <>
      <Drawer
        title={title}
        size={fields.length > LARGE_FORM_FIELDS ? 'lg' : 'md'}
        busy={busy}
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose} disabled={busy}>Hủy</Button>
            <Button variant="primary" type="submit" form="record-form" loading={busy} loadingText="Đang lưu…">
              Lưu
            </Button>
          </>
        }
      >
        <form id="record-form" noValidate onSubmit={(event) => void submit(event)} className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {managedNotice && (
            <Callout tone="warn" className="sm:col-span-2">
              Dữ liệu này do Đào tạo, bồi dưỡng quản lý nên không lưu được tại đây. Hãy thêm hoặc sửa ở trang{' '}
              <Link className="font-medium text-primary-700 hover:underline" to="/training">Đào tạo, bồi dưỡng</Link>.
            </Callout>
          )}
          {generalError && (
            <Callout tone="danger" className="sm:col-span-2">
              {generalError}
            </Callout>
          )}
          {fields.length === 0 && <p className="text-ink-600 sm:col-span-2">Chức năng này chưa có trường nào.</p>}
          {fields.map((field) =>
            field.type === 'lookup_attr' ? (
              <div key={field.key}>
                <FieldInput id={`record-${field.key}`} field={field} value={null} onChange={() => undefined} context={context} />
              </div>
            ) : (
              <Controller
                key={field.key}
                control={control}
                name={field.key}
                render={({ field: controlled, fieldState }) => (
                  <div className={field.type === 'text' && field.options.multiline ? 'sm:col-span-2' : undefined}>
                    {legacyNote && field === positionField && (
                      <Callout tone="info" className="mb-1 !p-2 text-sm">Ghi cũ: «{legacyNote}». Hãy chọn chức vụ tương ứng trong danh mục.</Callout>
                    )}
                    <FieldInput
                      id={`record-${field.key}`}
                      field={field}
                      catalog={field.type === 'catalog' ? catalogFor(definition.catalogs, field) : undefined}
                      value={controlled.value}
                      error={fieldState.error?.message}
                      context={context}
                      note={dependent.noteFor(field.key)}
                      onBlur={controlled.onBlur}
                      onChange={(value) => dependent.change(field.key, value, controlled.onChange)}
                      onDateValidity={(valid) => {
                        if (valid) invalidDates.current.delete(field.key);
                        else invalidDates.current.add(field.key);
                      }}
                    />
                  </div>
                )}
              />
            ),
          )}
        </form>
      </Drawer>
      {conflict && <VersionConflictDialog subject="bản ghi" busy={reloading} onReload={() => void reloadRecord()} onKeep={() => setConflict(false)} />}
    </>
  );
}
