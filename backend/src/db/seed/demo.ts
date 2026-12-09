import { SalarySampleResult, seedSalarySample } from './catalog-sample';
import { SampleResult, seedSampleEmployees } from './sample-data';
import { PlanningSampleResult, seedPlanningSample } from './planning-sample';
import { TrainingSampleResult, seedTrainingSample } from './training-sample';

export const DEMO_EMPLOYEES = 50;

/** `seed:demo`: 50 nhân sự mẫu (Mã CBVC `DM00001`…) với vài bản ghi chức năng mỗi người. */
export const seedDemo = (): Promise<SampleResult> =>
  seedSampleEmployees({ employees: DEMO_EMPLOYEES, recordsPerEmployee: 4, prefix: 'DM', idPrefix: '079', seed: 11 });

/** Quy hoạch mẫu cho 50 nhân sự `DM`: 4 dòng QTCT có chức vụ/chức danh, 1–2 mục quy hoạch, tiêu chuẩn chức vụ. */
export const seedDemoPlanning = (): Promise<PlanningSampleResult> =>
  seedPlanningSample({ prefix: 'DM', workHistoryPerEmployee: 4, entriesPerEmployee: 2, seed: 17 });

/** Ví dụ lương (Xếp loại lương → Bậc lương → Hệ số) cho nhân sự `DM`. Tách khỏi `seedDemo` để không đụng bảng danh mục trên DB chưa lên 009. */
export const seedDemoSalary = (): Promise<SalarySampleResult> => seedSalarySample({ prefix: 'DM' });

/** Lớp đào tạo mẫu (~3 lớp/người, đủ 4 loại hình, có lớp chưa hoàn thành) cho nhân sự `DM`, tạo qua đường chính thức (có bản ghi liên kết). */
export const seedDemoTraining = (): Promise<TrainingSampleResult> => seedTrainingSample({ prefix: 'DM', coursesPerEmployee: 3, seed: 41 });
