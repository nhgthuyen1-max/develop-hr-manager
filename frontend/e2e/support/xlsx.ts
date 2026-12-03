import ExcelJS from 'exceljs';

/** Điền dữ liệu từ hàng 3 vào bản sao của biểu mẫu; cột nhận dạng theo chuỗi có trong hàng 1 (nhãn) hoặc bằng hàng 2 (mã kỹ thuật). */
export async function fillTemplate(templatePath: string, rows: Record<string, string>[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(templatePath);
  const sheet = workbook.worksheets[0];
  const columnOf = (key: string): number => {
    for (let column = 1; column <= sheet.columnCount; column += 1) {
      const label = String(sheet.getRow(1).getCell(column).value ?? '');
      const code = String(sheet.getRow(2).getCell(column).value ?? '');
      if (code === key || label.includes(key)) return column;
    }
    throw new Error(`Biểu mẫu không có cột "${key}"`);
  };
  rows.forEach((row, index) => {
    for (const [key, value] of Object.entries(row)) sheet.getRow(index + 3).getCell(columnOf(key)).value = value;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export const xlsxFile = (name: string, buffer: Buffer) => ({
  name,
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer,
});
