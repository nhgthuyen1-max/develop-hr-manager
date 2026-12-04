import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GATE_SAVE_MESSAGE, isGateError } from '../../../api/client';
import type { FunctionDefinition, FunctionField } from '../../../api/functions';
import { CRITERIA_SOURCES_QUERY_KEY, saveExperienceSource, type CriterionSource } from '../../../api/planning';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Combobox } from '../../../components/ui/Combobox';
import { useToast } from '../../../components/ui/Toast';
import { formatDateTimeVN } from '../../../utils/date';
import { toSubmitError, type SubmitError } from '../formErrors';
import { StatusChip } from './StatusChip';
import { CRITERION_TITLES } from './sourceItems';

const isPositionLookup = (field: FunctionField): boolean => field.type === 'lookup' && field.options.lookupType === 'POSITION';

interface Selection {
  functionId: number | null;
  from: number | null;
  to: number | null;
  position: number | null;
  type: number | null;
  excluded: number[];
}

/** Thẻ nguồn "Kinh nghiệm giữ chức vụ": ánh xạ các trường của Quá trình công tác (UI-SPEC 15.8b). */
export function ExperienceSourceForm({ source, functions }: { source: CriterionSource; functions: FunctionDefinition[] }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const title = CRITERION_TITLES.EXPERIENCE;
  const [selection, setSelection] = useState<Selection>({
    functionId: source.functionId,
    from: source.fieldMap?.fromFieldId ?? null,
    to: source.fieldMap?.toFieldId ?? null,
    position: source.fieldMap?.positionFieldId ?? null,
    type: source.fieldMap?.typeFieldId ?? null,
    excluded: source.fieldMap?.excludedTypeItemIds ?? [],
  });
  const [error, setError] = useState<SubmitError | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const configured = source.functionId !== null;
  const definition = functions.find((fn) => fn.id === selection.functionId);
  const fields = definition?.fields ?? [];
  const dateFields = fields.filter((field) => field.type === 'date');
  const positionFields = fields.filter(isPositionLookup);
  const typeFields = fields.filter((field) => field.type === 'catalog');
  const typeField = typeFields.find((field) => field.id === selection.type);
  const typeCatalog = definition?.catalogs.find((catalog) => catalog.id === typeField?.options.catalogId);

  const sourceDefinition = functions.find((fn) => fn.id === source.functionId);
  const mapIds = source.fieldMap ? [source.fieldMap.fromFieldId, source.fieldMap.toFieldId, source.fieldMap.positionFieldId, ...(source.fieldMap.typeFieldId ? [source.fieldMap.typeFieldId] : [])] : [];
  const broken = configured && (!sourceDefinition || mapIds.some((id) => !sourceDefinition.fields.some((field) => field.id === id)));

  const fieldError = (key: string): string | undefined => local[key] ?? error?.fields[key];
  const set = (patch: Partial<Selection>) => setSelection((current) => ({ ...current, ...patch }));

  const fieldCombo = (label: string, key: string, wanted: string, list: FunctionField[], value: number | null, onChange: (value: number | null) => void, required = true) => (
    <Combobox
      label={label}
      required={required}
      clearable={!required}
      options={list.map((field) => ({ value: field.id, label: field.label }))}
      value={value}
      disabled={selection.functionId === null}
      hint={selection.functionId !== null && list.length === 0 ? `Chưa có trường kiểu ${wanted} trong chức năng này` : undefined}
      error={fieldError(key)}
      onChange={(next) => onChange(next === null ? null : Number(next))}
    />
  );

  const submit = async () => {
    const problems: Record<string, string> = {};
    if (selection.functionId === null) problems.functionId = 'Chọn chức năng';
    if (selection.from === null) problems['fieldMap.fromFieldId'] = 'Chọn trường ngày bắt đầu';
    if (selection.to === null) problems['fieldMap.toFieldId'] = 'Chọn trường ngày kết thúc';
    if (selection.position === null) problems['fieldMap.positionFieldId'] = 'Chọn trường chức vụ';
    setLocal(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;
    setBusy(true);
    try {
      await saveExperienceSource({
        functionId: selection.functionId as number,
        fieldMap: {
          fromFieldId: selection.from as number,
          toFieldId: selection.to as number,
          positionFieldId: selection.position as number,
          typeFieldId: selection.type,
          excludedTypeItemIds: selection.type === null ? [] : selection.excluded,
        },
      });
      await queryClient.invalidateQueries({ queryKey: CRITERIA_SOURCES_QUERY_KEY });
      toast.success(`Đã lưu nguồn ${title}`);
    } catch (cause) {
      if (isGateError(cause)) toast.error(GATE_SAVE_MESSAGE, { label: 'Thử lại', onClick: () => void submit() });
      else setError(toSubmitError(cause));
    } finally {
      setBusy(false);
    }
  };

  const known = ['functionId', 'fieldMap.fromFieldId', 'fieldMap.toFieldId', 'fieldMap.positionFieldId', 'fieldMap.typeFieldId', 'fieldMap.excludedTypeItemIds'];
  const general = error && Object.keys(error.fields).every((key) => !known.includes(key)) ? error.message : null;
  const functionOptions = functions.filter((fn) => fn.fields.some((field) => field.type === 'date') && fn.fields.some(isPositionLookup)).map((fn) => ({ value: fn.id, label: fn.name, code: fn.code, isActive: fn.isActive }));

  return (
    <section aria-labelledby="source-EXPERIENCE" className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="source-EXPERIENCE" className="flex items-center gap-2 text-lg font-semibold">
          {title} <StatusChip configured={configured} />
        </h2>
        {source.updatedAt && <span className="text-sm text-ink-600">Cập nhật {formatDateTimeVN(source.updatedAt)}</span>}
      </div>
      {broken && (
        <p role="status" className="rounded border border-warn-500 bg-warn-50 p-3 text-warn-800">
          Nguồn dữ liệu đang không dùng được — rà soát sẽ báo &quot;Chưa cấu hình nguồn kinh nghiệm&quot;. Hãy chọn lại.
        </p>
      )}
      {general && <p role="alert" className="rounded border border-danger-700 bg-danger-50 p-3 text-danger-700">{general}</p>}
      <Combobox
        label="Chức năng"
        required
        clearable={false}
        options={functionOptions}
        value={selection.functionId}
        error={fieldError('functionId')}
        onChange={(next) => setSelection({ functionId: next === null ? null : Number(next), from: null, to: null, position: null, type: null, excluded: [] })}
      />
      <div className="grid gap-3 md:grid-cols-2">
        {fieldCombo('Ngày bắt đầu', 'fieldMap.fromFieldId', 'Ngày', dateFields, selection.from, (from) => set({ from }))}
        {fieldCombo('Ngày kết thúc', 'fieldMap.toFieldId', 'Ngày', dateFields, selection.to, (to) => set({ to }))}
        {fieldCombo('Chức vụ', 'fieldMap.positionFieldId', 'Danh mục hệ thống Chức vụ', positionFields, selection.position, (position) => set({ position }))}
        {fieldCombo('Loại (tùy chọn)', 'fieldMap.typeFieldId', 'Danh mục', typeFields, selection.type, (type) => set({ type, excluded: [] }), false)}
      </div>
      <fieldset className="flex flex-col" disabled={selection.type === null}>
        <legend className="text-sm font-medium text-ink-600">Loại bị loại</legend>
        {selection.type === null && <p className="text-sm text-ink-600">Chọn trường Loại để chọn các loại bị loại.</p>}
        <div className="flex flex-wrap gap-x-4">
          {(typeCatalog?.items ?? []).filter((item) => !item.deleted).map((item) => (
            <Checkbox
              key={item.id}
              label={item.name}
              checked={selection.excluded.includes(item.id)}
              onChange={(checked) => set({ excluded: checked ? [...selection.excluded, item.id] : selection.excluded.filter((id) => id !== item.id) })}
            />
          ))}
        </div>
        {fieldError('fieldMap.excludedTypeItemIds') && <p role="alert" className="text-sm text-danger-700">{fieldError('fieldMap.excludedTypeItemIds')}</p>}
      </fieldset>
      <p className="text-sm text-ink-600">
        Dòng có ngày kết thúc trống tính đến hôm nay. Dòng &quot;Không&quot;/chức vụ không cấp không tính.
        {definition && <> <Link className="text-primary-700 hover:underline" to={`/admin/functions/${definition.id}`}>Mở thiết kế chức năng</Link></>}
      </p>
      <div className="flex justify-end">
        <Button variant="primary" loading={busy} loadingText="Đang lưu…" onClick={() => void submit()}>
          Lưu nguồn {title}
        </Button>
      </div>
    </section>
  );
}
