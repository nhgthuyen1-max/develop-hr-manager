import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import type { DbRow, Tx } from '../../lib/soft-delete';
import { configGaps } from './constants';
import { loadFacts, WARNING, type Fact } from './facts';

type Db = Tx | ReturnType<typeof getDb>;

/** Một lượt cần bổ sung thông tin (chặn xuất chính thức) hoặc cần lưu ý (cảnh báo). */
export interface CheckRow {
  courseId: number;
  staffCode: string;
  fullName: string;
  departmentName: string;
  className: string;
  startDate: string | null;
  reasons: string[];
}

export interface CheckResult {
  year: number;
  /** Lượt thiếu dữ liệu: biểu BNV chỉ xuất chính thức khi danh sách này rỗng. */
  blocking: CheckRow[];
  warnings: CheckRow[];
  /** Số lượt theo từng lý do (cả lý do chặn lẫn cảnh báo; phân biệt bằng nội dung lý do). */
  byReason: Record<string, number>;
  /** Cấu hình báo cáo chưa đủ (loại nhân viên Viên chức / dân tộc đa số): chặn xuất BNV chính thức dù không có lượt thiếu. */
  configIncomplete: boolean;
  configReasons: string[];
}

const toRow = (f: Fact, reasons: string[]): CheckRow => ({
  courseId: f.courseId, staffCode: f.staffCode, fullName: f.fullName, departmentName: f.departmentName,
  className: f.className, startDate: f.startDate, reasons,
});

/** Lớp tạo trong năm (giờ VN) nhưng chưa có ngày bắt đầu: không thuộc năm nào nên không vào biểu (GA1). */
async function undatedCourses(db: Db, year: number): Promise<CheckRow[]> {
  const { rows } = await sql<DbRow>`
    SELECT c.id, c.class_name, e.staff_code, e.full_name, d.name AS department_name
    FROM training_courses c
      JOIN employees e ON e.id = c.employee_id
      JOIN departments d ON d.id = e.department_id
    WHERE c.deleted_at IS NULL AND e.deleted_at IS NULL AND c.start_date IS NULL
      AND substr(datetime(c.created_at, '+7 hours'), 1, 4) = ${String(year)}
    ORDER BY c.id`.execute(db);
  return rows.map((r) => ({
    courseId: r.id, staffCode: r.staff_code, fullName: r.full_name, departmentName: r.department_name,
    className: r.class_name, startDate: null, reasons: [WARNING.noStartDate],
  }));
}

/** `GET /api/training-reports/check`: lượt thiếu dữ liệu và cảnh báo của năm, đọc hồ sơ nhân sự hiện tại. */
export async function checkYear(year: number, db: Db = getDb()): Promise<CheckResult> {
  const { facts, config } = await loadFacts(year, db);
  const blocking = facts.filter((f) => f.reasons.length > 0).map((f) => toRow(f, f.reasons));
  const warnings = [
    ...facts.filter((f) => f.warnings.length > 0).map((f) => toRow(f, f.warnings)),
    ...(await undatedCourses(db, year)),
  ];
  const byReason: Record<string, number> = {};
  for (const row of [...blocking, ...warnings]) for (const reason of row.reasons) byReason[reason] = (byReason[reason] ?? 0) + 1;
  const configReasons = configGaps(config);
  return { year, blocking, warnings, byReason, configIncomplete: configReasons.length > 0, configReasons };
}
