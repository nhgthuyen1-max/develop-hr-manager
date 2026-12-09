import ExcelJS from 'exceljs';
import { createWorkbook, safeCell, workbookToBuffer } from '../../lib/excel';
import { Choice, definitionHash, ImportColumn } from './columns';
import { DATA_SHEET_NAME, META_SHEET_NAME } from './xlsx-reader';

export const GUIDE_SHEET_NAME = 'Hướng dẫn';
export const CATALOG_SHEET_NAME = 'Danh mục';
export const DATE_FORMAT = 'dd/mm/yyyy';
const TEXT_FORMAT = '@';
const CHECKBOX_CHOICES = ['Có', 'Không'];
const HEADER_ROWS = 2;
/** Dòng đầu của danh sách mục ở sheet "Danh mục" (hàng 1 = tên trường, hàng 2 = "Mã"/"Tên"). */
const FIRST_CHOICE_ROW = 3;

/** exceljs có `dataValidations.add(vùng, luật)` ở runtime nhưng không khai báo trong kiểu. */
interface RangeValidations {
  dataValidations: { add(range: string, validation: ExcelJS.DataValidation): void };
}

export interface TemplateSpec {
  /** `employees`, `function` hoặc `catalog` (ghi vào `_meta`). */
  target: 'employees' | 'function' | 'catalog' | 'training';
  functionCode?: string;
  /** Mã danh mục (chỉ khi `target = catalog`). */
  catalogCode?: string;
  /** Mã loại hình đào tạo (chỉ khi `target = training`). */
  trainingType?: string;
  /** Băm định nghĩa riêng (mặc định băm theo cột); lớp đào tạo băm thêm ánh xạ trường. */
  definitionHash?: string;
  columns: ImportColumn[];
  /** Số dòng dữ liệu tối đa (để phủ data validation và định dạng). */
  maxRows: number;
}

const GENERAL_RULES = [
  'Chỉ nhận tệp Excel định dạng .xlsx. Tệp .xls hoặc .csv phải mở bằng Excel và chọn "Lưu thành → Excel Workbook (.xlsx)".',
  'Không sửa hàng 1 (nhãn) và hàng 2 (mã kỹ thuật), không chèn hoặc xóa cột; dữ liệu bắt đầu từ hàng 3.',
  'Mỗi dòng là một bản ghi. Tối đa 10.000 dòng và 10 MB mỗi tệp. Dòng trống được bỏ qua.',
  'Ngày nhập theo dạng dd/MM/yyyy (ví dụ 31/12/2020).',
  'Cột danh mục: nhập MÃ của mục (xem sheet "Danh mục"), không nhập tên. Mã không phân biệt hoa/thường.',
  'Mã CBVC là bắt buộc và không phân biệt hoa/thường (cb001 được hiểu là CB001).',
  'Tệp đính kèm và ảnh không nhập được qua Excel.',
  'Nếu có bất kỳ dòng nào lỗi thì không dòng nào được nhập; sửa lỗi rồi tải lại.',
  'Khi bạn xác nhận nhập, hệ thống sao lưu dữ liệu trước khi ghi và tạm khóa ghi với mọi người trong lúc nhập (thường vài giây đến vài chục giây).',
];

const CATALOG_RULES = [
  'Chỉ nhận tệp Excel định dạng .xlsx. Tệp .xls hoặc .csv phải mở bằng Excel và chọn "Lưu thành → Excel Workbook (.xlsx)".',
  'Không sửa hàng 1 (nhãn) và hàng 2 (mã kỹ thuật), không chèn hoặc xóa cột; dữ liệu bắt đầu từ hàng 3.',
  'Mỗi dòng là một biểu ghi mới. Tối đa 10.000 dòng và 10 MB mỗi tệp. Dòng trống được bỏ qua.',
  'Mã tối đa 50 ký tự, Tên tối đa 200 ký tự; cả hai đều bắt buộc.',
  'Mã đã có trong danh mục (không phân biệt hoa/thường) hoặc lặp lại trong tệp thì dòng đó bị bỏ qua, không báo lỗi.',
  'Các trường thông tin khác của biểu ghi để trống, nhập tay sau khi nhập xong.',
  'Nếu có bất kỳ dòng nào lỗi thì không dòng nào được nhập; sửa lỗi rồi tải lại.',
  'Khi bạn xác nhận nhập, hệ thống sao lưu dữ liệu trước khi ghi và tạm khóa ghi với mọi người trong lúc nhập.',
];

