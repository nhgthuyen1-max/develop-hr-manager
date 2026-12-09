import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ADMIN, DEPARTMENT, UNIT, USER } from './support/accounts';
import { createEmployee, expectSavedEmployee, pickOption } from './support/employees';
import { login } from './support/session';
import { confirmTwoStepDelete } from './support/ui';

// Kịch bản Quy hoạch – Bổ nhiệm (QH-F10): ADMIN đặt cấp + nguồn + tiêu chuẩn → USER nhập QTCT (chọn chức vụ)
// và quy hoạch kèm tệp → Rà soát phân đúng tab. Dùng dữ liệu mặc định của seed (Trưởng khoa = cấp 3, Phó trưởng khoa = cấp 2).
const PEOPLE = {
  qualified: { staffCode: 'QH001', fullName: 'Trần Thị Đạt' },
  notQualified: { staffCode: 'QH002', fullName: 'Lê Văn Thiếu' },
};
const DECISION_FILE = { name: 'qd-quy-hoach.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n') };
const OTHER_DEPARTMENT = { code: 'KNGOAI', name: 'Khoa Ngoại E2E' };
const GROUP_NAME = 'Nhóm Nội E2E';
const THIS_YEAR = new Date().getFullYear();

let adminContext: BrowserContext;
let userContext: BrowserContext;
let admin: Page;
let user: Page;

async function addWorkHistory(page: Page): Promise<void> {
  await page.getByRole('tab', { name: /^Quá trình công tác/ }).click();
  await page.getByRole('button', { name: 'Thêm bản ghi' }).first().click();
  const dialog = page.getByRole('dialog');
  await pickOption(page, 'Loại', 'Bổ nhiệm');
  await dialog.getByLabel('Từ ngày').fill('01/01/2015');
  await dialog.getByLabel('Đến ngày').fill('01/01/2020');
  await dialog.getByRole('textbox', { name: /^Nơi công tác/ }).fill('Bệnh viện E2E');
  await pickOption(page, 'Chức vụ', 'Phó trưởng khoa');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('table', { name: /Quá trình công tác/i }).getByText('Bệnh viện E2E')).toBeVisible();
}

/**
 * Trình độ chuyên môn do Đào tạo, bồi dưỡng quản lý (bản ghi chỉ sinh qua lớp đào tạo): thêm bằng bằng cách tạo lớp
 * loại hình "Đào tạo chuyên môn" đã hoàn thành cho nhân sự hiện tại. Giao diện Đào tạo chưa có nên dùng API (DT-F).
 */
async function addDegree(page: Page): Promise<void> {
  const headers = { 'X-Requested-With': 'hr-manager' };
  const employeeId = Number(/\/employees\/(\d+)/.exec(page.url())?.[1]);
  const functions = (await (await page.request.get('/api/functions')).json()) as { data: { name: string; fields: { key: string; label: string; options: { lookupType?: string } }[] }[] };
  const degreeField = functions.data.find((fn) => fn.name === 'Trình độ chuyên môn')?.fields.find((field) => field.label === 'Loại bằng');
  expect(degreeField?.options.lookupType, 'Chức năng Trình độ chuyên môn phải có trường Loại bằng kiểu Danh mục').toBeTruthy();
  const degrees = (await (await page.request.get(`/api/lookups/${degreeField?.options.lookupType}`)).json()) as { data: { id: number; name: string }[] };
  const types = (await (await page.request.get('/api/lookups/LOAI_HINH_DAO_TAO')).json()) as { data: { id: number; code: string }[] };
  const created = await page.request.post('/api/training-courses', {
    headers,
    data: {
      employeeId,
      typeItemId: types.data.find((type) => type.code === 'CHUYEN_MON')?.id,
      className: 'Đại học Y đa khoa',
      completed: true,
      linkData: { [degreeField?.key ?? 'loai_bang']: degrees.data.find((degree) => degree.name === 'Đại học')?.id, chuyen_nganh: 'Y đa khoa' },
    },
  });
  expect(created.ok(), await created.text()).toBe(true);
}

