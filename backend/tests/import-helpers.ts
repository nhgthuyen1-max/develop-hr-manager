import ExcelJS from 'exceljs';
import JSZip from 'jszip';

export type SheetSpec = {
  name?: string;
  rows: (ExcelJS.CellValue | undefined)[][];
};

/** Sinh `.xlsx` trong bộ nhớ cho test (không có tệp mẫu trong repo). */
export async function buildXlsx(specs: SheetSpec[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  for (const spec of specs) {
    const sheet = workbook.addWorksheet(spec.name ?? 'Dữ liệu');
    spec.rows.forEach((values, r) => {
      values.forEach((value, c) => {
        if (value !== undefined) sheet.getCell(r + 1, c + 1).value = value;
      });
    });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Bảng chuẩn: hàng 1 nhãn, hàng 2 mã kỹ thuật, dữ liệu từ hàng 3. */
export async function buildTemplateLikeXlsx(
  labels: string[],
  keys: string[],
  data: (ExcelJS.CellValue | undefined)[][],
): Promise<Buffer> {
  return buildXlsx([{ rows: [labels, keys, ...data] }]);
}

/** Thêm/sửa mục trong một `.xlsx` hợp lệ (dựng zip lại bằng jszip). */
export async function withZipEntries(base: Buffer, entries: Record<string, Buffer | string | null>): Promise<Buffer> {
  const zip = await JSZip.loadAsync(base);
  for (const [name, content] of Object.entries(entries)) {
    if (content === null) zip.remove(name);
    else zip.file(name, content);
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
