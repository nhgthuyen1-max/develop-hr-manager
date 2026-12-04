import { NumberInput } from './NumberInput';

export const YEAR_MIN = 2000;
export const YEAR_MAX = 2100;
export const TERM_MAX_YEARS = 10;

/** Kiểm tra nhiệm kỳ phía client (khớp backend): trả lỗi theo ô hoặc `{}`. */
export function validateYearRange(start: string, end: string): { start?: string; end?: string } {
  const result: { start?: string; end?: string } = {};
  const parse = (text: string): number | null => (/^\d{4}$/.test(text.trim()) ? Number(text) : null);
  const from = parse(start);
  const to = parse(end);
  if (start.trim() === '') result.start = 'Nhập năm bắt đầu';
  else if (from === null || from < YEAR_MIN || from > YEAR_MAX) result.start = `Năm từ ${YEAR_MIN} đến ${YEAR_MAX}`;
  if (end.trim() === '') result.end = 'Nhập năm kết thúc';
  else if (to === null || to < YEAR_MIN || to > YEAR_MAX) result.end = `Năm từ ${YEAR_MIN} đến ${YEAR_MAX}`;
  if (!result.start && !result.end && from !== null && to !== null) {
    if (to < from) result.end = 'Năm kết thúc phải từ năm bắt đầu trở đi';
    else if (to - from > TERM_MAX_YEARS) result.end = `Nhiệm kỳ quy hoạch tối đa ${TERM_MAX_YEARS} năm`;
  }
  return result;
}

interface YearRangeInputProps {
  start: string;
  end: string;
  onChange: (value: { start: string; end: string }) => void;
  errors?: { start?: string; end?: string };
  disabled?: boolean;
}

/** "Từ năm * – Đến năm *": 2 ô số nguyên, không điền sẵn, không spinner. */
export function YearRangeInput({ start, end, onChange, errors = {}, disabled }: YearRangeInputProps) {
  return (
    <fieldset className="flex flex-wrap items-start gap-2" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium text-ink-600">Nhiệm kỳ quy hoạch <span className="text-danger-700" aria-hidden="true">*</span></legend>
      <NumberInput label="Từ năm" required integer maxLength={4} value={start} error={errors.start} wrapperClassName="w-32" onChange={(value) => onChange({ start: value, end })} />
      <span aria-hidden="true" className="mt-8">–</span>
      <NumberInput label="Đến năm" required integer maxLength={4} value={end} error={errors.end} wrapperClassName="w-32" hint="Tối đa 10 năm" onChange={(value) => onChange({ start, end: value })} />
    </fieldset>
  );
}
