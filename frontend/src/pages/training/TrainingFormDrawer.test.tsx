import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutHandlers, referenceHandlers, sampleFunctions, summary } from '../../test/fixtures';
import { course, coursePage, courseRow, linkConfig, targetFunctions, typeLookup } from '../../test/trainingFixtures';
import { errorResponse, jsonResponse, mockApi, normalUser, type MockCall } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

function setup(extra: Handlers = {}, config = linkConfig()) {
  return mockApi({
    ...layoutHandlers(),
    ...referenceHandlers(),
    'GET /functions': jsonResponse(200, { data: [...(sampleFunctions as object[]), ...targetFunctions()] }),
    'GET /lookups/LOAI_HINH_DAO_TAO': typeLookup(),
    'GET /training/link-config': jsonResponse(200, { data: config }),
    'GET /training-courses': jsonResponse(200, coursePage([courseRow()])),
    'GET /employees': jsonResponse(200, { data: [summary({ id: 7, staffCode: 'NV001', fullName: 'Lê Thị C' })], total: 1, page: 1, pageSize: 20 }),
    ...extra,
  });
}

const bodyOf = (calls: MockCall[], method: string, path: string) => calls.find((c) => c.method === method && c.path === path)?.body;
const dialogOf = () => screen.findByRole('dialog', { name: /lớp đào tạo, bồi dưỡng/ });

async function pickEmployee(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole('combobox', { name: 'Nhân sự' }), 'NV0');
  await user.click(await screen.findByRole('option', { name: /NV001/ }));
}

async function pickType(user: ReturnType<typeof userEvent.setup>, name: string) {
  const dialog = within(screen.getByRole('dialog'));
  await user.click(document.body); // Combobox chỉ mở khi nhận focus: bỏ focus trước để mở lại được
  await user.click(dialog.getByRole('combobox', { name: 'Loại hình' }));
  await user.click(await dialog.findByRole('option', { name }));
}

async function openCreate(user: ReturnType<typeof userEvent.setup>, path = '/training') {
  const view = renderApp(path);
  await screen.findByText('Cao học Quản lý bệnh viện');
  await user.click(screen.getAllByRole('button', { name: 'Thêm lớp' })[0]);
  await dialogOf();
  return view;
}

