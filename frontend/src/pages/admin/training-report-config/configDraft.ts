import type { JobGroup, ReportConfig, ReportConfigInput, ReportGroup, TitleMarker } from '../../../api/trainingReports';
import { HEADCOUNT_MAX } from './constants';

/** Giá trị đang sửa của một chức danh; chuỗi rỗng = chưa có. */
export interface TitleDraft {
  rank: string;
  jobGroup: JobGroup | '';
  marker: TitleMarker | '';
}

export interface ConfigDraft {
  typeGroups: Record<number, ReportGroup>;
  titles: Record<number, TitleDraft>;
  civilServantTypeIds: number[];
  majorityEthnicityIds: number[];
  totalDoctors: string;
  totalNurses: string;
}

const text = (value: number | null): string => (value === null ? '' : String(value));
const byNumber = (a: number, b: number): number => a - b;

/** Bản nháp ban đầu lấy từ `GET /training-reports/config`. */
export function toDraft(config: ReportConfig): ConfigDraft {
  return {
    typeGroups: Object.fromEntries(config.typeGroups.map((item) => [item.typeItemId, item.group])),
    titles: Object.fromEntries(config.titles.map((item) => [item.titleId, { rank: text(item.rank), jobGroup: item.jobGroup ?? '', marker: item.marker ?? '' }])),
    civilServantTypeIds: [...config.civilServantTypeIds].sort(byNumber),
    majorityEthnicityIds: [...config.majorityEthnicityIds].sort(byNumber),
    totalDoctors: text(config.totalDoctors),
    totalNurses: text(config.totalNurses),
  };
}

/** Có khác bản đã tải không (so sánh theo nội dung, không theo thứ tự chọn). */
export function isDirty(base: ConfigDraft, draft: ConfigDraft): boolean {
  const norm = (d: ConfigDraft) => JSON.stringify({ ...d, civilServantTypeIds: [...d.civilServantTypeIds].sort(byNumber), majorityEthnicityIds: [...d.majorityEthnicityIds].sort(byNumber) });
  return norm(base) !== norm(draft);
}

/** Số tổng nhập tay: trống = `null`; sai → `undefined` (để báo lỗi tại ô). */
export function parseHeadcount(value: string): number | null | undefined {
  const trimmed = value.trim().replace(/\./g, '');
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const number = Number(trimmed);
  return number <= HEADCOUNT_MAX ? number : undefined;
}

/**
 * Thân PUT. Thứ tự mảng = thứ tự hàng trong dữ liệu đã tải (không theo thứ tự đang lọc) để ánh xạ đúng lỗi `titles.<i>.…`;
 * `titles` gồm mọi chức danh, `typeGroups` gồm mọi loại hình (`NONE` = bỏ xếp).
 */
export function toPutBody(config: ReportConfig, draft: ConfigDraft): ReportConfigInput {
  return {
    typeGroups: config.typeGroups.map((item) => ({ typeItemId: item.typeItemId, group: draft.typeGroups[item.typeItemId] ?? 'NONE' })),
    titles: config.titles.map((item) => {
      const entry = draft.titles[item.titleId] ?? { rank: '', jobGroup: '', marker: '' };
      return { titleId: item.titleId, rank: entry.rank === '' ? null : Number(entry.rank), jobGroup: entry.jobGroup || null, marker: entry.marker || null };
    }),
    civilServantTypeIds: [...draft.civilServantTypeIds].sort(byNumber),
    majorityEthnicityIds: [...draft.majorityEthnicityIds].sort(byNumber),
    totalDoctors: parseHeadcount(draft.totalDoctors) ?? null,
    totalNurses: parseHeadcount(draft.totalNurses) ?? null,
    version: config.version,
  };
}

export interface Shortfall {
  id: 'loai-hinh' | 'rank' | 'job-group' | 'civil' | 'majority';
  text: string;
  /** Neo trong trang. */
  anchor: string;
  /** Chặn xuất chính thức (loại nhân viên / dân tộc) hay chỉ cảnh báo mềm. */
  blocking: boolean;
}

/** Tóm tắt "còn thiếu" tính theo bản đang sửa (không chờ lưu). */
export function shortfalls(draft: ConfigDraft): Shortfall[] {
  const types = Object.values(draft.typeGroups).filter((group) => group === 'NONE').length;
  const titles = Object.values(draft.titles);
  const noRank = titles.filter((title) => title.rank === '').length;
  const noJob = titles.filter((title) => title.jobGroup === '').length;
  const list: Shortfall[] = [];
  if (types > 0) list.push({ id: 'loai-hinh', text: `${types} loại hình chưa xếp nhóm`, anchor: '#loai-hinh', blocking: false });
  if (noRank > 0) list.push({ id: 'rank', text: `${noRank} chức danh chưa có hạng`, anchor: '#chuc-danh', blocking: false });
  if (noJob > 0) list.push({ id: 'job-group', text: `${noJob} chức danh chưa có nhóm vị trí việc làm`, anchor: '#chuc-danh', blocking: false });
  if (draft.civilServantTypeIds.length === 0) list.push({ id: 'civil', text: 'Chưa chọn loại nhân viên "Viên chức"', anchor: '#nhan-su', blocking: true });
  if (draft.majorityEthnicityIds.length === 0) list.push({ id: 'majority', text: 'Chưa chọn dân tộc đa số', anchor: '#nhan-su', blocking: true });
  return list;
}

/** Lỗi 400 gắn vào ô theo khóa UI: `type:<id>`, `title:<id>:<trường>`, `civil:<id>`, `majority:<id>`, `totalDoctors`, `totalNurses`. */
export interface MappedErrors {
  fields: Record<string, string>;
  /** Lỗi của mục không còn trong danh mục: hiện ở Callout "Danh mục vừa thay đổi". */
  stale: string[];
  /** Lỗi không gắn được vào ô nào. */
  general: string[];
}

const PATH = /^(typeGroups|titles|civilServantTypeIds|majorityEthnicityIds)\.(\d+)(?:\.(\w+))?$/;

export function mapServerErrors(details: Record<string, string>, body: ReportConfigInput): MappedErrors {
  const out: MappedErrors = { fields: {}, stale: [], general: [] };
  for (const [key, message] of Object.entries(details)) {
    const match = PATH.exec(key);
    if (key === 'totalDoctors' || key === 'totalNurses') out.fields[key] = message;
    else if (!match) out.general.push(message);
    else {
      const [, list, indexText, field] = match;
      const index = Number(indexText);
      if (list === 'typeGroups' && body.typeGroups[index]) out.fields[field === 'group' ? `type:${body.typeGroups[index].typeItemId}` : `typeId:${body.typeGroups[index].typeItemId}`] = message;
      else if (list === 'titles' && body.titles[index]) out.fields[`title:${body.titles[index].titleId}:${field ?? 'titleId'}`] = message;
      else if (list === 'civilServantTypeIds' && body.civilServantTypeIds[index] !== undefined) out.fields[`civil:${body.civilServantTypeIds[index]}`] = message;
      else if (list === 'majorityEthnicityIds' && body.majorityEthnicityIds[index] !== undefined) out.fields[`majority:${body.majorityEthnicityIds[index]}`] = message;
      else out.general.push(message);
      if (field === 'typeItemId' || field === 'titleId') out.stale.push(message);
    }
  }
  return out;
}
