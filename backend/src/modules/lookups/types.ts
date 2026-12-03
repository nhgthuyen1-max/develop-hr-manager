/** Các loại danh mục dùng chung (`lookup_items.type`) — khai báo duy nhất ở đây (PLAN 5.4.1). */
export const LOOKUP_TYPES = [
  { type: 'POSITION', label: 'Chức vụ' },
  { type: 'PROFESSIONAL_TITLE', label: 'Chức danh nghề nghiệp' },
  { type: 'EMPLOYEE_TYPE', label: 'Loại nhân viên' },
  { type: 'LABOR_TYPE', label: 'Loại lao động' },
  { type: 'MAIN_JOB', label: 'Công việc chính' },
  { type: 'ETHNICITY', label: 'Dân tộc' },
  { type: 'NATIONALITY', label: 'Quốc tịch' },
  { type: 'RELIGION', label: 'Tôn giáo' },
  { type: 'ISSUE_PLACE', label: 'Nơi cấp giấy tờ' },
  { type: 'MARITAL_STATUS', label: 'Tình trạng hôn nhân' },
  { type: 'EDUCATION_LEVEL', label: 'Trình độ văn hóa' },
  { type: 'MEDICAL_SPECIALTY_TYPE', label: 'Loại chuyên khoa' },
  { type: 'SPECIALTY_GROUP', label: 'Nhóm chuyên khoa' },
  { type: 'STATE_MGMT_GROUP', label: 'Nhóm quản lý nhà nước' },
  { type: 'LEADERSHIP_GROUP', label: 'Nhóm lãnh đạo' },
] as const;

export type LookupType = (typeof LOOKUP_TYPES)[number]['type'];

const TYPE_SET: ReadonlySet<string> = new Set(LOOKUP_TYPES.map((t) => t.type));

export function isLookupType(value: string): value is LookupType {
  return TYPE_SET.has(value);
}
