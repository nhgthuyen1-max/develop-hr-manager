import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ADMIN, DEPARTMENT, USER } from './support/accounts';
import { createEmployee, expectSavedEmployee, pickOption } from './support/employees';
import { login } from './support/session';
import { confirmTwoStepDelete } from './support/ui';

// Đào tạo, bồi dưỡng (DT-F08): USER thêm lớp "Đào tạo chuyên môn — Thạc sĩ" → tab Trình độ chuyên môn có bản ghi chỉ đọc →
// Rà soát tiêu chuẩn đổi kết quả → Rà soát thông tin thiếu liệt kê người chưa có Lý luận chính trị → ADMIN xóa lớp (2 bước)
// → bản ghi biến mất → khôi phục từ Thùng rác. Dùng dữ liệu mặc định của seed (Phó trưởng khoa = cấp 2).
const PERSON = { staffCode: 'DT001', fullName: 'Vũ Thị Thạc' };
const COURSE = 'Cao học Quản lý bệnh viện E2E';
const POSITION = 'Phó trưởng khoa';
const THIS_YEAR = new Date().getFullYear();
const VIEW_ONLY_NOTICE = 'Mục này chỉ để xem. Muốn thêm hoặc sửa, vào Đào tạo, bồi dưỡng.';

let adminContext: BrowserContext;
let userContext: BrowserContext;
let admin: Page;
let user: Page;
let personUrl = '';

async function pickOptionIn(scope: Locator, label: string, optionName: string): Promise<void> {
  await scope.getByRole('combobox', { name: label }).first().click();
  await scope.page().getByRole('listbox', { name: label }).getByRole('option', { name: optionName }).first().click();
}

async function addPlanningEntry(page: Page): Promise<void> {
  await page.getByRole('tab', { name: /^Quy hoạch/ }).click();
  await page.getByRole('button', { name: 'Thêm quy hoạch' }).first().click();
  const dialog = page.getByRole('dialog', { name: /Thêm quy hoạch/ });
  await page.getByRole('combobox', { name: 'Chức vụ quy hoạch' }).click();
  await page.getByRole('option', { name: new RegExp(POSITION) }).first().click();
  await pickOption(page, 'Khoa/phòng quy hoạch', DEPARTMENT.name);
  await dialog.getByRole('textbox', { name: /^Từ năm/ }).fill(String(THIS_YEAR));
  await dialog.getByRole('textbox', { name: /^Đến năm/ }).fill(String(THIS_YEAR + 4));
  await dialog.getByRole('textbox', { name: 'Số quyết định' }).fill('02/QĐ-E2E');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
}

async function reviewPosition(page: Page): Promise<void> {
  await page.goto('/appointment/review');
  await page.getByRole('combobox', { name: 'Chức vụ' }).click();
  await page.getByRole('option', { name: new RegExp(`^PHOTRUONGKHOA${POSITION}`) }).click();
  await pickOption(page, 'Khoa/phòng', DEPARTMENT.name);
  await page.getByRole('button', { name: 'Rà soát' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`Kết quả cho: ${POSITION}`) })).toBeVisible();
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

test('ADMIN đặt tiêu chuẩn Phó trưởng khoa: trình độ tối thiểu Thạc sĩ, bỏ chứng chỉ', async () => {
  await admin.goto('/admin/position-standards');
  await admin.getByRole('option', { name: new RegExp(POSITION) }).first().click();
  const form = admin.getByRole('form', { name: `Tiêu chuẩn ${POSITION}` });
  await pickOptionIn(form, 'Trình độ chuyên môn tối thiểu', 'Thạc sĩ');
  for (const name of ['Có 1 trong các chứng chỉ sau', 'Phải có đủ các chứng chỉ sau']) {
    const box = form.getByRole('checkbox', { name });
    if (await box.isChecked()) await box.uncheck();
  }
  await form.getByRole('button', { name: 'Lưu tiêu chuẩn' }).click();
  await expect(admin.getByText(new RegExp(`Đã lưu tiêu chuẩn nhóm .* của ${POSITION}`))).toBeVisible();
});

test('USER tạo nhân sự có quy hoạch Phó trưởng khoa; chưa có bằng nên Rà soát xếp vào "Chưa đạt tiêu chuẩn"', async () => {
  await createEmployee(user, PERSON);
  await expectSavedEmployee(user, PERSON);
  personUrl = user.url().replace(/\/edit$/, '');
  await addPlanningEntry(user);

  await reviewPosition(user);
  await user.getByRole('tab', { name: /^Chưa đạt tiêu chuẩn/ }).click();
  await expect(user.getByRole('table', { name: 'Chưa đạt tiêu chuẩn' }).getByText(PERSON.staffCode)).toBeVisible();
});

