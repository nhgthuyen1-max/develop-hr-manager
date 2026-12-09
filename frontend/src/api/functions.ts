import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

/** `lookup_attr`: thông tin chỉ đọc lấy theo trường `lookup` cùng chức năng (không lưu trong bản ghi). */
export type FieldType = 'text' | 'number' | 'date' | 'catalog' | 'lookup' | 'lookup_attr' | 'checkbox' | 'file';

export interface FieldOptions {
  multiline?: boolean;
  maxLength?: number;
  integer?: boolean;
  min?: number;
  max?: number;
  catalogId?: number;
  /** Kiểu `lookup`: loại danh mục hệ thống (`POSITION`, `PROFESSIONAL_TITLE`…). */
  lookupType?: string;
  /** Kiểu `lookup`: trường của danh mục đích dùng làm nội dung hiển thị (mặc định Tên). */
  displayFieldKey?: string;
  /** Kiểu `lookup`: chỉ hiện mục đích có `targetFieldKey` = giá trị của trường `sourceFieldKey` trong cùng chức năng. */
  filter?: { sourceFieldKey: string; targetFieldKey: string };
  /** Kiểu `lookup_attr`: trường liên kết cùng chức năng và trường cần lấy từ biểu ghi được liên kết. */
  sourceFieldKey?: string;
  targetFieldKey?: string;
}

export interface FunctionField {
  id: number;
  functionId: number;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  sortOrder: number;
  filterable: boolean;
  showInList: boolean;
  options: FieldOptions;
}

export interface CatalogItem {
  id: number;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  /** Đã xóa mềm — vẫn trả để bản ghi cũ hiện tên kèm "(đã xóa)". */
  deleted: boolean;
}

export interface Catalog {
  id: number;
  name: string;
  items: CatalogItem[];
}

/** Chức năng nhận dữ liệu từ Đào tạo, bồi dưỡng: bản ghi chỉ thêm/sửa qua lớp đào tạo (tại hồ sơ chỉ để xem). */
export interface ManagedBy {
  kind: 'TRAINING';
  typeCode: string;
  typeName: string;
}

export interface FunctionDefinition {
  id: number;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  /** Luôn có từ máy chủ; null/thiếu = nhập trực tiếp. */
  managedBy?: ManagedBy | null;
  fields: FunctionField[];
  catalogs: Catalog[];
}

export const FUNCTIONS_QUERY_KEY = ['functions'] as const;

export const fetchFunctions = async (): Promise<FunctionDefinition[]> => (await apiFetch<{ data: FunctionDefinition[] }>('/functions')).data;

/** Định nghĩa chức năng động (đọc cho mọi người dùng). `staleTime` 60 s do cấu hình QueryClient chung. */
export const useFunctions = () => useQuery({ queryKey: FUNCTIONS_QUERY_KEY, queryFn: fetchFunctions });

export const findCatalog = (catalogs: Catalog[], field: FunctionField): Catalog | undefined =>
  catalogs.find((catalog) => catalog.id === field.options.catalogId);

export const catalogOf = (definition: FunctionDefinition, field: FunctionField): Catalog | undefined => findCatalog(definition.catalogs, field);