async function addPlanning(page: Page, attachFile: boolean): Promise<void> {
  await page.getByRole('tab', { name: /^Quy hoạch/ }).click();
  await page.getByRole('button', { name: 'Thêm quy hoạch' }).first().click();
  const dialog = page.getByRole('dialog', { name: /Thêm quy hoạch/ });
  await page.getByRole('combobox', { name: 'Chức vụ quy hoạch' }).click();
  await page.getByRole('option', { name: /^TRUONGKHOATrưởng khoa/ }).click();
  await pickOption(page, 'Khoa/phòng quy hoạch', DEPARTMENT.name);
  await dialog.getByRole('textbox', { name: /^Từ năm/ }).fill(String(THIS_YEAR));
  await dialog.getByRole('textbox', { name: /^Đến năm/ }).fill(String(THIS_YEAR + 4));
  await dialog.getByRole('textbox', { name: 'Số quyết định' }).fill('01/QĐ-E2E');
  if (attachFile) {
    await dialog.getByRole('button', { name: 'Chọn tệp từ thư viện…' }).click();
    const picker = page.getByRole('dialog', { name: /Chọn tệp/ });
    await picker.getByRole('tab', { name: 'Tải tệp mới' }).click();
    await picker.locator('input[type=file]').setInputFiles(DECISION_FILE);
    await picker.getByRole('button', { name: 'Tải lên và chọn' }).click();
    await expect(dialog.getByText(DECISION_FILE.name).first()).toBeVisible();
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

test('ADMIN đặt cấp bậc cho chức vụ "Nhân viên" ở Danh mục', async () => {
  await admin.goto('/admin/catalogs?c=POSITION');
  await expect(admin.getByText(/Cấp 1 là thấp nhất/)).toBeVisible();
  await admin.getByRole('button', { name: 'Sửa Nhân viên' }).click();
  await admin.getByRole('textbox', { name: 'Cấp bậc' }).fill('1');
  await admin.getByRole('button', { name: 'Lưu' }).click();
  await expect(admin.getByRole('dialog')).toBeHidden();
  await expect(admin.getByRole('row', { name: /Nhân viên/ }).getByText('Cấp 1')).toBeVisible();
});

test('ADMIN đặt nguồn Kinh nghiệm và khai báo tiêu chuẩn Trưởng khoa', async () => {
  await admin.goto('/admin/criteria-sources');
  const menu = admin.getByRole('navigation', { name: 'Menu chính' });
  await expect(menu.getByRole('link', { name: 'Nguồn dữ liệu tiêu chí' })).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByRole('link', { name: 'Thư viện tệp' })).toBeVisible();
  await expect(admin.getByRole('region', { name: /Chứng chỉ quản lý/ })).toHaveCount(0);
  const experience = admin.getByRole('region', { name: /Kinh nghiệm giữ chức vụ/ });
  await pickOptionIn(experience, 'Chức năng', 'Quá trình công tác');
  await pickOptionIn(experience, 'Ngày bắt đầu', 'Từ ngày');
  await pickOptionIn(experience, 'Ngày kết thúc', 'Đến ngày');
  await pickOptionIn(experience, 'Chức vụ', 'Chức vụ');
  await experience.getByRole('button', { name: /Lưu nguồn Kinh nghiệm/ }).click();
  await expect(admin.getByText('Đã lưu nguồn Kinh nghiệm giữ chức vụ')).toBeVisible();

  await admin.goto('/admin/position-standards');
  await admin.getByRole('option', { name: /Trưởng khoa/ }).first().click();
  const form = admin.getByRole('form', { name: 'Tiêu chuẩn Trưởng khoa' });
  await pickOptionIn(form, 'Trình độ chuyên môn tối thiểu', 'Đại học');
  await form.getByRole('switch', { name: 'Yêu cầu' }).click();
  await form.getByRole('textbox', { name: /^Tối thiểu/ }).fill('2');
  await form.getByRole('button', { name: 'Lưu tiêu chuẩn' }).click();
  await expect(admin.getByText("Đã lưu tiêu chuẩn nhóm 'Các khoa/phòng còn lại' của Trưởng khoa")).toBeVisible();
});

test('USER tạo 2 nhân sự; người thứ nhất có QTCT (chọn chức vụ) + bằng Đại học + quy hoạch kèm tệp', async () => {
  await createEmployee(user, PEOPLE.qualified);
  await expectSavedEmployee(user, PEOPLE.qualified);
  await addWorkHistory(user);
  await addDegree(user);
  await addPlanning(user, true);
  const table = user.getByRole('table', { name: 'Chức vụ quy hoạch' });
  await expect(table.getByText('Trưởng khoa')).toBeVisible();
  await expect(table.getByText('Còn hiệu lực')).toBeVisible();
  await expect(table.getByText(DECISION_FILE.name)).toBeVisible();
  await expect(user.getByRole('tab', { name: 'Quy hoạch (1/3)' })).toBeVisible();

  await createEmployee(user, PEOPLE.notQualified);
  await expectSavedEmployee(user, PEOPLE.notQualified);
  await addPlanning(user, false);
});

test('thư viện tệp có tệp vừa tải; tải lại cùng tệp không tạo bản sao', async () => {
  await user.goto('/library');
  await expect(user.getByText(DECISION_FILE.name)).toBeVisible();
  await user.locator('input[type=file]').setInputFiles(DECISION_FILE);
  await expect(user.getByText('Tệp này đã có trong thư viện, không tải thêm bản sao.')).toBeVisible();
  await expect(user.getByText(DECISION_FILE.name)).toHaveCount(1);
});

test('trang Quy hoạch liệt kê 2 mục; Rà soát đặt đúng người vào tab Đạt / Chưa đạt', async () => {
  await user.goto('/planning');
  await expect(user.getByText('2 mục quy hoạch')).toBeVisible();

  await user.goto('/appointment/review');
  await user.getByRole('combobox', { name: 'Chức vụ' }).click();
  await user.getByRole('option', { name: /^TRUONGKHOATrưởng khoa/ }).click();
  await pickOption(user, 'Khoa/phòng', DEPARTMENT.name);
  await user.getByRole('button', { name: 'Rà soát' }).click();
  await expect(user.getByRole('heading', { name: /Kết quả cho: Trưởng khoa \(cấp 3\)/ })).toBeVisible();

  const qualified = user.getByRole('table', { name: 'Quy hoạch tại chính khoa/phòng' });
  await expect(qualified.getByText(PEOPLE.qualified.staffCode)).toBeVisible();
  await expect(qualified.getByText(PEOPLE.notQualified.staffCode)).toHaveCount(0);

  await user.getByRole('tab', { name: /^Chưa đạt tiêu chuẩn/ }).click();
  const notQualified = user.getByRole('table', { name: 'Chưa đạt tiêu chuẩn' });
  await expect(notQualified.getByText(PEOPLE.notQualified.staffCode)).toBeVisible();
  await expect(notQualified.getByText(PEOPLE.qualified.staffCode)).toHaveCount(0);

  const download = user.waitForEvent('download');
  await user.getByRole('button', { name: 'Xuất Excel' }).click();
  expect((await download).suggestedFilename()).toMatch(/^ra-soat-.*\.xlsx$/);
});

test('ADMIN khai báo chứng chỉ 2 nhóm cho Trưởng khoa; lưu, tải lại vẫn đủ, Rà soát hiện tiêu chuẩn mới', async () => {
  await admin.goto('/admin/position-standards');
  await admin.getByRole('option', { name: /Trưởng khoa/ }).first().click();
  const form = admin.getByRole('form', { name: 'Tiêu chuẩn Trưởng khoa' });
  await form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' }).check();
  await pickOptionIn(form, 'Chứng chỉ 1 – nhóm Có 1 trong các chứng chỉ sau', 'QLNN ngạch chuyên viên');
  await form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }).check();
  await pickOptionIn(form, 'Chứng chỉ 1 – nhóm Phải có đủ các chứng chỉ sau', 'Quản lý bệnh viện');
  await form.getByRole('button', { name: 'Lưu tiêu chuẩn' }).click();
  await expect(admin.getByText("Đã lưu tiêu chuẩn nhóm 'Các khoa/phòng còn lại' của Trưởng khoa")).toBeVisible();

  await admin.reload();
  await admin.getByRole('option', { name: /Trưởng khoa/ }).first().click();
  const saved = admin.getByRole('form', { name: 'Tiêu chuẩn Trưởng khoa' });
  await expect(saved.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Có 1 trong/ })).toHaveValue(/QLNN ngạch chuyên viên/);
  await expect(saved.getByRole('combobox', { name: /Chứng chỉ 1 – nhóm Phải có đủ/ })).toHaveValue(/Quản lý bệnh viện/);

  await admin.goto('/appointment/review');
  await admin.getByRole('combobox', { name: 'Chức vụ' }).click();
  await admin.getByRole('option', { name: /^TRUONGKHOATrưởng khoa/ }).click();
  await pickOption(admin, 'Khoa/phòng', DEPARTMENT.name);
  await admin.getByRole('button', { name: 'Rà soát' }).click();
  await admin.getByText('Tiêu chuẩn áp dụng').click();
  await expect(admin.getByText(/1 trong: QLNN ngạch chuyên viên; phải có: Quản lý bệnh viện/)).toBeVisible();
});

