import { SampleResult, seedSampleEmployees } from './sample-data';
import { PlanningSampleResult, seedPlanningSample } from './planning-sample';
import { TrainingSampleResult, seedTrainingSample } from './training-sample';

export const LARGE_EMPLOYEES = 3000;
export const LARGE_RECORDS_PER_EMPLOYEE = 10;

/** `seed:large`: 3.000 nhân sự × ~10 bản ghi (Mã CBVC `LG00001`…) — chỉ dùng đo hiệu năng. Tham số để test chạy cỡ nhỏ. */
export const seedLarge = (options: { employees?: number; recordsPerEmployee?: number } = {}): Promise<SampleResult> =>
  seedSampleEmployees({
    employees: options.employees ?? LARGE_EMPLOYEES,
    recordsPerEmployee: options.recordsPerEmployee ?? LARGE_RECORDS_PER_EMPLOYEE,
    prefix: 'LG',
    idPrefix: '080',
    seed: 29,
  });

export const LARGE_WORK_HISTORY_PER_EMPLOYEE = 10;
export const LARGE_ENTRIES_PER_EMPLOYEE = 2;

/** Quy hoạch cho `seed:large`: ~30.000 dòng QTCT (10/người) và ~6.000 mục quy hoạch (2/người). */
export const seedLargePlanning = (): Promise<PlanningSampleResult> =>
  seedPlanningSample({ prefix: 'LG', workHistoryPerEmployee: LARGE_WORK_HISTORY_PER_EMPLOYEE, entriesPerEmployee: LARGE_ENTRIES_PER_EMPLOYEE, seed: 31 });

export const LARGE_COURSES_PER_EMPLOYEE = 10;

/** Lớp đào tạo cho `seed:large`: ~30.000 lớp (10/người), tạo qua đường chính thức (có bản ghi liên kết). */
export const seedLargeTraining = (): Promise<TrainingSampleResult> =>
  seedTrainingSample({ prefix: 'LG', coursesPerEmployee: LARGE_COURSES_PER_EMPLOYEE, seed: 43 });
