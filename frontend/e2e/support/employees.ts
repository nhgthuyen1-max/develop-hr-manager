import { expect, type Page } from '@playwright/test';
import { DEPARTMENT, UNIT } from './accounts';

export interface NewEmployee {
  staffCode: string;
  fullName: string;
}

/** Mở ô chọn (Combobox) theo nhãn rồi chọn mục có tên chứa `optionName`. */
export async function pickOption(page: Page, label: string, optionName: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('listbox', { name: label }).getByRole('option', { name: optionName }).first().click();
}

/** Tạo hồ sơ qua form `/employees/new`; trả về id lấy từ URL sau khi lưu. */
export async function createEmployee(page: Page, employee: NewEmployee): Promise<void> {
  await page.goto('/employees/new');
  await page.getByRole('textbox', { name: /^Mã CBVC/ }).fill(employee.staffCode);
  await page.getByLabel('Họ tên').fill(employee.fullName);
  await page.getByRole('radio', { name: 'Nam' }).check();
  await page.getByLabel('Ngày sinh').fill('15/05/1990');
  await pickOption(page, 'Đơn vị', UNIT.name);
  await pickOption(page, 'Khoa/phòng', DEPARTMENT.name);
  await pickOption(page, 'Loại nhân viên', 'Viên chức');
  await page.getByRole('button', { name: 'Lưu' }).click();
}

export async function expectSavedEmployee(page: Page, employee: NewEmployee): Promise<void> {
  await expect(page).toHaveURL(/\/employees\/\d+(\/edit)?$/);
  await expect(page.getByRole('heading', { name: new RegExp(`${employee.staffCode} — ${employee.fullName}`) })).toBeVisible();
}
