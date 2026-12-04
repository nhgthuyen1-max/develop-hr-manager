import ExcelJS from 'exceljs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ADMIN, USER } from './support/accounts';
import { createEmployee, expectSavedEmployee, pickOption } from './support/employees';
import { login } from './support/session';
import { fillTemplate, xlsxFile } from './support/xlsx';
import { confirmTwoStepDelete } from './support/ui';

const FUNCTION_NAME = 'Chứng chỉ hành nghề';
const MAIN_EMPLOYEE = { staffCode: 'NV001', fullName: 'Nguyễn Văn An' };
const SCAN = { name: 'scan-cchn.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n') };

let mainEmployeeId = '';
let adminContext: BrowserContext;
let userContext: BrowserContext;
let admin: Page;
let user: Page;

async function addCertificate(page: Page, data: { type: string; number: string; file?: typeof SCAN }): Promise<void> {
  await page.getByRole('tab', { name: FUNCTION_NAME }).click();
  await page.getByRole('button', { name: 'Thêm bản ghi' }).first().click();
  const dialog = page.getByRole('dialog');
  await pickOption(page, 'Loại chứng chỉ', data.type);
  await dialog.getByRole('textbox', { name: /^Số chứng chỉ/ }).fill(data.number);
  if (data.file) {
    await dialog.locator('input[type=file]').setInputFiles(data.file);
    await expect(dialog.getByRole('button', { name: data.file.name })).toBeVisible();
  }
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  adminContext = await browser.newContext();
  userContext = await browser.newContext();
  admin = await adminContext.newPage();
  user = await userContext.newPage();
  await login(admin, ADMIN);
  await login(user, USER);
});

test.afterAll(async () => {
  await adminContext.close();
  await userContext.close();
});

test('ADMIN tạo chức năng "Chứng chỉ hành nghề" với 3 trường, 1 trường lọc', async () => {
  await admin.goto('/admin/functions');
  await admin.getByRole('button', { name: 'Thêm chức năng' }).click();
  await admin.getByLabel('Tên chức năng').fill(FUNCTION_NAME);
  await admin.getByRole('button', { name: 'Lưu' }).click();
  await expect(admin.getByRole('heading', { name: FUNCTION_NAME })).toBeVisible();

  // Danh mục riêng với 2 mục.
  await admin.getByRole('tab', { name: /^Danh mục/ }).click();
  await admin.getByRole('button', { name: 'Thêm danh mục' }).click();
  await admin.getByLabel('Tên danh mục').fill('Loại chứng chỉ');
  await admin.getByRole('button', { name: 'Lưu' }).click();
  for (const [code, name] of [['CCHN', 'Chứng chỉ hành nghề khám bệnh'], ['CCDUOC', 'Chứng chỉ hành nghề dược']]) {
    await admin.getByRole('button', { name: 'Thêm mục' }).click();
    await admin.getByRole('dialog').getByRole('textbox', { name: /^Mã/ }).fill(code);
    await admin.getByRole('dialog').getByRole('textbox', { name: /^Tên/ }).fill(name);
    await admin.getByRole('button', { name: 'Lưu' }).click();
    await expect(admin.getByRole('cell', { name, exact: true })).toBeVisible();
  }

  // Ba trường: danh mục (bắt buộc, lọc), văn bản (bắt buộc), tệp (không bắt buộc).
  await admin.getByRole('tab', { name: /^Trường/ }).click();
  await admin.getByRole('button', { name: 'Thêm trường' }).first().click();
  await admin.getByLabel('Nhãn').fill('Loại chứng chỉ');
  await admin.getByLabel('Kiểu').selectOption({ label: 'Danh mục' });
  await admin.getByRole('dialog').getByRole('combobox', { name: /^Danh mục/ }).selectOption({ label: 'Loại chứng chỉ' });
  await admin.getByLabel('Bắt buộc').check();
  await admin.getByLabel('Cho phép lọc').check();
  await admin.getByRole('button', { name: 'Lưu' }).click();

  await admin.getByRole('button', { name: 'Thêm trường' }).first().click();
  await admin.getByLabel('Nhãn').fill('Số chứng chỉ');
  await admin.getByLabel('Bắt buộc').check();
  await admin.getByRole('button', { name: 'Lưu' }).click();

  await admin.getByRole('button', { name: 'Thêm trường' }).first().click();
  await admin.getByLabel('Nhãn').fill('Bản scan');
  await admin.getByLabel('Kiểu').selectOption({ label: 'Tệp đính kèm' });
  await admin.getByRole('button', { name: 'Lưu' }).click();

  await expect(admin.getByRole('tab', { name: 'Trường (3)' })).toBeVisible();
});