const TRAINING_RULES = [
  ...GENERAL_RULES.slice(0, 2),
  'Mỗi dòng là một lớp đào tạo của đúng loại hình ghi trong tên tệp biểu mẫu. Tối đa 10.000 dòng và 10 MB mỗi tệp. Dòng trống được bỏ qua.',
  'Ngày nhập theo dạng dd/MM/yyyy (ví dụ 31/12/2020); Ngày kết thúc không được trước Ngày bắt đầu. Kinh phí là số nguyên không âm (đồng).',
  'Cột "Đã hoàn thành (C/K)": nhập C (đã hoàn thành) hoặc K (chưa); để trống được hiểu là C. Chỉ lớp đã hoàn thành mới sinh bản ghi văn bằng ở hồ sơ.',
  'Các cột sau cột "Đã hoàn thành" là thông tin văn bằng của hồ sơ. Nếu Ngày kết thúc/Tên trường đã nhập thì giá trị của lớp được ưu tiên so với ô cùng ý nghĩa ở phần văn bằng.',
  'Cột danh mục: nhập MÃ của mục (xem sheet "Danh mục"), không nhập tên. Mã không phân biệt hoa/thường.',
  'Mã CBVC là bắt buộc và không phân biệt hoa/thường (cb001 được hiểu là CB001).',
  'Lớp trùng (cùng Mã CBVC, cùng loại hình, cùng Tên lớp — không phân biệt dấu/hoa thường — và cùng Ngày bắt đầu) với lớp đã có hoặc dòng phía trên sẽ bị bỏ qua, trừ khi bạn chọn "Vẫn nhập".',
  'Nếu có bất kỳ dòng nào lỗi thì không dòng nào được nhập; sửa lỗi rồi tải lại. Nếu quản trị viên đổi cấu hình liên kết, hãy tải biểu mẫu mới.',
  GENERAL_RULES[GENERAL_RULES.length - 1],
];

const KIND_LABEL: Record<ImportColumn['kind'], string> = {
  text: 'Văn bản', number: 'Số', date: 'Ngày', catalog: 'Danh mục (nhập mã)', checkbox: 'Có/Không', gender: 'Danh mục (nhập mã)', lookup: 'Danh mục (nhập mã)',
};

const headerLabel = (column: ImportColumn): string => `${column.label}${column.required ? ' *' : ''}`;

function constraintText(column: ImportColumn): string {
  const parts: string[] = [];
  if (column.kind === 'text') {
    if (column.maxLength !== undefined) parts.push(`Tối đa ${column.maxLength} ký tự`);
    if (column.multiline) parts.push('Được nhiều dòng');
  }
  if (column.kind === 'number') {
    if (column.integer) parts.push('Số nguyên');
    if (column.min !== undefined) parts.push(`Tối thiểu ${column.min}`);
    if (column.max !== undefined) parts.push(`Tối đa ${column.max}`);
  }
  if (column.kind === 'date') parts.push('Dạng dd/MM/yyyy');
  if (column.kind === 'catalog' || column.kind === 'gender' || column.kind === 'lookup') {
    parts.push(`Nhập MÃ thuộc danh mục "${column.catalogName ?? column.label}" (xem sheet "${CATALOG_SHEET_NAME}")`);
  }
  if (column.kind === 'checkbox') parts.push('Có/Không (x, 1/0, TRUE/FALSE cũng được; trống = Không)');
  return parts.join('; ');
}

