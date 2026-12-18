import { useState } from 'react';
import { FOREIGN_CONTENT_LABELS, FOREIGN_CONTENTS, NOTE_MAX, type CourseScope, type ForeignContent } from '../../api/training';
import { Badge } from '../../components/ui/Badge';
import { NumberInput, parseNumber } from '../../components/ui/NumberInput';
import { RadioGroup } from '../../components/ui/RadioGroup';
import { Select } from '../../components/ui/Select';
import { TextArea } from '../../components/ui/TextArea';

export const COST_MAX = 1_000_000_000_000;
export const COST_MESSAGE = 'Kinh phí phải là số nguyên không âm, tối đa 1.000.000.000.000';
export const COST_OTHER_MESSAGE = 'Kinh phí nguồn khác phải là số nguyên không âm, tối đa 1.000.000.000.000';
export const NOTE_MESSAGE = `Ghi chú tối đa ${NOTE_MAX.toLocaleString('vi-VN')} ký tự`;

/** Ô kinh phí hiện dấu chấm nghìn khi rời ô (vi-VN); khi gửi/kiểm tra bỏ dấu chấm. */
export const parseCost = (text: string): number | null => parseNumber(text.replace(/\./g, ''));
export const groupThousands = (text: string): string => {
  const digits = text.replace(/\./g, '');
  return /^\d+$/.test(digits) ? Number(digits).toLocaleString('vi-VN') : text;
};
const ungroup = (text: string): string => text.replace(/\./g, '');

/** Kiểm tra một ô kinh phí (trống hợp lệ). Trả thông điệp lỗi hoặc `undefined`. */
export function costError(text: string, message: string): string | undefined {
  if (text.trim() === '') return undefined;
  const cost = parseCost(text);
  return cost === null || !Number.isInteger(cost) || cost < 0 || cost > COST_MAX ? message : undefined;
}

export interface ScopeCostValues {
  scope: CourseScope | null;
  /** Giữ giá trị đã chọn khi tạm đổi sang Trong nước; chỉ gửi khi `scope = FOREIGN`. */
  foreignContent: ForeignContent | null;
  cost: string;
  costOther: string;
  note: string;
}

export const BLANK_SCOPE_COST: ScopeCostValues = { scope: 'DOMESTIC', foreignContent: null, cost: '', costOther: '', note: '' };

/** Phần gửi lên API của khối: `foreignContent` luôn `null` khi không phải Nước ngoài (máy chủ từ chối giá trị lẻ loi). */
export function scopeCostPayload(values: ScopeCostValues) {
  return {
    scope: values.scope,
    foreignContent: values.scope === 'FOREIGN' ? values.foreignContent : null,
    cost: values.cost.trim() === '' ? null : parseCost(values.cost),
    costOther: values.costOther.trim() === '' ? null : parseCost(values.costOther),
    note: values.note.trim() === '' ? null : values.note.trim(),
  };
}

/** Lỗi các ô của khối (khóa API). */
export function validateScopeCost(values: ScopeCostValues): Record<string, string> {
  const errors: Record<string, string> = {};
  const cost = costError(values.cost, COST_MESSAGE);
  if (cost) errors.cost = cost;
  const other = costError(values.costOther, COST_OTHER_MESSAGE);
  if (other) errors.costOther = other;
  if (values.note.length > NOTE_MAX) errors.note = NOTE_MESSAGE;
  return errors;
}

const SCOPE_OPTIONS = [{ value: 'DOMESTIC', label: 'Trong nước' }, { value: 'FOREIGN', label: 'Nước ngoài' }];
const FOREIGN_OPTIONS = [{ value: '', label: 'Chưa chọn' }, ...FOREIGN_CONTENTS.map((code) => ({ value: code, label: FOREIGN_CONTENT_LABELS[code] }))];
const FOREIGN_HINT = 'Cần cho biểu BNV nếu đây là lớp bồi dưỡng. Nhóm thời gian tự tính từ ngày bắt đầu/kết thúc.';

