import type { MissingFieldCatalog } from '../../api/missingInfo';
import { tabOfField } from '../employees/employeeForm';

export interface FieldEntry {
  key: string;
  /** Nhãn đầy đủ (chức năng: "<Tên chức năng> › <Nhãn>"). */
  label: string;
  /** Tên nhóm hiển thị trong hộp chọn. */
  group: string;
  /** Khóa tab của form hồ sơ chứa trường này (`info1`, `info2`, `fn-<id>`, `training`). */
  tab: string;
}

export const TRAINING_TAB = 'training';

/** Trải danh mục trường theo đúng thứ tự API: Thông tin chung, Ảnh, từng chức năng, Đào tạo (chỉ khi có). */
export function flattenCatalog(catalog: MissingFieldCatalog): FieldEntry[] {
  const entries: FieldEntry[] = [];
  for (const item of catalog.general) {
    entries.push({ key: item.key, label: item.label, group: 'Thông tin chung', tab: tabOfField(item.key.replace(/^emp\./, '')) });
  }
  for (const item of catalog.photo) entries.push({ key: item.key, label: item.label, group: 'Ảnh', tab: 'info1' });
  for (const fn of catalog.functions) {
    for (const item of fn.items) {
      entries.push({ key: item.key, label: `${fn.name} › ${item.label}`, group: `Chức năng › ${fn.name}`, tab: `fn-${fn.functionId}` });
    }
  }
  for (const item of catalog.training) entries.push({ key: item.key, label: item.label, group: 'Đào tạo, bồi dưỡng', tab: TRAINING_TAB });
  return entries;
}
