import type { LookupType } from './types';

/** Cột của `employees` (và khóa JSON trên API) tham chiếu tới từng loại danh mục chung. */
export const LOOKUP_EMPLOYEE_FIELDS: Record<LookupType, { column: string; field: string }> = {
  POSITION: { column: 'position_id', field: 'positionId' },
  PROFESSIONAL_TITLE: { column: 'professional_title_id', field: 'professionalTitleId' },
  EMPLOYEE_TYPE: { column: 'employee_type_id', field: 'employeeTypeId' },
  LABOR_TYPE: { column: 'labor_type_id', field: 'laborTypeId' },
  MAIN_JOB: { column: 'main_job_id', field: 'mainJobId' },
  ETHNICITY: { column: 'ethnicity_id', field: 'ethnicityId' },
  NATIONALITY: { column: 'nationality_id', field: 'nationalityId' },
  RELIGION: { column: 'religion_id', field: 'religionId' },
  ISSUE_PLACE: { column: 'id_issue_place_id', field: 'idIssuePlaceId' },
  MARITAL_STATUS: { column: 'marital_status_id', field: 'maritalStatusId' },
  EDUCATION_LEVEL: { column: 'education_level_id', field: 'educationLevelId' },
  MEDICAL_SPECIALTY_TYPE: { column: 'medical_specialty_type_id', field: 'medicalSpecialtyTypeId' },
  SPECIALTY_GROUP: { column: 'specialty_group_id', field: 'specialtyGroupId' },
  STATE_MGMT_GROUP: { column: 'state_mgmt_group_id', field: 'stateMgmtGroupId' },
  LEADERSHIP_GROUP: { column: 'leadership_group_id', field: 'leadershipGroupId' },
};
