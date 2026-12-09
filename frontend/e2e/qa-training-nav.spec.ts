import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ADMIN, USER } from './support/accounts';
import { createEmployee, expectSavedEmployee } from './support/employees';
import { login } from './support/session';

// QA (DT-T01): sidebar thu/bung trên trình duyệt thật, quyền ADMIN/USER ở phân hệ Đào tạo, CSRF, XSS, chức năng đích đang tắt.
const HEADERS = { 'X-Requested-With': 'hr-manager' };
const PLANNING_GROUP = 'QUY HOẠCH – TIÊU CHUẨN CHỨC VỤ';
const PERSONNEL_GROUP = 'QUẢN LÝ THÔNG TIN NHÂN SỰ';
const XSS_NAME = '<img src=x onerror="window.__xss=1"> Lớp XSS';
const PERSON = { staffCode: 'QA001', fullName: 'Nguyễn Kiểm Thử' };

let adminContext: BrowserContext;
let userContext: BrowserContext;
let admin: Page;
let user: Page;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  adminContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  userContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  admin = await adminContext.newPage();
  user = await userContext.newPage();
  await login(admin, ADMIN);
  await login(user, USER);
});

test.afterAll(async () => {
  await adminContext.close();
  await userContext.close();
});

const groupButton = (page: Page, title: string) => page.getByRole('heading', { name: title }).getByRole('button');

test('sidebar: mặc định bung hết; thu nhóm Quy hoạch ẩn mục, nhớ sau khi tải lại; vào trang của nhóm thì tự bung', async () => {
  await admin.goto('/employees');
  for (const title of [PERSONNEL_GROUP, 'ĐÀO TẠO, BỒI DƯỠNG', PLANNING_GROUP, 'QUẢN TRỊ PHẦN MỀM']) {
    await expect(groupButton(admin, title)).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(admin.getByRole('link', { name: 'Thông tin đào tạo, bồi dưỡng' })).toBeVisible();

  await groupButton(admin, PLANNING_GROUP).click();
  await expect(groupButton(admin, PLANNING_GROUP)).toHaveAttribute('aria-expanded', 'false');
  await expect(admin.getByRole('link', { name: 'Rà soát tiêu chuẩn' })).toBeHidden();

  await admin.reload();
  await expect(groupButton(admin, PLANNING_GROUP)).toHaveAttribute('aria-expanded', 'false');
  expect(await admin.evaluate(() => window.localStorage.getItem('hr.nav.collapsed'))).toBe('["planning"]');

  await admin.goto('/appointment/review');
  await expect(groupButton(admin, PLANNING_GROUP)).toHaveAttribute('aria-expanded', 'true');
  await expect(admin.getByRole('link', { name: 'Rà soát tiêu chuẩn' })).toHaveAttribute('aria-current', 'page');
});

test('sidebar: thu nhóm đang chứa trang chỉ còn dòng sáng; Enter/Space bật tắt; thu/bung tất cả', async () => {
  await admin.goto('/training');
  const training = groupButton(admin, 'ĐÀO TẠO, BỒI DƯỠNG');
  await training.focus();
  await admin.keyboard.press('Enter');
  await expect(training).toHaveAttribute('aria-expanded', 'false');
  await expect(admin.getByRole('link', { name: 'Thông tin đào tạo, bồi dưỡng' })).toHaveAttribute('aria-current', 'page');
  await expect(admin.getByRole('link', { name: 'Danh sách nhân sự' })).toBeVisible();
  await admin.keyboard.press('Space');
  await expect(training).toHaveAttribute('aria-expanded', 'true');

  await admin.getByRole('button', { name: 'Thu gọn tất cả phân hệ' }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'Đã thu gọn tất cả phân hệ' })).toBeAttached();
  await expect(admin.getByRole('link', { name: 'Danh sách nhân sự' })).toBeHidden();
  await expect(admin.getByRole('link', { name: 'Thông tin đào tạo, bồi dưỡng' })).toBeVisible();
  await admin.getByRole('button', { name: 'Bung tất cả phân hệ' }).click();
  await expect(admin.getByRole('link', { name: 'Danh sách nhân sự' })).toBeVisible();

  // Rail 72px: tiêu đề phân hệ vẫn là nút có tên truy cập.
  await admin.getByRole('button', { name: 'Thu gọn thanh bên' }).click();
  await expect(groupButton(admin, PLANNING_GROUP)).toBeVisible();
  await expect(admin.getByRole('button', { name: PLANNING_GROUP })).toHaveAttribute('aria-expanded', 'true');
  await admin.getByRole('button', { name: 'Mở rộng thanh bên' }).click();
});