describe('form lớp: thêm mới', () => {
  it('mở Drawer: Hoàn thành chọn sẵn, chưa có khối văn bằng, ô đầu tiên (Nhân sự) nhận focus', async () => {
    setup();
    const user = userEvent.setup();
    await openCreate(user);
    expect(screen.getByRole('dialog', { name: 'Thêm lớp đào tạo, bồi dưỡng' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Đã hoàn thành' })).toBeChecked();
    expect(screen.queryByText('Thông tin văn bằng/chứng chỉ')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Nhân sự' })).toHaveFocus());
  });

  it('chọn nhân sự theo Mã CBVC: gọi GET /employees?q=, chọn xong hiện "NV001 — Lê Thị C"', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    await openCreate(user);
    await pickEmployee(user);
    expect(await screen.findByDisplayValue('NV001 — Lê Thị C')).toHaveAttribute('readonly');
    const search = calls.find((c) => c.path === '/employees');
    expect(search?.query).toMatchObject({ q: 'NV0', pageSize: '20', status: 'ALL' });
    await user.click(screen.getByRole('button', { name: 'Đổi nhân sự' }));
    expect(screen.getByRole('combobox', { name: 'Nhân sự' })).toHaveValue('');
  });

  it('không tìm thấy nhân sự → thông báo', async () => {
    setup({ 'GET /employees': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 20 }) });
    const user = userEvent.setup();
    await openCreate(user);
    await user.type(screen.getByRole('combobox', { name: 'Nhân sự' }), 'zz');
    expect(await screen.findByText('Không tìm thấy nhân sự')).toBeInTheDocument();
  });

  it('loại có liên kết: khối văn bằng theo chức năng đích, trường mức đứng đầu, nhãn "Sẽ ghi vào", ghi chú Tệp', async () => {
    setup();
    const user = userEvent.setup();
    await openCreate(user);
    await pickType(user, 'Đào tạo chuyên môn');

    const section = await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    expect(within(section).getByText('Sẽ ghi vào: Trình độ chuyên môn')).toBeInTheDocument();
    const labels = within(section).getAllByText(/^(Loại bằng|Chuyên ngành|Nơi đào tạo|Năm tốt nghiệp)/).map((l) => l.textContent);
    expect(labels[0]).toMatch(/^Loại bằng/);
    expect(within(section).queryByText('Tệp văn bằng')).not.toBeInTheDocument();
    expect(within(section).getByText('Tệp văn bằng/chứng chỉ: đính kèm sau khi lưu, ở tab "Trình độ chuyên môn" của hồ sơ.')).toBeInTheDocument();
    expect(screen.getByText('Lớp loại này tự ghi vào "Trình độ chuyên môn" của người học khi đã hoàn thành.')).toBeInTheDocument();
  });

  it('trường ánh xạ: nguồn trống → ô nhập kèm gợi ý; nguồn có giá trị → dòng chỉ đọc "Tự điền từ …"; xóa nguồn → ô nhập trở lại', async () => {
    setup();
    const user = userEvent.setup();
    await openCreate(user);
    await pickType(user, 'Đào tạo chuyên môn');
    const section = await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    await user.type(within(section).getByRole('textbox', { name: 'Nơi đào tạo' }), 'Trường tay');
    expect(within(section).getAllByText(/Để trống thì dùng giá trị nhập ở đây/)).toHaveLength(2);

    await user.type(screen.getByRole('textbox', { name: 'Tên trường' }), 'ĐH Y tế công cộng');
    const auto = within(section).getByRole('textbox', { name: 'Nơi đào tạo' });
    expect(auto).toHaveAttribute('aria-readonly', 'true');
    expect(auto).not.toBeDisabled();
    expect(auto).toHaveValue('ĐH Y tế công cộng');
    expect(within(section).getByText('Tự điền từ "Tên trường"')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Ngày kết thúc' }), '30062024');
    expect(within(section).getByRole('textbox', { name: 'Năm tốt nghiệp' })).toHaveValue('2024');
    expect(within(section).getByText('Tự điền từ "Ngày kết thúc"')).toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: 'Tên trường' }));
    const back = within(section).getByRole('textbox', { name: 'Nơi đào tạo' });
    expect(back).not.toHaveAttribute('readonly');
    expect(back).toHaveValue('Trường tay');
  });

  it('loại không liên kết: Callout thay khối, gửi linkData {}', async () => {
    const { calls } = setup({ 'POST /training-courses': jsonResponse(201, course({ id: 9, linkStatus: 'NO_LINK', linkedRecord: null, className: 'Tiếng Anh B1' })) });
    const user = userEvent.setup();
    await openCreate(user);
    await pickEmployee(user);
    await pickType(user, 'Chứng chỉ khác');
    expect(await screen.findByText('Loại hình này không ghi vào hồ sơ nhân sự. Lớp chỉ được lưu trong Đào tạo, bồi dưỡng.')).toBeInTheDocument();
    expect(screen.queryByText('Thông tin văn bằng/chứng chỉ')).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Tiếng Anh B1');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(bodyOf(calls, 'POST', '/training-courses')).toMatchObject({ employeeId: 7, typeItemId: 104, className: 'Tiếng Anh B1', linkData: {}, completed: true }));
    expect(await screen.findByText('Đã thêm lớp "Tiếng Anh B1".')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('lưu loại liên kết: gửi linkData (trừ trường tự điền), toast kèm "Đã ghi vào …", đóng Drawer và tải lại danh sách', async () => {
    const { calls } = setup({ 'POST /training-courses': jsonResponse(201, course()) });
    const user = userEvent.setup();
    const { router } = await openCreate(user);
    expect(router.state.location.search).toBe('?course=new');
    await pickEmployee(user);
    await pickType(user, 'Đào tạo chuyên môn');
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), '  Cao học QL  ');
    await user.type(screen.getByRole('textbox', { name: 'Tên trường' }), 'ĐH YTCC');
    await user.type(screen.getByRole('textbox', { name: 'Ngày bắt đầu' }), '01092022');
    await user.type(screen.getByRole('textbox', { name: 'Ngày kết thúc' }), '30062024');
    await user.type(screen.getByRole('textbox', { name: 'Kinh phí (VND)' }), '45000000');
    const section = await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    await user.type(within(section).getByRole('textbox', { name: /Chuyên ngành/ }), 'QL bệnh viện');
    // Rời ô Kinh phí: hiện dấu chấm nghìn; gửi lên vẫn là số.
    expect(screen.getByRole('textbox', { name: 'Kinh phí (VND)' })).toHaveValue('45.000.000');
    await user.click(within(section).getByRole('combobox', { name: /Loại bằng/ }));
    await user.click(screen.getByRole('option', { name: /Thạc sĩ/ }));
    const listBefore = calls.filter((c) => c.path === '/training-courses' && c.method === 'GET').length;
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() => expect(bodyOf(calls, 'POST', '/training-courses')).toEqual({
      employeeId: 7, typeItemId: 101, className: 'Cao học QL', startDate: '2022-09-01', endDate: '2024-06-30', schoolName: 'ĐH YTCC',
      cost: 45000000, dossierDate: null, completed: true, linkData: { chuyen_nganh: 'QL bệnh viện', loai_bang: 601 },
    }));
    expect(await screen.findByText('Đã thêm lớp "Cao học Quản lý bệnh viện". Đã ghi vào Trình độ chuyên môn.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
    await waitFor(() => expect(calls.filter((c) => c.path === '/training-courses' && c.method === 'GET').length).toBeGreaterThan(listBefore));
  });

  it('kiểm tra phía client: thiếu nhân sự/loại hình/tên lớp, kinh phí sai, ngày kết thúc trước ngày bắt đầu — không gọi API', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    await openCreate(user);
    await user.type(screen.getByRole('textbox', { name: 'Ngày bắt đầu' }), '01092024');
    await user.type(screen.getByRole('textbox', { name: 'Ngày kết thúc' }), '01092023');
    await user.type(screen.getByRole('textbox', { name: 'Kinh phí (VND)' }), '-5');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Hãy chọn nhân sự')).toBeInTheDocument();
    expect(screen.getByText('Hãy chọn loại hình')).toBeInTheDocument();
    expect(screen.getByText('Hãy nhập tên lớp')).toBeInTheDocument();
    expect(screen.getByText('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu')).toBeInTheDocument();
    expect(screen.getByText('Kinh phí phải là số nguyên không âm, tối đa 1.000.000.000.000')).toBeInTheDocument();
    expect(screen.getByText('Có 5 lỗi cần sửa')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('"Đã hoàn thành" bật: trường bắt buộc của văn bằng báo lỗi; tắt: không bắt buộc và lưu được (kèm Callout)', async () => {
    const { calls } = setup({ 'POST /training-courses': jsonResponse(201, course({ completed: false, linkStatus: 'NOT_COMPLETED', linkedRecord: null })) });
    const user = userEvent.setup();
    await openCreate(user);
    await pickEmployee(user);
    await pickType(user, 'Đào tạo chuyên môn');
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Cao học');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Chuyên ngành là bắt buộc')).toBeInTheDocument();
    expect(screen.getByText('Loại bằng là bắt buộc')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.click(screen.getByRole('checkbox', { name: 'Đã hoàn thành' }));
    expect(screen.getByText('Lớp chưa hoàn thành nên chưa ghi vào hồ sơ. Có thể nhập trước các thông tin văn bằng đã biết.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(bodyOf(calls, 'POST', '/training-courses')).toMatchObject({ completed: false, linkData: {} }));
  });

  it('lỗi 400: linkData.<khóa> vào ô văn bằng, khóa lớp vào ô cố định, khóa lạ vào Callout; focus ô lỗi đầu', async () => {
    setup({
      'POST /training-courses': errorResponse(400, 'VALIDATION', 'Dữ liệu không hợp lệ', {
        className: 'Tên lớp đã tồn tại', 'linkData.chuyen_nganh': 'Chuyên ngành quá dài', linkData: 'Loại hình này không liên kết sang hồ sơ',
      }),
    });
    const user = userEvent.setup();
    await openCreate(user);
    await pickEmployee(user);
    await pickType(user, 'Đào tạo chuyên môn');
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Cao học');
    const section = await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    await user.type(within(section).getByRole('textbox', { name: /Chuyên ngành/ }), 'X');
    await user.click(within(section).getByRole('combobox', { name: /Loại bằng/ }));
    await user.click(screen.getByRole('option', { name: /Đại học/ }));
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Tên lớp đã tồn tại')).toBeInTheDocument();
    expect(within(section).getByText('Chuyên ngành quá dài')).toBeInTheDocument();
    expect(screen.getByText('Loại hình này không liên kết sang hồ sơ')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Tên lớp' })).toHaveFocus());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('409 TRAINING_LINK_UNAVAILABLE: Callout cảnh báo, giữ form và dữ liệu', async () => {
    setup({ 'POST /training-courses': errorResponse(409, 'TRAINING_LINK_UNAVAILABLE', 'Chưa cấu hình nơi nhận cho loại hình "Đào tạo chuyên môn" — báo quản trị viên (Quản trị › Nguồn dữ liệu tiêu chí).') });
    const user = userEvent.setup();
    await openCreate(user);
    await pickEmployee(user);
    await pickType(user, 'Lý luận chính trị');
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Trung cấp LLCT');
    const section = await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    await user.click(within(section).getByRole('combobox', { name: /Trình độ/ }));
    await user.click(screen.getByRole('option', { name: /Trung cấp/ }));
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/Chưa cấu hình nơi nhận cho loại hình "Đào tạo chuyên môn"/)).toBeInTheDocument();
    expect(screen.getByText('Hoặc bỏ chọn "Đã hoàn thành" để lưu lớp mà chưa ghi vào hồ sơ.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Tên lớp' })).toHaveValue('Trung cấp LLCT');
  });

  it('loại hình NO_TARGET: Callout cảnh báo, Lưu bị tắt khi còn "Đã hoàn thành", bỏ chọn thì lưu được', async () => {
    const config = linkConfig({ CHUYEN_MON: { status: 'NO_TARGET', target: null, reason: 'Chưa cấu hình nguồn Trình độ chuyên môn (Quản trị › Nguồn dữ liệu tiêu chí)', formFields: [] } });
    const { calls } = setup({ 'POST /training-courses': jsonResponse(201, course({ completed: false, linkStatus: 'NOT_COMPLETED', linkedRecord: null })) }, config);
    const user = userEvent.setup();
    await openCreate(user);
    await pickEmployee(user);
    await pickType(user, 'Đào tạo chuyên môn');
    expect(await screen.findByText(/Chưa cấu hình nơi nhận cho loại hình "Đào tạo chuyên môn"/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở Nguồn dữ liệu tiêu chí' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    expect(screen.getByText(/Bỏ chọn "Đã hoàn thành" để lưu lớp chưa ghi vào hồ sơ/)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Cao học');
    await user.click(screen.getByRole('checkbox', { name: 'Đã hoàn thành' }));
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(bodyOf(calls, 'POST', '/training-courses')).toMatchObject({ completed: false }));
    expect(bodyOf(calls, 'POST', '/training-courses')).not.toHaveProperty('linkData');
  });

  it('đổi loại hình giữ giá trị theo khóa trùng và báo bằng role=status', async () => {
    setup();
    const user = userEvent.setup();
    await openCreate(user);
    await pickType(user, 'Đào tạo chuyên môn');
    const section = await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    await user.type(within(section).getByRole('textbox', { name: /Chuyên ngành/ }), 'Giữ lại');
    await pickType(user, 'Lý luận chính trị');
    expect(await screen.findByText('Đã đổi loại hình: các trường văn bằng được cập nhật theo loại mới.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' })).toHaveTextContent('Sẽ ghi vào: Lý luận chính trị');
    await pickType(user, 'Đào tạo chuyên môn');
    expect(await screen.findByRole('textbox', { name: /Chuyên ngành/ })).toHaveValue('Giữ lại');
  });

  it('link-config lỗi: Callout "Không tải được thông tin văn bằng." + Thử lại', async () => {
    let fail = true;
    setup({ 'GET /training/link-config': () => (fail ? errorResponse(500, 'INTERNAL', 'x') : jsonResponse(200, { data: linkConfig() })) });
    const user = userEvent.setup();
    await openCreate(user);
    await pickType(user, 'Đào tạo chuyên môn');
    expect(await screen.findByText('Không tải được thông tin văn bằng.')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' })).toBeInTheDocument();
  });

  it('mở từ liên kết sâu ?course=new&employeeId&type: nhân sự khóa, loại hình chọn sẵn, focus vào Tên lớp', async () => {
    setup({ 'GET /employees/7': jsonResponse(200, { id: 7, staffCode: 'NV001', fullName: 'Lê Thị C' }) });
    renderApp('/training?course=new&employeeId=7&type=LY_LUAN_CHINH_TRI');
    await dialogOf();
    expect(await screen.findByDisplayValue('NV001 — Lê Thị C')).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Đổi nhân sự' })).not.toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Loại hình' })).toHaveValue('Lý luận chính trị'));
    expect(await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' })).toHaveTextContent('Sẽ ghi vào: Lý luận chính trị');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Tên lớp' })).toHaveFocus());
  });

  it('đóng khi đã sửa dở: hỏi bỏ thay đổi; "Tiếp tục sửa" giữ form, "Bỏ thay đổi" đóng', async () => {
    setup();
    const user = userEvent.setup();
    const { router } = await openCreate(user);
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');

    await user.click(screen.getAllByRole('button', { name: 'Thêm lớp' })[0]);
    await dialogOf();
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Dở dang');
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Bạn có thay đổi chưa lưu' });
    await user.click(within(confirm).getByRole('button', { name: 'Tiếp tục sửa' }));
    expect(screen.getByRole('textbox', { name: 'Tên lớp' })).toHaveValue('Dở dang');
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    await user.click(await screen.findByRole('button', { name: 'Bỏ thay đổi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('Ctrl+S lưu như nút Lưu', async () => {
    setup();
    const user = userEvent.setup();
    await openCreate(user);
    await user.keyboard('{Control>}s{/Control}');
    expect(await screen.findByText('Hãy chọn nhân sự')).toBeInTheDocument();
  });

  it('Ctrl+S không gửi form khi hộp xác nhận chưa lưu đang mở', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    await openCreate(user);
    await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), 'Dở dang');
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    await screen.findByRole('alertdialog', { name: 'Bạn có thay đổi chưa lưu' });
    await user.keyboard('{Control>}s{/Control}');
    expect(screen.queryByText('Hãy chọn nhân sự')).not.toBeInTheDocument();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('axe: loại có liên kết và loại không liên kết', async () => {
    setup();
    const user = userEvent.setup();
    await openCreate(user);
    await pickType(user, 'Đào tạo chuyên môn');
    await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    const options = { rules: { 'color-contrast': { enabled: false } } };
    expect(await axe(screen.getByRole('dialog'), options)).toHaveNoViolations();
    await pickType(user, 'Chứng chỉ khác');
    await screen.findByText(/Loại hình này không ghi vào hồ sơ nhân sự/);
    expect(await axe(screen.getByRole('dialog'), options)).toHaveNoViolations();
  });
});