function exampleText(column: ImportColumn): string {
  switch (column.kind) {
    case 'text': return column.key === 'staffCode' ? 'CB001' : column.key === 'code' ? 'A1' : column.key === 'name' ? 'Viên chức loại A1' : 'Văn bản';
    case 'number': return String(column.min !== undefined && column.min > 0 ? column.min : 100);
    case 'date': return '31/12/2020';
    case 'checkbox': return 'Có';
    default: return column.choices?.[0]?.code ?? '';
  }
}

function addDataSheet(workbook: ExcelJS.Workbook, spec: TemplateSpec): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(DATA_SHEET_NAME, { views: [{ state: 'frozen', ySplit: HEADER_ROWS }] });
  const labelRow = sheet.getRow(1);
  const keyRow = sheet.getRow(2);
  spec.columns.forEach((column, i) => {
    const target = sheet.getColumn(i + 1);
    target.width = Math.min(Math.max(column.label.length + 6, 14), 40);
    if (column.kind === 'date') target.numFmt = DATE_FORMAT;
    else if (column.textFormat) target.numFmt = TEXT_FORMAT;
    labelRow.getCell(i + 1).value = safeCell(headerLabel(column));
    keyRow.getCell(i + 1).value = column.key;
  });
  labelRow.font = { bold: true };
  keyRow.font = { italic: true, color: { argb: 'FF808080' } };
  return sheet;
}

/** Sheet "Danh mục": mỗi cột chọn được 2 cột (Mã, Tên). Trả về vị trí cột mã của từng trường để dựng data validation. */
function addCatalogSheet(workbook: ExcelJS.Workbook, columns: ImportColumn[]): Map<string, { letter: string; count: number }> {
  const sheet = workbook.addWorksheet(CATALOG_SHEET_NAME, { views: [{ state: 'frozen', ySplit: HEADER_ROWS }] });
  const positions = new Map<string, { letter: string; count: number }>();
  let next = 1;
  for (const column of columns) {
    if (column.kind !== 'catalog' && column.kind !== 'gender' && column.kind !== 'lookup') continue;
    const choices: readonly Choice[] = column.choices ?? [];
    sheet.getCell(1, next).value = safeCell(column.catalogName ?? column.label);
    sheet.getCell(1, next).font = { bold: true };
    sheet.getCell(2, next).value = 'Mã';
    sheet.getCell(2, next + 1).value = 'Tên';
    sheet.getRow(2).font = { bold: true };
    sheet.getColumn(next).numFmt = TEXT_FORMAT;
    sheet.getColumn(next).width = 18;
    sheet.getColumn(next + 1).width = 34;
    choices.forEach((choice, i) => {
      sheet.getCell(FIRST_CHOICE_ROW + i, next).value = safeCell(choice.code);
      sheet.getCell(FIRST_CHOICE_ROW + i, next + 1).value = safeCell(choice.name);
    });
    positions.set(column.key, { letter: sheet.getColumn(next).letter, count: choices.length });
    next += 2;
  }
  return positions;
}

function addValidations(
  sheet: ExcelJS.Worksheet,
  spec: TemplateSpec,
  positions: Map<string, { letter: string; count: number }>,
): void {
  const lastRow = HEADER_ROWS + spec.maxRows;
  spec.columns.forEach((column, i) => {
    const letter = sheet.getColumn(i + 1).letter;
    const range = `${letter}${HEADER_ROWS + 1}:${letter}${lastRow}`;
    let formula: string | undefined;
    if (column.kind === 'checkbox') formula = `"${CHECKBOX_CHOICES.join(',')}"`;
    const position = positions.get(column.key);
    if (position && position.count > 0) {
      const last = FIRST_CHOICE_ROW + position.count - 1;
      formula = `'${CATALOG_SHEET_NAME}'!$${position.letter}$${FIRST_CHOICE_ROW}:$${position.letter}$${last}`;
    }
    if (!formula) return;
    // Chỉ hỗ trợ chọn: backend vẫn kiểm tra lại, nên chỉ cảnh báo (không chặn) khi gõ giá trị khác.
    (sheet as unknown as RangeValidations).dataValidations.add(range, {
      type: 'list',
      allowBlank: true,
      formulae: [formula],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Giá trị chưa có trong danh sách',
      error: 'Hãy chọn từ danh sách (mã trong sheet "Danh mục").',
    });
  });
}

