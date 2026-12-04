import { SampleResult, seedSampleEmployees } from './sample-data';
import { PlanningSampleResult, seedPlanningSample } from './planning-sample';

export const DEMO_EMPLOYEES = 50;

/** `seed:demo`: 50 nhân sự mẫu (Mã CBVC `DM00001`…) với vài bản ghi chức năng mỗi người. */
export const seedDemo = (): Promise<SampleResult> =>
  seedSampleEmployees({ employees: DEMO_EMPLOYEES, recordsPerEmployee: 4, prefix: 'DM', idPrefix: '079', seed: 11 });

/** Quy hoạch mẫu cho 50 nhân sự `DM`: 4 dòng QTCT có chức vụ/chức danh, 1–2 mục quy hoạch, tiêu chuẩn chức vụ. */
export const seedDemoPlanning = (): Promise<PlanningSampleResult> =>
  seedPlanningSample({ prefix: 'DM', workHistoryPerEmployee: 4, entriesPerEmployee: 2, seed: 17 });
