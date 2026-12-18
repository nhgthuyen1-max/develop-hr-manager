import {
  DEFAULT_TRAINING_PAGE_SIZE, DEFAULT_TRAINING_SORT, TRAINING_PAGE_SIZES,
  COST_FILTER_MAX, type CourseScope, type LinkStatus, type TrainingListParams, type TrainingSort,
} from '../../api/training';

/** Khóa tham số lọc trên URL (trùng tên tham số API). */
export const FILTER_KEYS = ['q', 'typeItemId', 'unitId', 'departmentId', 'employeeId', 'completed', 'linkStatus', 'startFrom', 'startTo', 'includeLeft', 'professionalTitleId', 'employeeTypeId', 'costMin', 'planned', 'scope', 'year'] as const;
/** Khóa thuộc panel "Bộ lọc nâng cao" (panel tự mở khi URL có một trong các khóa này). */
export const ADVANCED_KEYS = ['completed', 'linkStatus', 'startFrom', 'startTo', 'includeLeft', 'scope', 'costMin', 'professionalTitleId', 'employeeTypeId', 'planned'] as const;
/** Năm bắt đầu hợp lệ của API (`year`). */
export const YEAR_MIN = 2000;
export const YEAR_MAX = 2100;

const SORTS: TrainingSort[] = ['-startDate', 'startDate', 'staffCode', 'className'];
const LINK_STATUSES: LinkStatus[] = ['LINKED', 'NOT_COMPLETED', 'NO_LINK'];
const SCOPES: CourseScope[] = ['DOMESTIC', 'FOREIGN'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const positiveInt = (value: string | null): number | undefined => (value && /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : undefined);

/** Kinh phí tối thiểu: số nguyên không âm, tối đa 10^12; sai → `undefined` (không gọi API). */
export function parseCostMin(value: string | null | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const cost = Number(value);
  return cost <= COST_FILTER_MAX ? cost : undefined;
}

const yearParam = (value: string | null): number | undefined => {
  const year = positiveInt(value);
  return year !== undefined && year >= YEAR_MIN && year <= YEAR_MAX ? year : undefined;
};

export interface ParsedTrainingUrl {
  params: TrainingListParams;
  /** Ngày bắt đầu "từ" lớn hơn "đến": không gọi API (UI-SPEC 22.3). */
  dateOrderInvalid: boolean;
  /** Giá trị `course` ("new" hoặc id) mở Drawer. */
  course: string | null;
}

/** Đọc điều kiện danh sách từ URL; giá trị lạ bị bỏ qua (không ném lỗi). */
export function parseTrainingUrl(search: URLSearchParams): ParsedTrainingUrl {
  const sortRaw = search.get('sort') as TrainingSort | null;
  const sizeRaw = positiveInt(search.get('pageSize'));
  const completedRaw = search.get('completed');
  const linkRaw = search.get('linkStatus') as LinkStatus | null;
  const from = search.get('startFrom');
  const to = search.get('startTo');
  const startFrom = from && ISO_DATE.test(from) ? from : undefined;
  const startTo = to && ISO_DATE.test(to) ? to : undefined;
  const course = search.get('course');
  const scopeRaw = search.get('scope') as CourseScope | null;
  const plannedRaw = search.get('planned');
  return {
    params: {
      q: search.get('q')?.trim() || undefined,
      typeItemId: positiveInt(search.get('typeItemId')),
      unitId: positiveInt(search.get('unitId')),
      departmentId: positiveInt(search.get('departmentId')),
      employeeId: positiveInt(search.get('employeeId')),
      completed: completedRaw === 'true' || completedRaw === '1' ? true : completedRaw === 'false' || completedRaw === '0' ? false : undefined,
      linkStatus: linkRaw && LINK_STATUSES.includes(linkRaw) ? linkRaw : undefined,
      startFrom,
      startTo,
      includeLeft: search.get('includeLeft') === 'true' ? true : undefined,
      professionalTitleId: positiveInt(search.get('professionalTitleId')),
      employeeTypeId: positiveInt(search.get('employeeTypeId')),
      costMin: parseCostMin(search.get('costMin')),
      planned: plannedRaw === '1' ? true : plannedRaw === '0' ? false : undefined,
      scope: scopeRaw && SCOPES.includes(scopeRaw) ? scopeRaw : undefined,
      year: yearParam(search.get('year')),
      sort: sortRaw && SORTS.includes(sortRaw) ? sortRaw : DEFAULT_TRAINING_SORT,
      page: positiveInt(search.get('page')) ?? 1,
      pageSize: sizeRaw && TRAINING_PAGE_SIZES.includes(sizeRaw) ? sizeRaw : DEFAULT_TRAINING_PAGE_SIZE,
    },
    dateOrderInvalid: startFrom !== undefined && startTo !== undefined && startFrom > startTo,
    course: course === 'new' || positiveInt(course) !== undefined ? course : null,
  };
}

/** Số điều kiện đang bật trong panel nâng cao (mỗi mục một; hai ngày tính một). */
export function advancedCount(params: TrainingListParams): number {
  return (
    (params.completed !== undefined ? 1 : 0) +
    (params.linkStatus !== undefined ? 1 : 0) +
    (params.startFrom !== undefined || params.startTo !== undefined ? 1 : 0) +
    (params.includeLeft ? 1 : 0) +
    (params.scope !== undefined ? 1 : 0) +
    (params.costMin !== undefined ? 1 : 0) +
    (params.professionalTitleId !== undefined ? 1 : 0) +
    (params.employeeTypeId !== undefined ? 1 : 0) +
    (params.planned !== undefined ? 1 : 0)
  );
}

/** Có điều kiện lọc nào đang bật (để chọn giữa "chưa có lớp" và "không tìm thấy"). */
export function isFiltering(params: TrainingListParams): boolean {
  return FILTER_KEYS.some((key) => params[key] !== undefined);
}
