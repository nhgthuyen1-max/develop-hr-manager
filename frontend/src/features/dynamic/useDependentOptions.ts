import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LookupItem } from '../../api/lookups';
import { isoToDisplay } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import type { FieldValue, InputField, RecordFormValues } from './buildZod';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Nội dung hiện của một biểu ghi theo `displayFieldKey` của trường (mặc định Tên; trường trống → Tên) — khớp `displayOf` của backend. */
export function itemDisplay(item: Pick<LookupItem, 'code' | 'name' | 'data'>, displayFieldKey?: string): string {
  if (!displayFieldKey || displayFieldKey === 'name') return item.name;
  if (displayFieldKey === 'code') return item.code;
  const value = item.data?.[displayFieldKey];
  if (value === undefined || value === null || value === '') return item.name;
  return typeof value === 'string' && ISO_DATE.test(value) ? isoToDisplay(value) || value : String(value);
}

const asId = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) ? value : null);

/** Biểu ghi đích có thuộc giá trị đang chọn ở trường nguồn không (`data[targetFieldKey] === sourceValue`). */
export const matchesFilter = (item: Pick<LookupItem, 'data'>, targetFieldKey: string, sourceValue: number | null): boolean =>
  sourceValue !== null && item.data?.[targetFieldKey] === sourceValue;

/** Giá trị `lookup_attr` đọc từ biểu ghi được liên kết: Mã, Tên, hoặc trường của biểu ghi (liên kết → tên hiển thị). `null` = chưa có. */
export function attrOf(item: LookupItem | undefined, targetFieldKey: string): string | number | boolean | null {
  if (!item) return null;
  if (targetFieldKey === 'code') return item.code;
  if (targetFieldKey === 'name') return item.name;
  const linked = item.refs?.[targetFieldKey];
  if (linked) return linked.display;
  const value = item.data?.[targetFieldKey];
  if (value === undefined || value === null || value === '') return null;
  return value as string | number | boolean;
}

/** Giá trị `lookup_attr` thành chữ hiển thị (số theo vi-VN, ngày dd/MM/yyyy, có/không); `null` → `null`. */
export function formatAttr(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (typeof value === 'number') return formatNumber(value);
  const text = String(value);
  return ISO_DATE.test(text) ? isoToDisplay(text) || text : text;
}

export type ItemsOfType = (type: string) => LookupItem[] | undefined;

export interface CascadeResult {
  values: RecordFormValues;
  /** Nhãn các trường vừa bị xóa giá trị (theo thứ tự xóa). */
  cleared: string[];
  /** Khóa các trường vừa bị xóa giá trị. */
  clearedKeys: string[];
}

/**
 * Sau khi `changedKey` đổi giá trị: xóa giá trị các trường `lookup` lọc theo nó mà không còn khớp (hoặc nguồn bị xóa trống),
 * rồi lặp theo chuỗi 3 cấp. Không có dữ liệu danh mục đích trong bộ nhớ thì giữ nguyên (không đoán).
 */
export function cascadeClear(fields: InputField[], values: RecordFormValues, changedKey: string, itemsOf: ItemsOfType): CascadeResult {
  const next: RecordFormValues = { ...values };
  const clearedKeys: string[] = [];
  const queue = [changedKey];
  while (queue.length > 0) {
    const sourceKey = queue.shift() as string;
    const sourceValue = asId(next[sourceKey]);
    for (const field of fields) {
      const filter = field.options.filter;
      if (field.type !== 'lookup' || filter?.sourceFieldKey !== sourceKey || clearedKeys.includes(field.key)) continue;
      const current = asId(next[field.key]);
      if (current === null) continue;
      const items = itemsOf(field.options.lookupType ?? '');
      const item = items?.find((candidate) => candidate.id === current);
      if (!item || matchesFilter(item, filter.targetFieldKey, sourceValue)) continue;
      next[field.key] = null;
      clearedKeys.push(field.key);
      queue.push(field.key);
    }
  }
  const labelOf = (key: string) => fields.find((field) => field.key === key)?.label ?? key;
  return { values: next, cleared: clearedKeys.map(labelOf), clearedKeys };
}

export interface DependentForm {
  getValues: () => RecordFormValues;
  setValue: (key: string, value: FieldValue) => void;
}

export interface DependentOptions {
  /** Gọi thay cho `onChange` của ô: ghi giá trị rồi tự xóa các ô phụ thuộc không còn khớp. */
  change: (key: string, value: FieldValue, apply: (value: FieldValue) => void) => void;
  /** Thông báo nội tuyến "Đã bỏ chọn …" của ô (UI-SPEC 20.6.3); mất khi người dùng chọn lại ô đó. */
  noteFor: (key: string) => string | undefined;
}

/**
 * Hành vi ô phụ thuộc cho form nhập (bản ghi chức năng, biểu ghi danh mục): tự xóa giá trị không còn khớp khi nguồn đổi
 * và nhớ thông báo để hiện dưới ô vừa bị xóa. Danh mục đích lấy từ cache `['lookups', type]` mà các ô đã tải.
 */
export function useDependentOptions(fields: InputField[], form: DependentForm): DependentOptions {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});

  const change = useCallback<DependentOptions['change']>(
    (key, value, apply) => {
      apply(value);
      const result = cascadeClear(fields, { ...form.getValues(), [key]: value }, key, (type) => queryClient.getQueryData<LookupItem[]>(['lookups', type]));
      for (const clearedKey of result.clearedKeys) form.setValue(clearedKey, null);
      const sourceLabel = fields.find((field) => field.key === key)?.label ?? key;
      setNotes((previous) => {
        const kept = Object.fromEntries(Object.entries(previous).filter(([noteKey]) => noteKey !== key && !result.clearedKeys.includes(noteKey)));
        if (result.clearedKeys.length === 0) return kept;
        return { ...kept, [result.clearedKeys[0]]: `Đã bỏ chọn ${result.cleared.join(', ')} vì không thuộc ${sourceLabel} mới.` };
      });
    },
    [fields, form, queryClient],
  );

  return { change, noteFor: (key) => notes[key] };
}