test('USER thêm lớp "Đào tạo chuyên môn — Thạc sĩ" ở trang Đào tạo, bồi dưỡng', async () => {
  await user.goto('/training');
  await user.getByRole('button', { name: 'Thêm lớp' }).first().click();
  const drawer = user.getByRole('dialog', { name: /Thêm lớp đào tạo, bồi dưỡng/ });
  await drawer.getByRole('combobox', { name: 'Nhân sự' }).fill(PERSON.staffCode);
  await user.getByRole('option', { name: new RegExp(PERSON.staffCode) }).click();
  await pickOptionIn(drawer, 'Loại hình', 'Đào tạo chuyên môn');
  await drawer.getByRole('textbox', { name: /^Tên lớp/ }).fill(COURSE);
  await pickOptionIn(drawer, 'Loại bằng', 'Thạc sĩ');
  await drawer.getByRole('textbox', { name: /^Chuyên ngành/ }).fill('Quản lý bệnh viện');
  await drawer.getByRole('button', { name: 'Lưu' }).click();
  await expect(drawer).toBeHidden();

  const row = user.getByRole('table', { name: /đào tạo/i }).getByRole('row', { name: new RegExp(COURSE) });
  // Trạng thái liên kết có 2 bản (cột riêng ≥ 1280, bản xếp dưới "Hoàn thành" ở 1024–1279); chỉ một bản hiện.
  await expect(row.getByText('Đã liên kết').locator('visible=true')).toBeVisible();
});

test('tab Trình độ chuyên môn của hồ sơ có bản ghi Thạc sĩ chỉ đọc; tab Đào tạo, bồi dưỡng đếm 1 lớp', async () => {
  await user.goto(personUrl);
  await user.getByRole('tab', { name: 'Đào tạo, bồi dưỡng (1)' }).click();
  await expect(user.getByRole('table', { name: /^Lớp đào tạo, bồi dưỡng của/ }).getByText(COURSE)).toBeVisible();

  await user.getByRole('tab', { name: /^Trình độ chuyên môn/ }).click();
  await expect(user.getByText(VIEW_ONLY_NOTICE)).toBeVisible();
  const table = user.getByRole('table', { name: /^Bản ghi Trình độ chuyên môn/ });
  await expect(table.getByText('Thạc sĩ')).toBeVisible();
  await expect(table.getByText('Từ lớp đào tạo')).toBeVisible();
  await expect(user.getByRole('button', { name: 'Thêm bản ghi' })).toHaveCount(0);
  await expect(user.getByRole('button', { name: /^Sửa bản ghi/ })).toHaveCount(0);
  await expect(user.getByRole('button', { name: /^Xóa bản ghi/ })).toHaveCount(0);
});

test('Rà soát tiêu chuẩn: sau khi có bằng Thạc sĩ người này nằm ở "Quy hoạch tại chính khoa/phòng"', async () => {
  await reviewPosition(user);
  await expect(user.getByRole('table', { name: 'Quy hoạch tại chính khoa/phòng' }).getByText(PERSON.staffCode)).toBeVisible();
});

test('Rà soát thông tin còn thiếu liệt kê người chưa có lớp Lý luận chính trị', async () => {
  await user.goto('/employees/missing-info');
  await user.getByRole('combobox', { name: /^Trường cần rà soát/ }).fill('Lý luận chính trị');
  await user.getByRole('option', { name: /Lý luận chính trị/ }).first().click();
  await user.keyboard.press('Escape');
  await user.getByRole('button', { name: 'Rà soát' }).click();
  const table = user.getByRole('table', { name: 'Danh sách nhân sự còn thiếu thông tin' });
  const row = table.getByRole('row', { name: new RegExp(PERSON.staffCode) });
  await expect(row).toBeVisible();
  await expect(row.getByText('Lý luận chính trị')).toBeVisible();
});

test('ADMIN xóa lớp (2 bước): bản ghi bằng cấp biến mất; khôi phục từ Thùng rác thì hiện lại', async () => {
  await admin.goto('/training');
  await admin.getByRole('button', { name: `Xóa lớp ${COURSE}` }).click();
  await expect(admin.getByText(/của người này \(lấy từ lớp\) cũng bị xóa/)).toBeVisible();
  await confirmTwoStepDelete(admin);
  await expect(admin.getByRole('button', { name: `Xóa lớp ${COURSE}` })).toHaveCount(0);

  await admin.goto(personUrl);
  await admin.getByRole('tab', { name: /^Trình độ chuyên môn/ }).click();
  await expect(admin.getByText('Chưa có bản ghi nào trong mục này.')).toBeVisible();

  await admin.goto('/admin/trash');
  const label = `Đào tạo: ${PERSON.staffCode} — ${COURSE}`;
  await admin.getByRole('button', { name: `Khôi phục ${label}` }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Khôi phục' }).click();
  await expect(admin.getByText(`Đã khôi phục ${label}.`)).toBeVisible();

  await admin.goto(personUrl);
  await admin.getByRole('tab', { name: /^Trình độ chuyên môn/ }).click();
  await expect(admin.getByRole('table', { name: /^Bản ghi Trình độ chuyên môn/ }).getByText('Thạc sĩ')).toBeVisible();
});