const total = (values: ScopeCostValues): number | null => {
  const a = costError(values.cost, 'x') ? null : parseCost(values.cost);
  const b = costError(values.costOther, 'x') ? null : parseCost(values.costOther);
  return a === null && b === null ? null : (a ?? 0) + (b ?? 0);
};

interface ScopeCostSectionProps {
  values: ScopeCostValues;
  errors: Record<string, string>;
  /** Lớp cũ chưa ghi phạm vi: hiện nhãn "Chưa xác định" (khi người dùng chưa chọn). */
  legacyScopeMissing?: boolean;
  /** Đổi giá trị; `errorKey` là khóa lỗi cần xóa. `silent` = chỉ đổi cách hiển thị, không coi là sửa. */
  onChange: (change: Partial<ScopeCostValues>, errorKey?: string, silent?: boolean) => void;
}

/** Khối "Phạm vi & kinh phí" của form lớp (UI-SPEC 25.2). */
export function ScopeCostSection({ values, errors, legacyScopeMissing = false, onChange }: ScopeCostSectionProps) {
  const [notice, setNotice] = useState('');
  const foreign = values.scope === 'FOREIGN';
  const sum = total(values);

  const changeScope = (next: string) => {
    const scope = next as CourseScope;
    setNotice(scope === 'FOREIGN' ? 'Chọn nội dung bồi dưỡng ở nước ngoài.' : 'Đã chuyển sang Trong nước: nội dung bồi dưỡng ở nước ngoài không áp dụng.');
    onChange({ scope }, 'scope');
  };

  return (
    <fieldset className="rounded-md border border-line p-4">
      <legend className="px-1 font-semibold">Phạm vi &amp; kinh phí</legend>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <RadioGroup id="training-scope" label="Phạm vi học" options={SCOPE_OPTIONS} value={values.scope ?? ''} error={errors.scope} onChange={changeScope} />
          {legacyScopeMissing && values.scope === null && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-600">
              <Badge tone="warn" size="sm">Chưa xác định</Badge>
              Lớp cũ chưa ghi phạm vi. Hãy chọn để báo cáo năm đủ dữ liệu.
            </p>
          )}
          <p role="status" className="sr-only">{notice}</p>
        </div>
        {foreign && (
          <div className="sm:col-span-2">
            <Select
              id="training-foreign-content"
              label="Nội dung bồi dưỡng ở nước ngoài"
              options={FOREIGN_OPTIONS}
              value={values.foreignContent ?? ''}
              error={errors.foreignContent}
              hint={FOREIGN_HINT}
              onChange={(next) => onChange({ foreignContent: next === '' ? null : (next as ForeignContent) }, 'foreignContent')}
            />
          </div>
        )}
        <NumberInput
          id="training-cost"
          label="Kinh phí NSNN (VND)"
          integer
          value={values.cost}
          error={errors.cost}
          hint="Nguồn ngân sách nhà nước."
          onChange={(next) => onChange({ cost: next }, 'cost')}
          onFocus={() => onChange({ cost: ungroup(values.cost) }, undefined, true)}
          onBlur={() => onChange({ cost: groupThousands(values.cost) }, undefined, true)}
        />
        <NumberInput
          id="training-cost-other"
          label="Kinh phí nguồn khác (VND)"
          integer
          value={values.costOther}
          error={errors.costOther}
          hint="Học phí do bệnh viện, tài trợ, cá nhân… ngoài ngân sách nhà nước."
          onChange={(next) => onChange({ costOther: next }, 'costOther')}
          onFocus={() => onChange({ costOther: ungroup(values.costOther) }, undefined, true)}
          onBlur={() => onChange({ costOther: groupThousands(values.costOther) }, undefined, true)}
        />
        {sum !== null && <p aria-live="polite" className="text-sm text-ink-600 sm:col-span-2">Tổng kinh phí: {sum.toLocaleString('vi-VN')} VND</p>}
        <div className="sm:col-span-2">
          <TextArea
            id="training-note"
            label="Ghi chú"
            rows={3}
            maxLength={NOTE_MAX}
            value={values.note}
            error={errors.note}
            onChange={(event) => onChange({ note: event.target.value }, 'note')}
          />
        </div>
      </div>
    </fieldset>
  );
}
