import type { Transaction } from 'kysely';
import type { Database, ImportMode, Role } from '../../db/schema';
import type { ImportCounts, ImportWriteContext, SafetyTestHooks } from '../../lib/import-safety';
import type { ImportColumn } from './columns';
import type { SheetColumn, SheetRow } from './xlsx-reader';

/** Lỗi một ô/dòng: `row` là số hàng thật trong Excel, `column` là chữ cột (A, B, …). */
export interface RowIssue {
  row: number;
  column: string;
  key: string;
  label: string;
  value: string | null;
  message: string;
}

export type PreviewStatus = 'OK' | 'ERROR' | 'DUPLICATE' | 'CREATE' | 'UPDATE' | 'UNCHANGED';

export interface PreviewRow {
  row: number;
  status: PreviewStatus;
  /** key cột → giá trị đã chuyển đổi (danh mục hiện "mã — tên"). */
  values: Record<string, string | null>;
  errors: string[];
}

export interface ValidationCounts {
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  toCreate: number;
  toUpdate: number;
  unchanged: number;
}

export interface ImportActorInfo {
  id: number;
  role: Role;
}

/** Móc kiểm thử (chỉ có hiệu lực khi `NODE_ENV=test`): chạy ngay trước khi ghi từng dòng của plan. */
export interface BeforeRowInfo {
  /** Thứ tự dòng trong lượt ghi (bắt đầu từ 1). */
  index: number;
  rowNumber: number;
}
export type BeforeRowHook = (info: BeforeRowInfo) => void | Promise<void>;

/** Kết quả kiểm tra một tệp với DB hiện tại, kèm hàm ghi dùng đúng kết quả đó. */
export interface Validation {
  errors: RowIssue[];
  /** Số hàng Excel được đánh dấu trùng (đã kiểm tra hợp lệ). */
  duplicateRowNumbers: number[];
  /** Lý do trùng theo số hàng (chỉ nhập danh mục) — hiện ở xem trước và tệp lỗi. */
  duplicateReasons?: Record<string, string>;
  counts: ValidationCounts;
  warnings: string[];
  preview: PreviewRow[];
  write(
    tx: Transaction<Database>,
    context: ImportWriteContext,
    actor: ImportActorInfo,
    importJobId: number,
    beforeRow?: BeforeRowHook,
  ): Promise<ImportCounts>;
}

export interface ValidateInput {
  columns: SheetColumn[];
  rows: SheetRow[];
}

/** Phần riêng của từng đối tượng nhập (chức năng ở B16, hồ sơ ở B17). */
export interface TargetHandler {
  /** Cột biểu mẫu hiện hành (dùng cho tệp lỗi và `definitionHash`). */
  columns: ImportColumn[];
  definitionHash: string;
  /** Giá trị `target` trong sheet `_meta` của biểu mẫu. */
  metaTarget: 'employees' | 'function' | 'catalog' | 'training';
  functionCode?: string;
  /** Mã danh mục (chỉ khi nhập biểu ghi danh mục) để so với `_meta`. */
  catalogCode?: string;
  /** Mã loại hình đào tạo (chỉ khi nhập lớp đào tạo) để so với `_meta`. */
  trainingType?: string;
  mode: ImportMode;
  /** Kiểm tra cấu trúc cột (400 mã riêng khi sai); cột đã ánh xạ về mã kỹ thuật. */
  checkStructure(columns: SheetColumn[]): void;
  validate(input: ValidateInput): Promise<Validation>;
}

/** Móc kiểm thử cho router nhập (chỉ có hiệu lực khi `NODE_ENV=test`). */
export interface ImportTestHooks {
  safety?: SafetyTestHooks;
  beforeRow?: BeforeRowHook;
  /** Chạy trong lúc đang kiểm tra tệp (để test giữ chỗ cho giới hạn 2 lượt đồng thời). */
  duringValidate?: () => Promise<void>;
}

/** Nội dung `result.json` của phiên. */
export interface StoredResult {
  /** Tệp gốc có hàng mã kỹ thuật (dữ liệu từ hàng 3) hay chỉ hàng nhãn (từ hàng 2). */
  hasTechnicalRow: boolean;
  errors: RowIssue[];
  errorsTruncated: boolean;
  duplicateRows: number[];
  duplicateReasons?: Record<string, string>;
  warnings: string[];
  preview: PreviewRow[];
  /** Lỗi lúc ghi (B22 ghi khi phiên `ROLLED_BACK`). */
  commitError?: { row: number | null; column?: string; key?: string; message: string };
}
