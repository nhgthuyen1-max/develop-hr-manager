import { createHash } from 'node:crypto';

/** Giới hạn Mã/Tên biểu ghi danh mục (khớp `codeSchema`/`nameSchema`). */
export const CATALOG_CODE_MAX = 50;
export const CATALOG_NAME_MAX = 200;

export type ColumnKind = 'text' | 'number' | 'date' | 'catalog' | 'checkbox' | 'gender' | 'lookup';

/** Mục để chọn/ghi ở sheet "Danh mục" (đang hoạt động, chưa xóa). */
export interface Choice {
  code: string;
  name: string;
}

/** Một cột của biểu mẫu nhập (hồ sơ hoặc chức năng) — nguồn duy nhất cho biểu mẫu, hướng dẫn và băm định nghĩa. */
export interface ImportColumn {
  /** Mã kỹ thuật (hàng 2): `staffCode`, khóa API của hồ sơ, hoặc `key` của trường chức năng. */
  key: string;
  /** Nhãn gốc (hàng 1, chưa có hậu tố " *"). */
  label: string;
  kind: ColumnKind;
  required: boolean;
  /** Định dạng ô Text để giữ số 0 đầu. */
  textFormat?: boolean;
  maxLength?: number;
  multiline?: boolean;
  integer?: boolean;
  min?: number;
  max?: number;
  /** Danh mục của trường chức năng (đưa vào băm để phát hiện đổi danh mục). */
  catalogId?: number;
  /** Tên danh mục hiển thị ở sheet "Danh mục". */
  catalogName?: string;
  /** Loại danh mục chung của trường kiểu `lookup` (đưa vào băm để phát hiện đổi loại). */
  lookupType?: string;
  choices?: Choice[];
}

export const GENDER_CHOICES: readonly Choice[] = [
  { code: 'NAM', name: 'Nam' },
  { code: 'NU', name: 'Nữ' },
];

/** Băm định nghĩa cột (không gồm mục danh mục): khác nhau nghĩa là biểu mẫu cũ không còn khớp. */
export function definitionHash(columns: readonly ImportColumn[]): string {
  const shape = columns.map((c) => [
    c.key, c.label, c.kind, c.required, c.maxLength ?? null, c.multiline ?? false, c.integer ?? false,
    c.min ?? null, c.max ?? null, c.catalogId ?? null,
    ...(c.lookupType === undefined ? [] : [c.lookupType]),
  ]);
  return createHash('sha256').update(JSON.stringify(shape)).digest('hex');
}
