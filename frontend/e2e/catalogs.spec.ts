import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ADMIN, USER } from './support/accounts';
import { createCatalog } from './support/catalogs';
import { createEmployee, expectSavedEmployee, pickOption } from './support/employees';
import { login } from './support/session';
import { fillTemplate, xlsxFile } from './support/xlsx';

// Danh mục tùy biến (DM-F08): ADMIN dựng Xếp loại lương (nhập Excel) → Bậc lương (3 trường, có Xếp loại + Hệ số) → chức năng
// "Diễn biến lương" (CDNN, Xếp loại, Bậc lọc theo Xếp loại, Hệ số chỉ đọc) → USER nhập bản ghi → ADMIN xóa danh mục bị chặn.
const XEP_LOAI = { name: 'Xếp loại lương', code: 'XEP_LOAI_LUONG' };
const BAC = { name: 'Bậc lương', code: 'BAC_LUONG' };
const FUNCTION_NAME = 'Diễn biến lương';
const EMPLOYEE = { staffCode: 'DM001', fullName: 'Hoàng Thị Lương' };

let adminContext: BrowserContext;
let userContext: BrowserContext;
let admin: Page;
let user: Page;

async function addCatalogField(page: Page, label: string, kind: string, fill?: (dialog: Locator) => Promise<void>): Promise<void> {
  await page.getByRole('button', { name: 'Thêm trường' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Thêm trường' });
  await dialog.getByLabel(/^Nhãn/).fill(label);
  await dialog.getByLabel(/^Kiểu/).selectOption({ label: kind });
  await fill?.(dialog);
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('table', { name: 'Trường thông tin của danh mục' }).getByRole('cell', { name: label, exact: true })).toBeVisible();
}

async function addBacItem(page: Page, code: string, name: string, xepLoai: string, heSo: string): Promise<void> {
  await page.getByRole('button', { name: 'Thêm biểu ghi' }).first().click();
  const drawer = page.getByRole('dialog', { name: /^Thêm biểu ghi/ });
  await drawer.getByRole('textbox', { name: /^Mã/ }).fill(code);
  await drawer.getByRole('textbox', { name: /^Tên/ }).fill(name);
  await pickOption(page, 'Xếp loại', xepLoai);
  await drawer.getByRole('textbox', { name: /^Hệ số/ }).fill(heSo);
  await drawer.getByRole('button', { name: 'Lưu' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();
}

async function addFunctionField(page: Page, label: string, kind: string, fill: (dialog: Locator) => Promise<void>): Promise<void> {
  await page.getByRole('button', { name: 'Thêm trường' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Thêm trường' });
  await dialog.getByLabel(/^Nhãn/).fill(label);
  await dialog.getByLabel(/^Kiểu/).selectOption({ label: kind });
  await fill(dialog);
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('table', { name: 'Trường của chức năng' }).getByRole('cell', { name: label, exact: true })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  adminContext = await browser.newContext();
  userContext = await browser.newContext({ acceptDownloads: true });
  admin = await adminContext.newPage();
  user = await userContext.newPage();
  await login(admin, ADMIN);
  await login(user, USER);
});

test.afterAll(async () => {
  await adminContext.close();
  await userContext.close();
});

test('ADMIN tạo Xếp loại lương, nhập Excel 2 dòng (1 dòng trùng bị bỏ qua)', async () => {
  expect(await createCatalog(admin, XEP_LOAI.name, [['A', 'Loại A']])).toBe(XEP_LOAI.code);

  await admin.getByRole('tab', { name: 'Nhập Excel' }).click();
  const [template] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Tải biểu mẫu' }).click()]);
  expect(template.suggestedFilename()).toMatch(/^mau-nhap-danh-muc-xep_loai_luong-\d{8}\.xlsx$/);
  const file = await fillTemplate(await template.path(), [{ code: 'A', name: 'Loại A (trùng)' }, { code: 'B', name: 'Loại B' }]);
  await admin.getByTestId('import-file-input').setInputFiles(xlsxFile('xep-loai.xlsx', file));
  await admin.getByRole('button', { name: 'Kiểm tra tệp' }).click();

  const stats = admin.getByRole('list', { name: 'Số liệu kiểm tra' });
  await expect(stats.getByRole('listitem').filter({ hasText: 'Dòng sẽ thêm' })).toContainText('1');
  await expect(stats.getByRole('listitem').filter({ hasText: 'Bỏ qua do trùng' })).toContainText('1');
  await expect(admin.getByRole('table', { name: 'Xem trước nhập danh mục' }).getByText('Mã đã có trong danh mục')).toBeVisible();
  await admin.getByRole('button', { name: 'Xác nhận nhập 1 dòng' }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Nhập dữ liệu' }).click();
  await expect(admin.getByText('Đã nhập xong: thêm mới 1 biểu ghi, bỏ qua 1 dòng trùng.')).toBeVisible();

  await admin.getByRole('link', { name: 'Xem biểu ghi' }).click();
  await expect(admin.getByRole('cell', { name: 'Loại A', exact: true })).toBeVisible();
  await expect(admin.getByRole('cell', { name: 'Loại B', exact: true })).toBeVisible();
  await expect(admin.getByRole('tab', { name: 'Biểu ghi (2)' })).toBeVisible();
});

test('ADMIN tạo Bậc lương có 3 trường (Xếp loại, Hệ số, Ghi chú) và 2 biểu ghi', async () => {
  expect(await createCatalog(admin, BAC.name)).toBe(BAC.code);
  // Sau khi tạo danh mục, trang mở sẵn tab "Trường thông tin".
  await admin.getByRole('tab', { name: /^Trường thông tin/ }).click();
  await addCatalogField(admin, 'Xếp loại', 'Danh mục', async (dialog) => {
    await pickOption(admin, 'Danh mục nguồn', XEP_LOAI.name);
    await expect(dialog.getByRole('heading', { name: 'Xem trước ô nhập' })).toBeVisible();
  });
  await addCatalogField(admin, 'Hệ số', 'Số');
  await addCatalogField(admin, 'Ghi chú', 'Văn bản');
  await expect(admin.getByRole('tab', { name: 'Trường thông tin (3)' })).toBeVisible();

  await admin.getByRole('tab', { name: /^Biểu ghi/ }).click();
  await addBacItem(admin, 'A1', 'Bậc A1', 'Loại A', '2,5');
  await addBacItem(admin, 'B1', 'Bậc B1', 'Loại B', '1,5');
});

test('ADMIN tạo chức năng Diễn biến lương: CDNN, Xếp loại, Bậc lọc theo Xếp loại, Hệ số chỉ đọc', async () => {
  await admin.goto('/admin/functions');
  await admin.getByRole('button', { name: 'Thêm chức năng' }).first().click();
  await admin.getByLabel('Tên chức năng').fill(FUNCTION_NAME);
  await admin.getByRole('button', { name: 'Lưu' }).click();
  await expect(admin.getByRole('heading', { name: FUNCTION_NAME })).toBeVisible();
  await expect(admin.getByRole('tab', { name: /^Danh mục/ })).toHaveCount(0);

  await addFunctionField(admin, 'CDNN', 'Danh mục', async () => {
    await pickOption(admin, 'Danh mục nguồn', 'Chức danh nghề nghiệp');
  });
  await addFunctionField(admin, 'Xếp loại', 'Danh mục', async () => {
    await pickOption(admin, 'Danh mục nguồn', XEP_LOAI.name);
  });
  await addFunctionField(admin, 'Bậc', 'Danh mục', async (dialog) => {
    await pickOption(admin, 'Danh mục nguồn', BAC.name);
    await dialog.getByRole('switch', { name: /Chỉ hiện lựa chọn thuộc giá trị của trường khác/ }).click();
    await dialog.getByLabel(/^Trường nguồn/).selectOption({ label: 'Xếp loại' });
    await expect(dialog.getByLabel(/^Trường đối chiếu/)).toBeEnabled();
    await dialog.getByLabel(/^Trường đối chiếu/).selectOption({ label: 'Xếp loại' });
    await expect(dialog.getByText(/Ô này chỉ hiện biểu ghi Bậc lương có Xếp loại trùng/)).toBeVisible();
    await dialog.getByLabel('Bắt buộc').check();
  });
  await addFunctionField(admin, 'Hệ số', 'Thông tin theo liên kết', async (dialog) => {
    await dialog.getByLabel(/^Lấy từ trường/).selectOption({ label: 'Bậc' });
    await expect(dialog.getByLabel(/^Thông tin cần hiện/)).toBeEnabled();
    await dialog.getByLabel(/^Thông tin cần hiện/).selectOption({ label: 'Hệ số' });
    await expect(dialog.getByText(/mọi bản ghi cũ hiện hệ số mới/)).toBeVisible();
  });
  await expect(admin.getByRole('tab', { name: 'Trường (4)' })).toBeVisible();
});

test('USER thêm bản ghi Diễn biến lương: Bậc lọc đúng theo Xếp loại, Hệ số hiện theo Bậc', async () => {
  await createEmployee(user, EMPLOYEE);
  await expectSavedEmployee(user, EMPLOYEE);
  await user.getByRole('tab', { name: FUNCTION_NAME }).click();
  await user.getByRole('button', { name: 'Thêm bản ghi' }).first().click();
  const dialog = user.getByRole('dialog');

  // Chưa chọn Xếp loại: ô Bậc bị khóa, Hệ số chỉ đọc và trống.
  await expect(dialog.getByRole('combobox', { name: /^Bậc/ })).toBeDisabled();
  const heSo = dialog.getByLabel(/^Hệ số/);
  await expect(heSo).toHaveAttribute('readonly', '');
  await expect(heSo).toHaveValue('—');

  await pickOption(user, 'Xếp loại', 'Loại A');
  await expect(dialog.getByRole('combobox', { name: /^Bậc/ })).toBeEnabled();
  await dialog.getByRole('combobox', { name: /^Bậc/ }).click();
  const options = user.getByRole('listbox', { name: /^Bậc/ }).getByRole('option');
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText('Bậc A1');
  await options.first().click();
  await expect(heSo).toHaveValue('2,5');

  // Đổi Xếp loại → Bậc bị bỏ chọn kèm chú thích, Hệ số về trống.
  await pickOption(user, 'Xếp loại', 'Loại B');
  await expect(dialog.getByText('Đã bỏ chọn Bậc vì không thuộc Xếp loại mới.')).toBeVisible();
  await expect(heSo).toHaveValue('—');
  await dialog.getByRole('combobox', { name: /^Bậc/ }).click();
  await expect(user.getByRole('listbox', { name: /^Bậc/ }).getByRole('option')).toHaveCount(1);
  await user.getByRole('option', { name: /Bậc B1/ }).click();
  await expect(heSo).toHaveValue('1,5');

  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
  const table = user.getByRole('table', { name: /Diễn biến lương/i });
  await expect(table.getByRole('cell', { name: 'Bậc B1', exact: true })).toBeVisible();
  await expect(table.getByRole('cell', { name: '1,5', exact: true })).toBeVisible();
});

test('ADMIN xóa Xếp loại lương bị chặn: hộp "Nơi đang dùng" nêu chức năng, danh mục vẫn còn', async () => {
  await admin.goto(`/admin/catalogs?c=${XEP_LOAI.code}`);
  await admin.getByRole('button', { name: 'Thao tác khác' }).click();
  await admin.getByRole('menuitem', { name: 'Xóa danh mục' }).click();
  const usage = admin.getByRole('alertdialog', { name: `Không thể xóa danh mục "${XEP_LOAI.name}"` });
  await expect(usage).toBeVisible();
  const places = usage.getByRole('list', { name: 'Nơi đang dùng' });
  await expect(places).toContainText(BAC.name);
  await expect(places).toContainText(FUNCTION_NAME);
  await usage.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(admin.getByRole('heading', { level: 2, name: XEP_LOAI.name })).toBeVisible();
});

test('USER không thấy trang Danh mục (403)', async () => {
  await user.goto('/admin/catalogs');
  await expect(user.getByRole('heading', { name: 'Không có quyền truy cập' })).toBeVisible();
});