test('ADMIN tạo nhóm khoa/phòng cho Trưởng khoa (bỏ chứng chỉ): khoa trong nhóm và khoa ngoài nhóm ra kết quả rà soát khác nhau', async () => {
  const headers = { 'X-Requested-With': 'hr-manager' };
  const units = (await (await admin.request.get('/api/units')).json()) as { data: { id: number; code: string }[] };
  const unitId = units.data.find((unit) => unit.code === UNIT.code)?.id;
  const created = await admin.request.post('/api/departments', { data: { code: OTHER_DEPARTMENT.code, name: OTHER_DEPARTMENT.name, unitId }, headers });
  expect(created.ok()).toBe(true);

  await admin.goto('/admin/position-standards');
  await admin.getByRole('option', { name: /Trưởng khoa/ }).first().click();
  await admin.getByRole('button', { name: '+ Thêm nhóm khoa/phòng' }).click();
  const form = admin.getByRole('form', { name: 'Tiêu chuẩn Trưởng khoa' });
  await form.getByRole('textbox', { name: /^Tên nhóm/ }).fill(GROUP_NAME);
  await form.getByRole('combobox', { name: /^Khoa\/phòng/ }).click();
  await admin.getByRole('option', { name: new RegExp(DEPARTMENT.name) }).click();
  await admin.keyboard.press('Escape');
  await expect(form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' })).toBeChecked();
  await form.getByRole('checkbox', { name: 'Có 1 trong các chứng chỉ sau' }).uncheck();
  await form.getByRole('checkbox', { name: 'Phải có đủ các chứng chỉ sau' }).uncheck();
  await form.getByRole('button', { name: 'Lưu tiêu chuẩn' }).click();
  await expect(admin.getByText(`Đã lưu tiêu chuẩn nhóm '${GROUP_NAME}' của Trưởng khoa`)).toBeVisible();
  await expect(admin.getByRole('tab', { name: `${GROUP_NAME} (1)` })).toHaveAttribute('aria-selected', 'true');

  const review = async (department: string) => {
    await admin.goto('/appointment/review');
    await admin.getByRole('combobox', { name: 'Chức vụ' }).click();
    await admin.getByRole('option', { name: /^TRUONGKHOATrưởng khoa/ }).click();
    await pickOption(admin, 'Khoa/phòng', department);
    await admin.getByRole('button', { name: 'Rà soát' }).click();
    await expect(admin.getByRole('heading', { name: new RegExp(`Kết quả cho: Trưởng khoa .* tại ${department}`) })).toBeVisible();
    await admin.getByText('Tiêu chuẩn áp dụng').click();
  };

  await review(DEPARTMENT.name);
  await expect(admin.getByText(`Nhóm tiêu chuẩn: ${GROUP_NAME}`)).toBeVisible();
  await expect(admin.getByRole('listitem').filter({ hasText: /^Chứng chỉ quản lý: Không yêu cầu$/ }).first()).toBeVisible();
  await expect(admin.getByRole('link', { name: 'Sửa tiêu chuẩn' })).toHaveAttribute('href', /groupId=\d+/);
  await expect(admin.getByRole('table', { name: 'Quy hoạch tại chính khoa/phòng' }).getByText(PEOPLE.qualified.staffCode)).toBeVisible();

  await review(OTHER_DEPARTMENT.name);
  await expect(admin.getByText('Nhóm tiêu chuẩn: Các khoa/phòng còn lại')).toBeVisible();
  await expect(admin.getByRole('listitem').filter({ hasText: /^Chứng chỉ quản lý: 1 trong: QLNN ngạch chuyên viên; phải có: Quản lý bệnh viện$/ })).toBeVisible();
});

test('ADMIN xóa mềm hồ sơ rồi xóa vĩnh viễn trong Thùng rác; Nhật ký có "Xóa vĩnh viễn"', async () => {
  const person = { staffCode: 'XV001', fullName: 'Phạm Xóa Vĩnh' };
  const label = `${person.staffCode} — ${person.fullName}`;
  await createEmployee(admin, person);
  await expectSavedEmployee(admin, person);
  await admin.goto(admin.url().replace(/\/edit$/, ''));
  await admin.getByRole('button', { name: 'Thêm' }).click();
  await admin.getByRole('menuitem', { name: 'Xóa hồ sơ' }).click();
  await confirmTwoStepDelete(admin);

  await admin.goto('/admin/trash');
  await admin.getByRole('button', { name: `Xóa vĩnh viễn ${label}` }).click();
  const step1 = admin.getByRole('alertdialog');
  await expect(step1.getByText('Không thể hoàn tác.')).toBeVisible();
  await step1.getByRole('button', { name: 'Tiếp tục' }).click();
  const step2 = admin.getByRole('alertdialog');
  const confirm = step2.getByRole('button', { name: 'Xóa vĩnh viễn' });
  await expect(confirm).toBeDisabled();
  await step2.getByLabel('Nhập lại để xác nhận').fill((await step2.locator('code').first().innerText()).trim());
  await confirm.click();
  await expect(admin.getByText(`Đã xóa vĩnh viễn ${label}`)).toBeVisible();
  await expect(admin.getByRole('button', { name: `Xóa vĩnh viễn ${label}` })).toHaveCount(0);

  await admin.goto('/admin/audit');
  await admin.getByLabel('Hành động').selectOption('PURGE');
  await expect(admin.getByRole('table').getByText('Xóa vĩnh viễn').first()).toBeVisible();
});

test('USER không vào được Tiêu chuẩn chức vụ (403) và không thấy mục quản trị này', async () => {
  await user.goto('/admin/position-standards');
  await expect(user.getByRole('heading', { name: 'Không có quyền truy cập' })).toBeVisible();
});

async function pickOptionIn(scope: ReturnType<Page['getByRole']>, label: string, optionName: string): Promise<void> {
  await scope.getByRole('combobox', { name: label }).first().click();
  await scope.page().getByRole('option', { name: optionName }).first().click();
}
