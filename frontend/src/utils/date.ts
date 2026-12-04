const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** `YYYY-MM-DD` → `dd/MM/yyyy`; giá trị rỗng hoặc sai dạng → chuỗi rỗng. */
export function isoToDisplay(iso: string | null | undefined): string {
  const match = iso ? ISO_RE.exec(iso) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

/** `dd/MM/yyyy` → `YYYY-MM-DD`; ngày không có thật (31/02) hoặc sai dạng → `null`. */
export function displayToIso(display: string): string | null {
  const match = DISPLAY_RE.exec(display.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1000 || !isRealDate(year, month, day)) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** Tự chèn dấu `/` khi gõ: "01011990" → "01/01/1990" (chỉ giữ chữ số, tối đa 8). */
export function maskDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Hôm nay dạng `YYYYMMDD` (giờ máy) — dùng đặt tên tệp tải về. */
export function todayCompact(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

/** `YYYY-MM-DD` có thật trong lịch (31/02 → false). */
export function isValidDateIso(value: string): boolean {
  const match = ISO_RE.exec(value);
  return match !== null && isRealDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

const dateTimeParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Thời điểm ISO (UTC) → `dd/MM/yyyy HH:mm` theo giờ Việt Nam. */
export function formatDateTimeVN(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = Object.fromEntries(dateTimeParts.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** Năm hiện tại theo giờ Việt Nam (so với năm kết thúc nhiệm kỳ quy hoạch). */
export const currentYearVN = (): number => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(new Date()));
