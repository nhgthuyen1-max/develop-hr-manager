import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { USER } from './support/accounts';
import { createEmployee, expectSavedEmployee } from './support/employees';
import { login } from './support/session';

// Rà soát thông tin còn thiếu (DT-F01): chọn trường → liệt kê người thiếu → mở đúng tab hồ sơ → bổ sung → người đó biến mất;
// xuất Excel đúng điều kiện đã rà soát.
const PERSON = { staffCode: 'MI001', fullName: 'Đỗ Thị Thiếu' };
const EMAIL = 'thieu.do@example.com';

let userContext: BrowserContext;
let user: Page;

async function checkMissingEmail(page: Page): Promise<void> {
  await page.goto('/employees/missing-info');
  await page.getByRole('combobox', { name: /^Trường cần rà soát/ }).fill('Email');
  await page.getByRole('option', { name: /Email/ }).first().click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rà soát' }).click();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  userContext = await browser.newContext({ acceptDownloads: true });
  user = await userContext.newPage();
  await login(user, USER);
});

test.afterAll(async () => {
  await userContext.close();
});

test('nhân sự chưa có Email được liệt kê; bấm Mã CBVC mở hồ sơ; bổ sung Email thì biến khỏi danh sách', async () => {
  await createEmployee(user, PERSON);
  await expectSavedEmployee(user, PERSON);

  await checkMissingEmail(user);
  const table = user.getByRole('table', { name: 'Danh sách nhân sự còn thiếu thông tin' });
  const row = table.getByRole('row', { name: new RegExp(PERSON.staffCode) });
  await expect(row).toBeVisible();
  await expect(row.getByText('Email')).toBeVisible();
  await expect(user).toHaveURL(/fields=emp\.email/);

  await row.getByRole('link', { name: `Bổ sung hồ sơ ${PERSON.staffCode}` }).click();
  await expect(user).toHaveURL(/\/employees\/\d+\/edit\?tab=info\d/);
  await user.getByLabel('Email').fill(EMAIL);
  await user.getByRole('button', { name: 'Lưu' }).click();
  await expect(user.getByText(/Đã lưu/).first()).toBeVisible();

  await user.goBack();
  await expect(user.getByRole('table', { name: 'Danh sách nhân sự còn thiếu thông tin' }).getByText(PERSON.staffCode)).toHaveCount(0);
});

test('xuất Excel đúng điều kiện đã rà soát', async () => {
  // Người đầu đã có Email: tạo thêm một người chưa có để có dữ liệu xuất.
  await createEmployee(user, { staffCode: 'MI002', fullName: 'Bùi Văn Chưa Email' });
  await expectSavedEmployee(user, { staffCode: 'MI002', fullName: 'Bùi Văn Chưa Email' });
  await checkMissingEmail(user);
  await expect(user.getByRole('table', { name: 'Danh sách nhân sự còn thiếu thông tin' }).getByText('MI002')).toBeVisible();
  const download = user.waitForEvent('download');
  await user.getByRole('button', { name: 'Xuất Excel' }).click();
  expect((await download).suggestedFilename()).toMatch(/^ra-soat-thong-tin-thieu-.*\.xlsx$/);
});
