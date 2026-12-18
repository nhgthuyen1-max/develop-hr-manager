import type { ColumnType, Generated } from 'kysely';

/** Kiểu Kysely cho các bảng 5.4.1–5.4.2. Cột có DEFAULT ở DB đánh dấu Generated. */
type Timestamp = ColumnType<string, string | undefined, string>;
type Flag = ColumnType<number, number | undefined, number>;

export type Role = 'ADMIN' | 'USER';
export type Gender = 'MALE' | 'FEMALE';
export type EmployeeStatus = 'WORKING' | 'LEFT';
export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'RESTORE'
  | 'LOGIN_FAILED'
  | 'BACKUP'
  | 'IMPORT'
  | 'IMPORT_ROLLBACK'
  | 'PURGE';

interface AuditColumns {
  created_at: Timestamp;
  created_by: number | null;
  updated_at: Timestamp;
  updated_by: number | null;
  deleted_at: string | null;
  deleted_by: number | null;
}

export interface UsersTable {
  id: Generated<number>;
  username: string;
  full_name: string;
  password_hash: string;
  role: Role;
  is_active: Flag;
  must_change_password: Flag;
  failed_count: Flag;
  locked_until: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SessionsTable {
  sid: string;
  user_id: number | null;
  data: string;
  expires_at: number;
}

export interface AuditLogsTable {
  id: Generated<number>;
  user_id: number | null;
  action: AuditAction;
  entity: string;
  entity_id: number | null;
  employee_id: number | null;
  import_job_id: number | null;
  before: string | null;
  after: string | null;
  created_at: Timestamp;
}

export interface DeleteTokensTable {
  id: Generated<number>;
  token_hash: string;
  user_id: number;
  entity: string;
  entity_id: number;
  confirm_text: string;
  expires_at: number;
  used_at: number | null;
}

export interface UnitsTable extends AuditColumns {
  id: Generated<number>;
  code: string;
  name: string;
  sort_order: Flag;
  is_active: Flag;
}

export interface DepartmentsTable extends AuditColumns {
  id: Generated<number>;
  unit_id: number;
  code: string;
  name: string;
  sort_order: Flag;
  is_active: Flag;
}

export interface LookupItemsTable extends AuditColumns {
  id: Generated<number>;
  type: string;
  code: string;
  name: string;
  sort_order: Flag;
  is_active: Flag;
  /** Cấp bậc 1–20 (1 thấp nhất), chỉ dùng cho loại POSITION; NULL = không có cấp. */
  rank_level: number | null;
  /** JSON text { key: value } giá trị trường của danh mục (009). */
  data: ColumnType<string, string | undefined, string>;
  search_text: ColumnType<string, string | undefined, string>;
  version: ColumnType<number, number | undefined, number>;
}

export type CatalogOrigin = 'SYSTEM' | 'FUNCTION' | 'CUSTOM';
export type CatalogFieldType = 'text' | 'number' | 'date' | 'checkbox' | 'lookup' | 'lookup_attr';

export interface LookupCatalogsTable extends AuditColumns {
  id: Generated<number>;
  /** Mã bất biến, trùng `lookup_items.type`. */
  code: string;
  name: string;
  description: string | null;
  sort_order: Flag;
  is_active: Flag;
  is_system: Flag;
  /** Cột `employees.*_id` gắn với danh mục hệ thống; NULL với danh mục khác. */
  employee_column: string | null;
  origin: ColumnType<CatalogOrigin, CatalogOrigin | undefined, CatalogOrigin>;
  origin_function_id: number | null;
  version: ColumnType<number, number | undefined, number>;
}

export interface LookupCatalogFieldsTable extends AuditColumns {
  id: Generated<number>;
  catalog_id: number;
  key: string;
  label: string;
  type: CatalogFieldType;
  sort_order: Flag;
  show_in_list: Flag;
  /** JSON text: multiline, maxLength, integer, min, max, lookupType, displayFieldKey, filter, sourceFieldKey, targetFieldKey. */
  options: ColumnType<string, string | undefined, string>;
}

export interface CatalogItemMapTable {
  old_item_id: number;
  new_item_id: number;
  old_catalog_id: number;
  new_catalog_id: number;
}

export interface FilesTable {
  id: Generated<number>;
  uuid: string;
  original_name: string;
  mime: string;
  size: number;
  kind: 'PHOTO' | 'ATTACHMENT';
  record_id: number | null;
  created_by: number | null;
  created_at: Timestamp;
}

export interface EmployeesTable extends AuditColumns {
  id: Generated<number>;
  // Định danh & công tác
  full_name: string;
  staff_code: string;
  code2: string | null;
  alias: string | null;
  gender: Gender;
  date_of_birth: string;
  photo_file_id: number | null;
  unit_id: number;
  department_id: number;
  position_id: number | null;
  professional_title_id: number | null;
  employee_type_id: number;
  labor_type_id: number | null;
  main_job_id: number | null;
  official_date: string | null;
  start_date: string | null;
  status: ColumnType<EmployeeStatus, EmployeeStatus | undefined, EmployeeStatus>;
  left_date: string | null;
  // Liên hệ & giấy tờ
  email: string | null;
  phone: string | null;
  ethnicity_id: number | null;
  nationality_id: number | null;
  religion_id: number | null;
  id_number: string | null;
  id_issue_date: string | null;
  id_issue_place_id: number | null;
  social_insurance_no: string | null;
  social_insurance_date: string | null;
  health_insurance_no: string | null;
  marital_status_id: number | null;
  education_level_id: number | null;
  // Địa chỉ & phân nhóm
  permanent_address: string | null;
  temporary_address: string | null;
  hometown: string | null;
  birth_place: string | null;
  medical_specialty_type_id: number | null;
  specialty_group_id: number | null;
  state_mgmt_group_id: number | null;
  leadership_group_id: number | null;
  note: string | null;
  evaluation: string | null;
  // Hệ thống
  search_text: string;
  version: ColumnType<number, number | undefined, number>;
}

export interface StaffCodeHistoryTable {
  id: Generated<number>;
  employee_id: number;
  old_code: string;
  new_code: string;
  changed_by: number | null;
  changed_at: Timestamp;
}

export type FieldType = 'text' | 'number' | 'date' | 'catalog' | 'checkbox' | 'file' | 'lookup' | 'lookup_attr';

export interface FunctionsTable extends AuditColumns {
  id: Generated<number>;
  code: string;
  name: string;
  description: string | null;
  sort_order: Flag;
  is_active: Flag;
}

export interface FunctionCatalogsTable extends AuditColumns {
  id: Generated<number>;
  function_id: number;
  name: string;
}

export interface FunctionCatalogItemsTable extends AuditColumns {
  id: Generated<number>;
  catalog_id: number;
  code: string;
  name: string;
  sort_order: Flag;
  is_active: Flag;
}

export interface FunctionFieldsTable extends AuditColumns {
  id: Generated<number>;
  function_id: number;
  key: string;
  label: string;
  type: FieldType;
  required: Flag;
  sort_order: Flag;
  filterable: Flag;
  show_in_list: Flag;
  /** JSON text: multiline, maxLength, integer, min, max, catalogId, lookupType (kiểu lookup). */
  options: ColumnType<string, string | undefined, string>;
}

export interface FunctionRecordsTable extends AuditColumns {
  id: Generated<number>;
  function_id: number;
  employee_id: number;
  /** JSON text { key: value }. */
  data: ColumnType<string, string | undefined, string>;
  search_text: ColumnType<string, string | undefined, string>;
  version: ColumnType<number, number | undefined, number>;
}

export interface RecordFilterValuesTable {
  id: Generated<number>;
  record_id: number;
  field_id: number;
  employee_id: number;
  v_text: string | null;
  v_num: number | null;
  v_date: string | null;
}

export type ImportTarget = 'EMPLOYEE' | 'FUNCTION_RECORD' | 'CATALOG' | 'TRAINING';
export type ImportMode = 'CREATE' | 'UPDATE' | 'UPSERT';
export type ImportStatus =
  | 'VALIDATED'
  | 'COMMITTING'
  | 'COMMITTED'
  | 'ROLLED_BACK'
  | 'FAILED'
  | 'RESTORE_FAILED'
  | 'EXPIRED';

export interface ImportJobsTable {
  id: Generated<number>;
  uuid: string;
  user_id: number;
  target: ImportTarget;
  function_id: number | null;
  catalog_id: number | null;
  /** Mã loại hình đào tạo của phiên nhập target TRAINING (010). */
  training_type: string | null;
  mode: ColumnType<ImportMode, ImportMode | undefined, ImportMode>;
  duplicate_policy: ColumnType<'SKIP' | 'ALLOW', 'SKIP' | 'ALLOW' | undefined, 'SKIP' | 'ALLOW'>;
  original_name: string;
  size: number;
  status: ColumnType<ImportStatus, ImportStatus | undefined, ImportStatus>;
  total_rows: Flag;
  valid_rows: Flag;
  error_rows: Flag;
  duplicate_rows: Flag;
  created_count: Flag;
  updated_count: Flag;
  unchanged_count: Flag;
  skipped_count: Flag;
  definition_hash: string | null;
  backup_id: string | null;
  backup_path: string | null;
  pre_fingerprint: string | null;
  failed_row: number | null;
  rollback_method: 'TRANSACTION' | 'SNAPSHOT' | null;
  message: string | null;
  created_at: Timestamp;
  expires_at: string;
  commit_started_at: string | null;
  committed_at: string | null;
  finished_at: string | null;
}

export type ConversionStatus = 'DONE' | 'SKIPPED' | 'NOT_NEEDED' | 'FAILED';

export type TrainingLinkStatus = 'LINKED' | 'NOT_COMPLETED' | 'NO_LINK';

export interface TrainingCoursesTable extends AuditColumns {
  id: Generated<number>;
  employee_id: number;
  type_item_id: number;
  class_name: string;
  start_date: string | null;
  end_date: string | null;
  school_name: string | null;
  cost: number | null;
  dossier_date: string | null;
  completed: ColumnType<number, number | undefined, number>;
  /** JSON text { key: value } giá trị trường của chức năng đích. */
  link_data: ColumnType<string, string | undefined, string>;
  linked_record_id: number | null;
  link_status: ColumnType<TrainingLinkStatus, TrainingLinkStatus | undefined, TrainingLinkStatus>;
  /** Phạm vi học (011); null = chưa nhập. */
  scope: 'DOMESTIC' | 'FOREIGN' | null;
  /** Nội dung bồi dưỡng ở nước ngoài (011, 8 mã). */
  foreign_content: string | null;
  /** Kinh phí nguồn khác, đồng (011). */
  cost_other: number | null;
  note: string | null;
  search_text: ColumnType<string, string | undefined, string>;
  version: ColumnType<number, number | undefined, number>;
}

export interface TrainingLinkConfigTable {
  type_code: 'CHUYEN_MON' | 'LY_LUAN_CHINH_TRI' | 'CHUNG_CHI_QUAN_LY';
  /** JSON text { SCHOOL?, END_DATE?, END_YEAR?, START_DATE?, CLASS_NAME? } (giá trị = key trường đích). */
  field_map: ColumnType<string, string | undefined, string>;
  updated_by: number | null;
  updated_at: Timestamp;
}

export interface TrainingReportConfigTable {
  id: number;
  /** JSON text `ReportConfigData` (training-reports/constants.ts). */
  data: string;
  version: ColumnType<number, number | undefined, number>;
  updated_by: number | null;
  updated_at: Timestamp;
}

export interface DataConversionsTable {
  name: string;
  status: ConversionStatus;
  /** JSON text: số dòng, legacyFieldKey, lý do. */
  details: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface LibraryFilesTable extends AuditColumns {
  id: Generated<number>;
  uuid: string;
  original_name: string;
  display_name: string | null;
  mime: string;
  size: number;
  sha256: string;
  search_text: string;
  version: ColumnType<number, number | undefined, number>;
}

/** Nguồn tiêu chí cấu hình được. Chứng chỉ quản lý lấy từ chức năng cùng tên (không còn nguồn riêng, 007). */
export type CriterionCode = 'PRO' | 'POLITICAL' | 'EXPERIENCE';

export interface CriteriaSourcesTable {
  criterion: CriterionCode;
  function_id: number;
  field_id: number | null;
  /** JSON text, chỉ EXPERIENCE: fromFieldId, toFieldId, positionFieldId, typeFieldId?, excludedTypeItemIds. */
  field_map: string | null;
  updated_at: Timestamp;
  updated_by: number | null;
}

export interface CriteriaItemRanksTable {
  criterion: CriterionCode;
  catalog_item_id: number;
  rank_value: number;
}

/** Nhóm chứng chỉ của tiêu chuẩn: ANY = có ít nhất 1 trong các mục; ALL = phải có đủ mọi mục. */
export type CertGroup = 'ANY' | 'ALL';

export interface PositionStandardGroupsTable {
  id: Generated<number>;
  position_id: number;
  is_default: Flag;
  name: string;
  sort_order: ColumnType<number, number | undefined, number>;
  min_political_item_id: number | null;
  require_lower_experience: Flag;
  min_lower_years: ColumnType<number, number | undefined, number>;
  note: string | null;
  version: ColumnType<number, number | undefined, number>;
  updated_at: Timestamp;
  updated_by: number | null;
}

/** Khoa/phòng của nhóm tự đặt; `position_id` lưu thêm để UNIQUE (chức vụ, khoa/phòng) chốt ở DB. */
export interface PositionStandardGroupDepartmentsTable {
  group_id: number;
  position_id: number;
  department_id: number;
}

/** Phương án trình độ chuyên môn của nhóm: slot 1 hoặc 2. */
export interface PositionStandardProOptionsTable {
  group_id: number;
  slot: number;
  min_item_id: number;
}

export interface PositionStandardProMajorsTable {
  group_id: number;
  slot: number;
  catalog_item_id: number;
}

export interface PositionStandardCertsTable {
  group_id: number;
  cert_group: CertGroup;
  catalog_item_id: number;
}

export interface PlanningEntriesTable extends AuditColumns {
  id: Generated<number>;
  employee_id: number;
  /** Vị trí 1–3 trong tối đa 3 mục quy hoạch của một người. */
  slot: number;
  position_id: number;
  department_id: number;
  term_start_year: number;
  term_end_year: number;
  decision_no: string | null;
  library_file_id: number | null;
  version: ColumnType<number, number | undefined, number>;
}

export interface Database {
  users: UsersTable;
  sessions: SessionsTable;
  audit_logs: AuditLogsTable;
  delete_tokens: DeleteTokensTable;
  units: UnitsTable;
  departments: DepartmentsTable;
  lookup_items: LookupItemsTable;
  lookup_catalogs: LookupCatalogsTable;
  lookup_catalog_fields: LookupCatalogFieldsTable;
  catalog_item_map: CatalogItemMapTable;
  files: FilesTable;
  employees: EmployeesTable;
  staff_code_history: StaffCodeHistoryTable;
  functions: FunctionsTable;
  function_catalogs: FunctionCatalogsTable;
  function_catalog_items: FunctionCatalogItemsTable;
  function_fields: FunctionFieldsTable;
  function_records: FunctionRecordsTable;
  record_filter_values: RecordFilterValuesTable;
  import_jobs: ImportJobsTable;
  training_courses: TrainingCoursesTable;
  training_link_config: TrainingLinkConfigTable;
  training_report_config: TrainingReportConfigTable;
  data_conversions: DataConversionsTable;
  library_files: LibraryFilesTable;
  criteria_sources: CriteriaSourcesTable;
  criteria_item_ranks: CriteriaItemRanksTable;
  position_standard_groups: PositionStandardGroupsTable;
  position_standard_group_departments: PositionStandardGroupDepartmentsTable;
  position_standard_pro_options: PositionStandardProOptionsTable;
  position_standard_pro_majors: PositionStandardProMajorsTable;
  position_standard_certs: PositionStandardCertsTable;
  planning_entries: PlanningEntriesTable;
}
