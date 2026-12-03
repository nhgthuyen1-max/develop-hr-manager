import { SampleResult, seedSampleEmployees } from './sample-data';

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
