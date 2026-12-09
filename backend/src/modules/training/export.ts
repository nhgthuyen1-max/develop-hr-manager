import { todayVN } from '../../lib/age';
import { badRequest } from '../../lib/errors';
import { addTableSheet, CellValue, createWorkbook, formatDateVN, workbookToBuffer } from '../../lib/excel';
import { countCourses, CourseListQuery, listAllCourses } from './list-query';

/** Tối đa số dòng xuất (DT-US9). */
export const TRAINING_EXPORT_MAX_ROWS = 20000;

export const trainingExportName = (today = todayVN()): string => `dao-tao-boi-duong-${today.replace(/-/g, '')}.xlsx`;

const LINK_LABEL: Record<string, string> = { LINKED: 'Đã liên kết hồ sơ', NOT_COMPLETED: 'Chưa hoàn thành', NO_LINK: 'Không liên kết' };
const HEADERS = [
  'STT', 'Mã CBVC', 'Họ tên', 'Đơn vị', 'Khoa/phòng', 'Loại hình', 'Tên lớp', 'Ngày bắt đầu', 'Ngày kết thúc',
  'Trường/nơi đào tạo', 'Mức', 'Kinh phí', 'Ngày hồ sơ', 'Hoàn thành', 'Liên kết hồ sơ',
];
const COST_COLUMN = HEADERS.indexOf('Kinh phí');
const LABEL_COLUMN = HEADERS.indexOf('Tên lớp');

/** Xuất `.xlsx` lớp đào tạo theo bộ lọc (phân trang bị bỏ qua), dòng cuối là tổng kinh phí. */
export async function buildTrainingExport(query: CourseListQuery): Promise<Buffer> {
  const total = await countCourses(query);
  if (total > TRAINING_EXPORT_MAX_ROWS) {
    throw badRequest(`Có ${total} lớp đào tạo, vượt giới hạn ${TRAINING_EXPORT_MAX_ROWS}. Vui lòng thu hẹp bộ lọc`);
  }
  const courses = await listAllCourses(query, TRAINING_EXPORT_MAX_ROWS);
  const rows = courses.map((c, i): CellValue[] => [
    i + 1, c.staffCode, c.fullName, c.unit.name, c.department.name, c.type.name, c.className, formatDateVN(c.startDate), formatDateVN(c.endDate),
    c.schoolName, c.levelName, c.cost, formatDateVN(c.dossierDate), c.completed ? 'Có' : 'Không', LINK_LABEL[c.linkStatus] ?? c.linkStatus,
  ]);
  const totalRow: CellValue[] = HEADERS.map(() => null);
  totalRow[LABEL_COLUMN] = 'Tổng kinh phí';
  totalRow[COST_COLUMN] = courses.reduce((sum, c) => sum + (c.cost ?? 0), 0);
  const workbook = createWorkbook();
  addTableSheet(workbook, 'Đào tạo bồi dưỡng', HEADERS, [...rows, totalRow]);
  return workbookToBuffer(workbook);
}
