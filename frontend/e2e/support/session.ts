import { expect, type Page } from '@playwright/test';

export async function login(page: Page, account: { username: string; password: string }): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(account.username);
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(account.password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: 'Danh sách nhân sự' })).toBeVisible();
}