test('USER: không có nút xóa lớp, không vào được Liên kết đào tạo, ghi thiếu CSRF/không phải ADMIN bị từ chối', async () => {
  await createEmployee(user, PERSON);
  await expectSavedEmployee(user, PERSON);

  const types = (await (await user.request.get('/api/lookups/LOAI_HINH_DAO_TAO')).json()) as { data: { id: number; code: string }[] };
  const other = types.data.find((item) => item.code === 'CHUNG_CHI_KHAC');
  const people = (await (await user.request.get(`/api/employees?q=${PERSON.staffCode}`)).json()) as { data: { id: number }[] };
  expect(other && people.data[0]).toBeTruthy();
  const body = { employeeId: people.data[0].id, typeItemId: other?.id, className: XSS_NAME, schoolName: '<script>window.__xss=2</script>', completed: true, linkData: {} };

  expect((await user.request.post('/api/training-courses', { data: body })).status()).toBe(403); // thiếu CSRF
  const created = await user.request.post('/api/training-courses', { data: body, headers: HEADERS });
  expect(created.status()).toBe(201);
  const courseId = ((await created.json()) as { id: number }).id;

  expect((await user.request.put('/api/training/link-config/CHUYEN_MON', { data: { fieldMap: {} }, headers: HEADERS })).status()).toBe(403);
  expect((await user.request.delete(`/api/training-courses/${courseId}`, { headers: HEADERS })).status()).toBe(403);
  expect((await admin.request.put('/api/training/link-config/CHUYEN_MON', { data: { fieldMap: {} } })).status()).toBe(403); // ADMIN thiếu CSRF

  await user.goto('/training');
  await expect(user.getByRole('button', { name: /^Sửa lớp/ }).first()).toBeVisible();
  await expect(user.getByRole('button', { name: /^Xóa lớp/ })).toHaveCount(0);
  await user.goto(`/training?course=${courseId}`);
  const drawer = user.getByRole('dialog', { name: /Sửa lớp đào tạo, bồi dưỡng/ });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Xóa lớp' })).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Hủy' }).click();

  await user.goto('/admin/training-links');
  await expect(user).toHaveURL(/\/403$/);
  await expect(user.getByRole('link', { name: 'Liên kết đào tạo' })).toHaveCount(0);
});

test('XSS: tên lớp/trường chứa HTML hiện nguyên văn ở danh sách, tab hồ sơ, Drawer và hộp xóa; không chạy script', async () => {
  await admin.goto('/training');
  await expect(admin.getByText(XSS_NAME, { exact: true }).first()).toBeVisible();
  await expect(admin.getByText('<script>window.__xss=2</script>').first()).toBeVisible();
  await expect(admin.locator('table img[src="x"]')).toHaveCount(0);

  await admin.getByRole('button', { name: `Xóa lớp ${XSS_NAME}`, exact: true }).click();
  await expect(admin.getByRole('alertdialog')).toContainText('Lớp XSS');
  await admin.getByRole('button', { name: 'Hủy' }).click();

  const people = (await (await admin.request.get(`/api/employees?q=${PERSON.staffCode}`)).json()) as { data: { id: number }[] };
  await admin.goto(`/employees/${people.data[0].id}?tab=training`);
  await expect(admin.getByText(XSS_NAME, { exact: true }).first()).toBeVisible();
  expect(await admin.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

// QA-M1: chức năng đích đang tắt vẫn phải dựng được khối văn bằng (link-config trả kèm định nghĩa) để lớp "đã hoàn thành" lưu được.
test('chức năng đích (Trình độ chuyên môn) đang tắt: thêm lớp Đào tạo chuyên môn đã hoàn thành vẫn phải lưu được qua giao diện', async () => {
  const defs = (await (await admin.request.get('/api/functions?includeInactive=true')).json()) as { data: { id: number; name: string }[] };
  const target = defs.data.find((fn) => fn.name === 'Trình độ chuyên môn');
  expect(target).toBeTruthy();
  const id = target?.id;
  expect((await admin.request.patch(`/api/functions/${id}`, { data: { isActive: false }, headers: HEADERS })).status()).toBe(200);
  try {
    await user.goto('/training?course=new&type=CHUYEN_MON');
    const drawer = user.getByRole('dialog', { name: /Thêm lớp đào tạo, bồi dưỡng/ });
    await drawer.getByRole('combobox', { name: 'Nhân sự' }).fill(PERSON.staffCode);
    await user.getByRole('option', { name: new RegExp(PERSON.staffCode) }).click();
    await drawer.getByRole('textbox', { name: /^Tên lớp/ }).fill('Lớp khi chức năng tắt');
    // Khối văn bằng vẫn dựng được dù chức năng đang tắt: nhập trường bắt buộc rồi lưu.
    await drawer.getByRole('combobox', { name: 'Loại bằng' }).first().click();
    await user.getByRole('listbox', { name: 'Loại bằng' }).getByRole('option', { name: 'Thạc sĩ' }).first().click();
    await drawer.getByRole('textbox', { name: /^Chuyên ngành/ }).fill('Quản lý bệnh viện');
    await drawer.getByRole('button', { name: 'Lưu' }).click();
    await expect(drawer).toBeHidden({ timeout: 5_000 });
  } finally {
    await admin.request.patch(`/api/functions/${id}`, { data: { isActive: true }, headers: HEADERS });
  }
});