describe('form lớp: sửa', () => {
  const edit = (over = {}) => ({ 'GET /training-courses/5': jsonResponse(200, course({ linkData: { chuyen_nganh: 'QL bệnh viện', loai_bang: 601 }, ...over })) });

  it('nạp lớp: nhân sự khóa, giá trị điền sẵn, khối văn bằng điền theo linkData', async () => {
    setup(edit());
    renderApp('/training?course=5&typeItemId=101');
    await dialogOf();
    expect(screen.getByRole('dialog', { name: 'Sửa lớp đào tạo, bồi dưỡng' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('NV001 — Lê Thị C')).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Tên lớp' })).toHaveValue('Cao học Quản lý bệnh viện');
    expect(screen.getByRole('textbox', { name: 'Kinh phí (VND)' })).toHaveValue('45000000');
    expect(screen.getByRole('textbox', { name: 'Ngày bắt đầu' })).toHaveValue('01/09/2022');
    const section = await screen.findByRole('region', { name: 'Thông tin văn bằng/chứng chỉ' });
    expect(within(section).getByRole('textbox', { name: /Chuyên ngành/ })).toHaveValue('QL bệnh viện');
    expect(within(section).getByRole('combobox', { name: /Loại bằng/ })).toHaveValue('Thạc sĩ');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Tên lớp' })).toHaveFocus());
  });

  it('lưu: PATCH có version, không gửi employeeId; đổi nội dung → toast "Đã lưu lớp"', async () => {
    const { calls } = setup({ ...edit(), 'PATCH /training-courses/5': jsonResponse(200, course({ version: 2, className: 'Cao học mới' })) });
    const user = userEvent.setup();
    renderApp('/training?course=5');
    await dialogOf();
    const name = await screen.findByDisplayValue('Cao học Quản lý bệnh viện');
    await user.clear(name);
    await user.type(name, 'Cao học mới');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(bodyOf(calls, 'PATCH', '/training-courses/5')).toMatchObject({ className: 'Cao học mới', version: 1 }));
    expect(bodyOf(calls, 'PATCH', '/training-courses/5')).not.toHaveProperty('employeeId');
    expect(await screen.findByText(/Đã lưu lớp "Cao học mới"/)).toBeInTheDocument();
  });

  it('máy chủ trả cùng version → toast "Không có thay đổi"', async () => {
    setup({ ...edit(), 'PATCH /training-courses/5': jsonResponse(200, course()) });
    const user = userEvent.setup();
    renderApp('/training?course=5');
    await dialogOf();
    await screen.findByDisplayValue('Cao học Quản lý bệnh viện');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Không có thay đổi')).toBeInTheDocument();
  });

  it('409 VERSION_CONFLICT: hộp xung đột; "Tải lại lớp" nạp bản mới, "Giữ nội dung" giữ form', async () => {
    let version = 1;
    setup({
      'GET /training-courses/5': () => jsonResponse(200, course({ version, className: version === 1 ? 'Bản cũ' : 'Bản mới của người khác', linkData: { chuyen_nganh: 'x', loai_bang: 601 } })),
      'PATCH /training-courses/5': errorResponse(409, 'VERSION_CONFLICT', 'Đã có người sửa'),
    });
    const user = userEvent.setup();
    renderApp('/training?course=5');
    await dialogOf();
    await screen.findByDisplayValue('Bản cũ');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    const conflict = await screen.findByRole('alertdialog', { name: 'Lớp đã được người khác cập nhật' });
    await user.click(within(conflict).getByRole('button', { name: 'Giữ nội dung đang nhập' }));
    expect(screen.getByRole('textbox', { name: 'Tên lớp' })).toHaveValue('Bản cũ');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    version = 2;
    await user.click(await screen.findByRole('button', { name: 'Tải lại lớp' }));
    expect(await screen.findByDisplayValue('Bản mới của người khác')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog', { name: 'Lớp đã được người khác cập nhật' })).not.toBeInTheDocument();
  });

  it('404 khi nạp lớp: Callout "Lớp hoặc nhân sự này không còn tồn tại."', async () => {
    setup({ 'GET /training-courses/5': errorResponse(404, 'NOT_FOUND', 'Không tìm thấy') });
    renderApp('/training?course=5');
    expect(await screen.findByText('Lớp hoặc nhân sự này không còn tồn tại.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  });

  it('lỗi nạp lớp khác: ErrorState có Thử lại', async () => {
    setup({ 'GET /training-courses/5': errorResponse(500, 'INTERNAL', 'Máy chủ lỗi') });
    renderApp('/training?course=5');
    expect(await screen.findByText('Không tải được lớp.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('ADMIN có nút "Xóa lớp" ở chân Drawer (hộp xóa 2 bước, dòng bản ghi liên kết); USER không có', async () => {
    const user = userEvent.setup();
    setup({ ...edit(), 'POST /delete-requests': jsonResponse(200, { token: 't', confirmText: 'XOA', impact: 'Lớp sẽ bị ẩn' }) });
    const admin = renderApp('/training?course=5');
    await dialogOf();
    await user.click(await screen.findByRole('button', { name: 'Xóa lớp' }));
    expect(await screen.findByText('Bản ghi "Trình độ chuyên môn" của người này (lấy từ lớp) cũng bị xóa.')).toBeInTheDocument();
    admin.unmount();

    setup({ ...edit(), 'GET /auth/me': jsonResponse(200, { user: normalUser }) });
    renderApp('/training?course=5');
    await dialogOf();
    await screen.findByDisplayValue('Cao học Quản lý bệnh viện');
    expect(screen.queryByRole('button', { name: 'Xóa lớp' })).not.toBeInTheDocument();
  });
});
