import type ExcelJS from 'exceljs';
import type { Response } from 'express';
import { todayVN } from '../../lib/age';
import { addTableSheet, formatDateVN, XLSX_MIME } from '../../lib/excel';

/** Chú thích GA8 ghi trên mọi biểu/danh sách xuất: thông tin nhân sự lấy theo hồ sơ hiện tại. */
export const profileNote = (year: number, today = todayVN()): string =>
  `Thông tin nhân sự theo hồ sơ tại ngày xuất ${formatDateVN(today)}; tuổi tính đến 31/12/${year}`;

/** Sheet "Điều kiện": năm báo cáo, người xuất, thời điểm xuất và chú thích GA8 (cùng các dòng bổ sung nếu có). */
export function addConditionSheet(
  workbook: ExcelJS.Workbook,
  info: { year: number; exportedBy: string; today?: string; extra?: [string, string][] },
): void {
  const today = info.today ?? todayVN();
  addTableSheet(workbook, 'Điều kiện', ['Mục', 'Giá trị'], [
    ['Năm báo cáo', String(info.year)],
    ['Người xuất', info.exportedBy],
    ['Ngày xuất', formatDateVN(today)],
    ...(info.extra ?? []),
    ['Chú thích', profileNote(info.year, today)],
  ]).getColumn(2).width = 80;
}

/** Gửi tệp `.xlsx` về trình duyệt. */
export function sendXlsx(res: Response, fileName: string, buffer: Buffer): void {
  res.attachment(fileName);
  res.set({ 'Content-Type': XLSX_MIME, 'Cache-Control': 'no-store' });
  res.send(buffer);
}
