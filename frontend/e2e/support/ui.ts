import { expect, type Page } from '@playwright/test';

/** Hộp xóa 2 bước (ConfirmDeleteDialog): xem tác động → gõ lại chuỗi xác nhận → xóa. */
export async function confirmTwoStepDelete(page: Page): Promise<void> {
  const step1 = page.getByRole('alertdialog');
  await expect(step1.getByText('Tác động:')).toBeVisible();
  await step1.getByRole('button', { name: 'Tiếp tục' }).click();
  const step2 = page.getByRole('alertdialog');
  const confirmText = (await step2.locator('code').first().innerText()).trim();
  await step2.getByLabel('Nhập lại để xác nhận').fill(confirmText);
  await step2.getByRole('button', { name: 'Xóa khỏi danh sách' }).click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
}

export async function expectToast(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.getByText(text).first()).toBeVisible();
}