function addGuideSheet(workbook: ExcelJS.Workbook, dataSheet: ExcelJS.Worksheet, columns: ImportColumn[], rules: readonly string[] = GENERAL_RULES): void {
  const sheet = workbook.addWorksheet(GUIDE_SHEET_NAME);
  sheet.getColumn(1).width = 10;
  [2, 3, 4, 5, 6, 7].forEach((c, i) => {
    sheet.getColumn(c).width = [30, 26, 20, 11, 60, 18][i];
  });
  sheet.getCell(1, 1).value = 'Quy tắc chung';
  sheet.getCell(1, 1).font = { bold: true };
  rules.forEach((rule, i) => {
    sheet.getCell(2 + i, 1).value = `${i + 1}. ${rule}`;
  });
  const headerRow = rules.length + 3;
  ['Cột', 'Tên trường', 'Mã kỹ thuật', 'Kiểu', 'Bắt buộc', 'Ràng buộc', 'Ví dụ'].forEach((title, i) => {
    sheet.getCell(headerRow, i + 1).value = title;
  });
  sheet.getRow(headerRow).font = { bold: true };
  columns.forEach((column, i) => {
    const values = [
      dataSheet.getColumn(i + 1).letter, column.label, column.key, KIND_LABEL[column.kind],
      column.required ? 'Có' : 'Không', constraintText(column), exampleText(column),
    ];
    values.forEach((value, c) => {
      sheet.getCell(headerRow + 1 + i, c + 1).value = safeCell(value);
    });
  });
}

function addMetaSheet(workbook: ExcelJS.Workbook, spec: TemplateSpec, createdAt: Date): void {
  const sheet = workbook.addWorksheet(META_SHEET_NAME, { state: 'hidden' });
  const rows: [string, string][] = [
    ['target', spec.target],
    ['functionCode', spec.functionCode ?? ''],
    ...(spec.target === 'catalog' ? [['catalogCode', spec.catalogCode ?? ''] as [string, string]] : []),
    ...(spec.target === 'training' ? [['trainingType', spec.trainingType ?? ''] as [string, string]] : []),
    ['definitionHash', spec.definitionHash ?? definitionHash(spec.columns)],
    ['createdAt', createdAt.toISOString()],
  ];
  rows.forEach(([key, value], i) => {
    sheet.getCell(i + 1, 1).value = key;
    sheet.getCell(i + 1, 2).value = value;
  });
}

/** Workbook biểu mẫu: Dữ liệu, Hướng dẫn, Danh mục và `_meta` (ẩn). Tệp lỗi dùng lại rồi điền dữ liệu vào sheet "Dữ liệu". */
export function buildTemplateWorkbook(spec: TemplateSpec, now: Date = new Date()): { workbook: ExcelJS.Workbook; dataSheet: ExcelJS.Worksheet } {
  const workbook = createWorkbook();
  const dataSheet = addDataSheet(workbook, spec);
  if (spec.target === 'catalog') {
    addGuideSheet(workbook, dataSheet, spec.columns, CATALOG_RULES);
    addMetaSheet(workbook, spec, now);
    return { workbook, dataSheet };
  }
  addGuideSheet(workbook, dataSheet, spec.columns, spec.target === 'training' ? TRAINING_RULES : GENERAL_RULES);
  const positions = addCatalogSheet(workbook, spec.columns);
  addValidations(dataSheet, spec, positions);
  addMetaSheet(workbook, spec, now);
  return { workbook, dataSheet };
}

/** Dựng biểu mẫu `.xlsx` theo định nghĩa hiện hành. */
export async function buildTemplate(spec: TemplateSpec, now: Date = new Date()): Promise<Buffer> {
  return workbookToBuffer(buildTemplateWorkbook(spec, now).workbook);
}
