import { expect, type Page } from '@playwright/test';

/** Tạo danh mục tùy biến ở `/admin/catalogs` rồi thêm các biểu ghi `[mã, tên]` bằng giao diện. Trả về mã danh mục (từ `?c=`). */
export async function createCatalog(page: Page, name: string, items: Array<[string, string]> = []): Promise<string> {
  await page.goto('/admin/catalogs');
  await page.getByRole('button', { name: 'Tạo danh mục' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo danh mục' });
  await dialog.getByLabel('Tên danh mục').fill(name);
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  const code = new URL(page.url()).searchParams.get('c') ?? '';
  expect(code).not.toBe('');
  if (items.length > 0) await page.getByRole('tab', { name: /^Biểu ghi/ }).click();
  for (const [itemCode, itemName] of items) await addItem(page, itemCode, itemName);
  return code;
}

/** Thêm một biểu ghi ở tab "Biểu ghi" của danh mục đang mở. */
export async function addItem(page: Page, code: string, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Thêm biểu ghi' }).first().click();
  const drawer = page.getByRole('dialog', { name: /^Thêm biểu ghi/ });
  await drawer.getByRole('textbox', { name: /^Mã/ }).fill(code);
  await drawer.getByRole('textbox', { name: /^Tên/ }).fill(name);
  await drawer.getByRole('button', { name: 'Lưu' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();
}