test('USER tạo nhân sự rồi thêm bản ghi chức năng kèm tệp', async () => {
  await createEmployee(user, MAIN_EMPLOYEE);
  await expectSavedEmployee(user, MAIN_EMPLOYEE);
  mainEmployeeId = /\/employees\/(\d+)/.exec(user.url())?.[1] ?? '';
  expect(mainEmployeeId).not.toBe('');

  await addCertificate(user, { type: 'khám bệnh', number: 'CCHN-0001', file: SCAN });
  await expect(user.getByRole('cell', { name: 'CCHN-0001' })).toBeVisible();
});

test('lọc theo trường mới tìm thấy đúng người; xuất Excel có sheet chức năng; thống kê', async () => {
  const second = { staffCode: 'NV002', fullName: 'Trần Thị Bình' };
  await createEmployee(user, second);
  await expectSavedEmployee(user, second);
  await addCertificate(user, { type: 'dược', number: 'CCD-0002' });

  await user.goto('/employees');
  await user.getByRole('button', { name: 'Lọc theo chức năng' }).click();
  await pickOption(user, 'Chức năng', FUNCTION_NAME);
  await pickOption(user, 'Trường', 'Loại chứng chỉ');
  await pickOption(user, 'Giá trị', 'khám bệnh');
  await user.getByRole('button', { name: 'Thêm điều kiện' }).click();
  await expect(user.getByRole('link', { name: MAIN_EMPLOYEE.staffCode })).toBeVisible();
  await expect(user.getByText(second.staffCode)).toHaveCount(0);

  await user.getByRole('button', { name: 'Xuất Excel' }).click();
  await user.getByRole('checkbox', { name: FUNCTION_NAME }).check();
  const [download] = await Promise.all([user.waitForEvent('download'), user.getByRole('button', { name: 'Tải về' }).click()]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(await download.path());
  const names = workbook.worksheets.map((sheet) => sheet.name);
  expect(names.some((name) => name.includes('Chứng chỉ'))).toBe(true);
  const sheet = workbook.worksheets.find((candidate) => candidate.name.includes('Chứng chỉ'));
  expect(sheet?.getSheetValues().flat().join('|')).toContain('CCHN-0001');

  await user.goto('/stats');
  const functionStats = user.getByRole('region', { name: 'Thống kê theo trường của chức năng' });
  await expect(functionStats.getByRole('cell', { name: 'Chứng chỉ hành nghề khám bệnh' })).toBeVisible();
  await expect(functionStats.getByRole('cell', { name: 'Chứng chỉ hành nghề dược' })).toBeVisible();
});

test('USER nhập Mã CBVC trùng khác hoa/thường → lỗi; mở hồ sơ bằng ô "Mở theo Mã CBVC"', async () => {
  await createEmployee(user, { staffCode: 'nv001', fullName: 'Người Trùng Mã' });
  await expect(user.getByText('Mã CBVC đã tồn tại').first()).toBeVisible();
  await expect(user).toHaveURL(/\/employees\/new$/);

  await user.goto('/employees');
  await user.getByRole('textbox', { name: 'Mở hồ sơ theo Mã CBVC' }).fill('nv001');
  await user.keyboard.press('Enter');
  await expect(user.getByRole('heading', { name: `${MAIN_EMPLOYEE.staffCode} — ${MAIN_EMPLOYEE.fullName}` })).toBeVisible();
});

test('ADMIN đổi Mã CBVC → bản ghi chức năng còn nguyên, tìm theo mã mới thấy', async () => {
  await admin.goto(`/employees/${mainEmployeeId}/edit`);
  await admin.getByRole('button', { name: 'Đổi mã' }).click();
  await admin.getByRole('textbox', { name: /^Mã CBVC mới/ }).fill('NV001B');
  await admin.getByRole('dialog').getByRole('button', { name: 'Đổi mã' }).click();
  await expect(admin.getByRole('heading', { name: /^NV001B — / })).toBeVisible();

  await admin.getByRole('tab', { name: FUNCTION_NAME }).click();
  await expect(admin.getByRole('cell', { name: 'CCHN-0001' })).toBeVisible();

  await admin.goto('/employees');
  await admin.getByRole('searchbox', { name: 'Tìm kiếm' }).fill('NV001B');
  await expect(admin.getByRole('link', { name: 'NV001B' })).toBeVisible();
  MAIN_EMPLOYEE.staffCode = 'NV001B';
});

async function downloadTemplate(page: Page, target: RegExp): Promise<string> {
  await page.goto('/import');
  await page.getByRole('radio', { name: target }).check();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải biểu mẫu' }).click()]);
  return await download.path();
}

async function chooseFile(page: Page, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  await page.getByTestId('import-file-input').setInputFiles(file);
}

test('USER nhập Excel chức năng: chặn .csv, báo lỗi đúng dòng/cột, sửa rồi nhập, có sao lưu "Trước khi nhập"', async () => {
  const templatePath = await downloadTemplate(user, new RegExp(`Chức năng: ${FUNCTION_NAME}`));
  const template = new ExcelJS.Workbook();
  await template.xlsx.readFile(templatePath);
  const headers = template.worksheets[0].getRow(1).values as (string | undefined)[];
  expect(headers.join('|')).not.toContain('Bản scan');

  // Tệp .csv bị chặn phía client, kèm hướng dẫn.
  await chooseFile(user, { name: 'du-lieu.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  await expect(user.getByRole('alert').filter({ hasText: 'Lưu thành' })).toBeVisible();
  await expect(user.getByRole('button', { name: 'Kiểm tra tệp' })).toBeDisabled();

  // Tệp 3 dòng, dòng thứ 2 (hàng 4) có mã danh mục sai.
  const rows = (badCode: string) => [
    { staffCode: MAIN_EMPLOYEE.staffCode, loai_chung_chi: 'CCDUOC', so_chung_chi: 'IMP-0001' },
    { staffCode: 'NV002', loai_chung_chi: badCode, so_chung_chi: 'IMP-0002' },
    { staffCode: 'NV002', loai_chung_chi: 'CCHN', so_chung_chi: 'IMP-0003' },
  ];
  await chooseFile(user, xlsxFile('chung-chi-loi.xlsx', await fillTemplate(templatePath, rows('SAI'))));
  await user.getByRole('button', { name: 'Kiểm tra tệp' }).click();
  const errors = user.getByRole('region', { name: 'Lỗi theo dòng' });
  const errorRow = errors.getByRole('row').filter({ hasText: 'SAI' });
  await expect(errorRow).toHaveCount(1);
  await expect(errorRow).toContainText('4');
  await expect(errorRow).toContainText('Loại chứng chỉ');
  await expect(user.getByRole('button', { name: /^Xác nhận nhập/ })).toBeDisabled();
  const [errorFile] = await Promise.all([user.waitForEvent('download'), user.getByRole('button', { name: 'Tải tệp lỗi' }).click()]);
  expect(errorFile.suggestedFilename()).toMatch(/\.xlsx$/);

  // Sửa mã sai → kiểm tra lại 0 lỗi → xác nhận.
  await user.getByRole('button', { name: 'Kiểm tra lại với tệp khác' }).click();
  await chooseFile(user, xlsxFile('chung-chi-dung.xlsx', await fillTemplate(templatePath, rows('CCDUOC'))));
  await user.getByRole('button', { name: 'Kiểm tra tệp' }).click();
  await expect(user.getByRole('heading', { name: /Kết quả kiểm tra/ })).toBeVisible();
  await expect(user.getByRole('region', { name: 'Lỗi theo dòng' })).toHaveCount(0);
  await user.getByRole('button', { name: 'Xác nhận nhập 3 dòng' }).click();
  await expect(user.getByRole('alertdialog')).toContainText('sao lưu toàn bộ dữ liệu');
  await user.getByRole('alertdialog').getByRole('button', { name: 'Nhập dữ liệu' }).click();
  await expect(user.getByText(/Đã nhập xong: thêm mới 3/)).toBeVisible();

  // Bản ghi hiện trên tab và lọc tìm thấy.
  await user.goto(`/employees/${mainEmployeeId}`);
  await user.getByRole('tab', { name: FUNCTION_NAME }).click();
  await expect(user.getByRole('cell', { name: 'IMP-0001' })).toBeVisible();
  await user.goto('/employees');
  await user.getByRole('button', { name: 'Lọc theo chức năng' }).click();
  await pickOption(user, 'Chức năng', FUNCTION_NAME);
  await pickOption(user, 'Trường', 'Loại chứng chỉ');
  await pickOption(user, 'Giá trị', 'dược');
  await user.getByRole('button', { name: 'Thêm điều kiện' }).click();
  await expect(user.getByRole('link', { name: MAIN_EMPLOYEE.staffCode })).toBeVisible();

  // ADMIN thấy bản sao lưu "Trước khi nhập" (liên kết từ trang nhập mang tham số kind).
  await admin.goto('/admin/system?kind=PRE_IMPORT');
  await expect(admin.getByLabel('Loại')).toHaveValue('PRE_IMPORT');
  await expect(admin.getByRole('table', { name: 'Bản sao lưu' }).getByRole('cell', { name: 'Trước khi nhập' }).first()).toBeVisible();
});

test('ADMIN nhập hồ sơ chế độ "Chỉ cập nhật": giá trị đổi, ô trống giữ nguyên', async () => {
  const templatePath = await downloadTemplate(admin, /Hồ sơ nhân sự/);
  await admin.getByRole('radio', { name: /Chỉ cập nhật/ }).check();
  const file = xlsxFile(
    'cap-nhat.xlsx',
    await fillTemplate(templatePath, [
      { staffCode: MAIN_EMPLOYEE.staffCode, phone: '0912345678' },
      { staffCode: 'NV002', fullName: 'Trần Thị Bình Đã Đổi' },
    ]),
  );
  await chooseFile(admin, file);
  await admin.getByRole('button', { name: 'Kiểm tra tệp' }).click();
  await expect(admin.getByRole('heading', { name: /Kết quả kiểm tra/ })).toBeVisible();
  await admin.getByRole('button', { name: 'Xác nhận nhập 2 dòng' }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Nhập dữ liệu' }).click();
  await expect(admin.getByText(/Đã nhập xong: thêm mới 0, cập nhật 2/)).toBeVisible();

  await admin.goto(`/employees/${mainEmployeeId}`);
  await expect(admin.getByRole('heading', { name: `${MAIN_EMPLOYEE.staffCode} — ${MAIN_EMPLOYEE.fullName}` })).toBeVisible();
  await expect(admin.getByText('0912345678')).toBeVisible();
  await admin.goto('/employees');
  await admin.getByRole('searchbox', { name: 'Tìm kiếm' }).fill('NV002');
  await expect(admin.getByRole('link', { name: 'NV002' })).toBeVisible();
  await expect(admin.getByText('Trần Thị Bình Đã Đổi').first()).toBeVisible();
});

test('USER không thấy menu quản trị, nút xóa, nút đổi mã, chế độ cập nhật', async () => {
  await user.goto('/employees');
  const menu = user.getByRole('navigation', { name: 'Menu chính' });
  await expect(menu.getByRole('link', { name: 'Danh sách nhân sự' })).toBeVisible();
  await expect(menu.getByText('QUẢN TRỊ PHẦN MỀM')).toHaveCount(0);
  await expect(menu.getByRole('link', { name: 'Tài khoản' })).toHaveCount(0);

  await user.goto(`/employees/${mainEmployeeId}`);
  await expect(user.getByRole('heading', { name: new RegExp(`^${MAIN_EMPLOYEE.staffCode} — `) })).toBeVisible();
  await expect(user.getByRole('button', { name: 'Thêm' })).toHaveCount(0);
  await user.getByRole('tab', { name: FUNCTION_NAME }).click();
  await expect(user.getByRole('button', { name: /^Xóa bản ghi/ })).toHaveCount(0);

  await user.goto(`/employees/${mainEmployeeId}/edit`);
  await expect(user.getByRole('heading', { name: new RegExp(`^${MAIN_EMPLOYEE.staffCode} — `) })).toBeVisible();
  await expect(user.getByRole('button', { name: 'Đổi mã' })).toHaveCount(0);

  await user.goto('/import');
  await user.getByRole('radio', { name: /Hồ sơ nhân sự/ }).check();
  await expect(user.getByRole('radio', { name: /Chỉ thêm mới/ })).toBeVisible();
  await expect(user.getByRole('radio', { name: /Chỉ cập nhật/ })).toHaveCount(0);

  await user.goto('/admin/users');
  await expect(user).toHaveURL(/\/403$/);
});

test('ADMIN xóa trường (2 bước) rồi khôi phục từ thùng rác', async () => {
  await admin.goto('/admin/functions');
  await admin.getByRole('button', { name: `Mở ${FUNCTION_NAME}` }).click();
  await admin.getByRole('button', { name: 'Xóa trường Số chứng chỉ' }).click();
  await confirmTwoStepDelete(admin);
  await expect(admin.getByRole('tab', { name: 'Trường (2)' })).toBeVisible();

  await admin.goto('/admin/trash');
  await admin.getByRole('button', { name: /^Khôi phục .*Số chứng chỉ/ }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Khôi phục' }).click();
  await admin.goto('/admin/functions');
  await admin.getByRole('button', { name: `Mở ${FUNCTION_NAME}` }).click();
  await expect(admin.getByRole('tab', { name: 'Trường (3)' })).toBeVisible();
});
