import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detail, layoutHandlers, referenceHandlers } from '../../test/fixtures';
import { errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const base = (extra: Handlers = {}): Handlers => ({
  ...layoutHandlers(),
  ...referenceHandlers(),
  'GET /departments': (call) =>
    jsonResponse(200, {
      data:
        call.query.unitId === '2'
          ? [{ id: 9, code: 'KB', name: 'Khoa B', sortOrder: 1, isActive: true, deleted: false, unitId: 2 }]
          : [{ id: 1, code: 'KN', name: 'Khoa Nội', sortOrder: 1, isActive: true, deleted: false, unitId: 1 }],
    }),
  ...extra,
});

const pick = async (user: ReturnType<typeof userEvent.setup>, label: string, option: RegExp) => {
  await user.click(screen.getByRole('combobox', { name: new RegExp(`^${label}`) }));
  await user.click(await screen.findByRole('option', { name: option }));
};

async function fillRequired(user: ReturnType<typeof userEvent.setup>, code = 'cb100 ') {
  await user.type(screen.getByLabelText(/^Mã CBVC/), code);
  await user.type(screen.getByLabelText(/^Họ tên/), 'Lê Thị Hoa');
  await user.click(screen.getByLabelText('Nữ'));
  await user.type(screen.getByLabelText(/^Ngày sinh/), '01011990');
  await pick(user, 'Đơn vị', /Bệnh viện A/);
  await pick(user, 'Khoa/phòng', /Khoa Nội/);
  await pick(user, 'Loại nhân viên', /Viên chức/);
}

describe('thêm hồ sơ', () => {
  it('bỏ trống trường bắt buộc: lỗi tại trường + thanh tóm tắt, không gọi POST', async () => {
    const { calls } = mockApi(base());
    const user = userEvent.setup();
    renderApp('/employees/new');
    await user.click(await screen.findByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText(/Có \d+ lỗi cần sửa/)).toBeInTheDocument();
    expect(screen.getAllByText('Mã CBVC là bắt buộc').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Họ tên là bắt buộc').length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/^Mã CBVC/)).toHaveAttribute('aria-invalid', 'true');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    expect(document.activeElement).toBe(screen.getByLabelText(/^Mã CBVC/));
  });

  it('mỗi nhóm trường là vùng có id hợp lệ và aria-labelledby trỏ tới tiêu đề tồn tại', async () => {
    mockApi(base());
    renderApp('/employees/new');
    await screen.findByRole('button', { name: 'Lưu' });

    const regions = document.querySelectorAll('[role="region"][id^="form-section-"]');
    expect(regions.length).toBeGreaterThan(0);
    regions.forEach((region) => {
      expect(region.id).toMatch(/^[A-Za-z0-9_-]+$/);
      const heading = document.getElementById(region.getAttribute('aria-labelledby') ?? '');
      expect(heading).not.toBeNull();
      expect(region).toHaveAccessibleName(heading?.textContent ?? '');
    });
  });

  it('khoa/phòng lọc theo đơn vị và bị xóa khi đổi đơn vị', async () => {
    const { calls } = mockApi(base());
    const user = userEvent.setup();
    renderApp('/employees/new');
    await screen.findByRole('button', { name: 'Lưu' });
    expect(screen.getByRole('combobox', { name: /^Khoa\/phòng/ })).toBeDisabled();

    await pick(user, 'Đơn vị', /Bệnh viện A/);
    await pick(user, 'Khoa/phòng', /Khoa Nội/);
    expect(screen.getByRole('combobox', { name: /^Khoa\/phòng/ })).toHaveValue('Khoa Nội');

    await pick(user, 'Đơn vị', /Bệnh viện B/);
    expect(screen.getByRole('combobox', { name: /^Khoa\/phòng/ })).toHaveValue('');
    expect(calls.some((c) => c.path === '/departments' && c.query.unitId === '2')).toBe(true);
  });

  it('lưu thành công: gửi Mã CBVC IN HOA đã trim, chuyển sang trang sửa', async () => {
    const created = detail({ id: 5, staffCode: 'CB100', fullName: 'Lê Thị Hoa' });
    const { calls } = mockApi(base({ 'POST /employees': jsonResponse(201, created), 'GET /employees/5': jsonResponse(200, created) }));
    const user = userEvent.setup();
    const { router } = renderApp('/employees/new');
    await screen.findByRole('button', { name: 'Lưu' });
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/employees/5/edit'));
    const post = calls.find((c) => c.method === 'POST' && c.path === '/employees');
    expect(post?.body).toMatchObject({ staffCode: 'CB100', fullName: 'Lê Thị Hoa', gender: 'FEMALE', dateOfBirth: '1990-01-01', unitId: 1, departmentId: 1, employeeTypeId: 1 });
    expect(await screen.findByRole('heading', { name: 'CB100 — Lê Thị Hoa' })).toBeInTheDocument();
    expect(await screen.findByText('Đã lưu hồ sơ CB100 — Lê Thị Hoa')).toBeInTheDocument();
  });

  it('409 Mã CBVC đã tồn tại hiện ngay dưới ô Mã CBVC', async () => {
    mockApi(base({ 'POST /employees': errorResponse(409, 'STAFF_CODE_DUPLICATE', 'Mã CBVC đã tồn tại', { staffCode: 'Mã CBVC đã tồn tại' }) }));
    const user = userEvent.setup();
    renderApp('/employees/new');
    await screen.findByRole('button', { name: 'Lưu' });
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    const input = screen.getByLabelText(/^Mã CBVC/);
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    expect(document.getElementById(`${input.id}-error`)).toHaveTextContent('Mã CBVC đã tồn tại');
  });

  it('400 theo trường khác tab (CCCD) báo lỗi và mở tab chứa lỗi', async () => {
    mockApi(base({ 'POST /employees': errorResponse(409, 'ID_NUMBER_DUPLICATE', 'Số CCCD/CMND đã thuộc hồ sơ khác', { idNumber: 'Số CCCD/CMND đã thuộc hồ sơ khác' }) }));
    const user = userEvent.setup();
    renderApp('/employees/new');
    await screen.findByRole('button', { name: 'Lưu' });
    await fillRequired(user);
    await user.click(screen.getByRole('tab', { name: 'Thông tin 2' }));
    await user.type(screen.getByLabelText(/^Số CCCD/), '012345678901');
    await user.click(screen.getByRole('tab', { name: 'Thông tin 1' }));
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByRole('tab', { name: /Thông tin 2.*có lỗi/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('tab', { name: /Thông tin 2/ })).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByLabelText(/^Số CCCD/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('kiểm tra phía client: dưới 18 tuổi, email, điện thoại', async () => {
    const { calls } = mockApi(base());
    const user = userEvent.setup();
    renderApp('/employees/new');
    await screen.findByRole('button', { name: 'Lưu' });
    await fillRequired(user);
    await user.clear(screen.getByLabelText(/^Ngày sinh/));
    const year = new Date().getFullYear() - 5;
    await user.type(screen.getByLabelText(/^Ngày sinh/), `0101${year}`);
    await user.click(screen.getByRole('tab', { name: 'Thông tin 2' }));
    await user.type(screen.getByLabelText(/^Email/), 'abc');
    await user.type(screen.getByLabelText(/^Điện thoại/), '123');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect((await screen.findAllByText('Nhân sự phải đủ 18 tuổi')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Email không hợp lệ').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Điện thoại phải gồm 10 số và bắt đầu bằng 0').length).toBeGreaterThan(0);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('tab chức năng bị vô hiệu hóa khi tạo mới, có chú thích', async () => {
    mockApi(base());
    renderApp('/employees/new');
    const fnTab = await screen.findByRole('tab', { name: 'Khen thưởng' });
    expect(fnTab).toHaveAttribute('aria-disabled', 'true');
    expect(fnTab).toHaveAttribute('title', 'Lưu hồ sơ trước khi thêm dữ liệu này.');
    await userEvent.setup().click(fnTab);
    expect(await screen.findByText(/rồi bấm Lưu\. Sau khi lưu, tab này sẽ mở/)).toBeInTheDocument();
    expect(fnTab).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('Lưu hồ sơ rồi mới thêm ảnh')).toBeInTheDocument();
  });
});

describe('sửa hồ sơ', () => {
  const employee = detail({ phone: '0912345678', version: 3 });

  it('USER: Mã CBVC chỉ đọc, không có nút Đổi mã', async () => {
    mockApi(base({ 'GET /auth/me': jsonResponse(200, { user: normalUser }), 'GET /employees/1': jsonResponse(200, employee) }));
    renderApp('/employees/1/edit');
    const input = await screen.findByLabelText(/^Mã CBVC/);
    expect(input).toHaveAttribute('readonly');
    expect(input).toHaveValue('CB001');
    expect(screen.queryByRole('button', { name: 'Đổi mã' })).not.toBeInTheDocument();
    expect(screen.getByText('Chỉ quản trị viên được đổi Mã CBVC.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xóa hồ sơ/ })).not.toBeInTheDocument();
  });

  it('chỉ gửi trường đã đổi + version; không gửi staffCode; xóa trắng gửi null', async () => {
    const saved = detail({ phone: null, alias: 'Ánh', version: 4 });
    const { calls } = mockApi(base({ 'GET /employees/1': jsonResponse(200, employee), 'PATCH /employees/1': jsonResponse(200, saved) }));
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: 'Thông tin 2' }));
    await user.clear(screen.getByLabelText(/^Điện thoại/));
    await user.click(screen.getByRole('tab', { name: 'Thông tin 1' }));
    await user.type(screen.getByLabelText(/^Bí danh/), 'Ánh');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã lưu hồ sơ CB001 — Nguyễn Thị Ánh')).toBeInTheDocument();
    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch?.body).toEqual({ phone: null, alias: 'Ánh', version: 3 });
  });

  it('không có thay đổi: không gọi PATCH, báo "Không có thay đổi để lưu."', async () => {
    const { calls } = mockApi(base({ 'GET /employees/1': jsonResponse(200, employee) }));
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Không có thay đổi để lưu.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('Ctrl+S lưu hồ sơ', async () => {
    const { calls } = mockApi(base({ 'GET /employees/1': jsonResponse(200, employee), 'PATCH /employees/1': jsonResponse(200, detail({ alias: 'X', version: 4 })) }));
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.type(await screen.findByLabelText(/^Bí danh/), 'X');
    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  });

  it('409 version: hộp thoại xung đột; Tải lại hồ sơ nạp bản mới vào form', async () => {
    let fresh = false;
    const { calls } = mockApi(
      base({
        'GET /employees/1': () => jsonResponse(200, fresh ? detail({ fullName: 'Tên Mới', version: 5 }) : employee),
        'PATCH /employees/1': errorResponse(409, 'VERSION_CONFLICT', 'Hồ sơ đã được người khác cập nhật, vui lòng tải lại'),
      }),
    );
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.type(await screen.findByLabelText(/^Bí danh/), 'X');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Hồ sơ đã được người khác cập nhật' });
    fresh = true;
    await user.click(within(dialog).getByRole('button', { name: 'Tải lại hồ sơ' }));
    await waitFor(() => expect(screen.getByLabelText(/^Họ tên/)).toHaveValue('Tên Mới'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'GET' && c.path === '/employees/1').length).toBeGreaterThan(1);
  });

  it('409 version: Giữ nội dung đang nhập đóng hộp mà không mất dữ liệu', async () => {
    mockApi(base({ 'GET /employees/1': jsonResponse(200, employee), 'PATCH /employees/1': errorResponse(409, 'VERSION_CONFLICT', 'xung đột') }));
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.type(await screen.findByLabelText(/^Bí danh/), 'Giữ');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await user.click(await screen.findByRole('button', { name: 'Giữ nội dung đang nhập' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Bí danh/)).toHaveValue('Giữ');
  });

  it('ADMIN đổi mã qua hộp xác nhận: PATCH {staffCode, version}; lỗi 409 hiện trong hộp', async () => {
    let attempt = 0;
    const { calls } = mockApi(
      base({
        'GET /employees/1': jsonResponse(200, employee),
        'PATCH /employees/1': () => {
          attempt += 1;
          return attempt === 1
            ? errorResponse(409, 'STAFF_CODE_DUPLICATE', 'Mã CBVC đã tồn tại', { staffCode: 'Mã CBVC đã tồn tại' })
            : jsonResponse(200, detail({ staffCode: 'CB100', version: 4 }));
        },
      }),
    );
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('button', { name: 'Đổi mã' }));
    const dialog = await screen.findByRole('dialog', { name: 'Đổi Mã CBVC' });
    expect(dialog).toHaveTextContent('không được cấp lại');
    await user.type(within(dialog).getByLabelText(/^Mã CBVC mới/), 'cb002');
    await user.click(within(dialog).getByRole('button', { name: 'Đổi mã' }));
    expect(await within(dialog).findByText('Mã CBVC đã tồn tại')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText(/^Mã CBVC mới/));
    await user.type(within(dialog).getByLabelText(/^Mã CBVC mới/), 'cb100');
    await user.click(within(dialog).getByRole('button', { name: 'Đổi mã' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Đổi Mã CBVC' })).not.toBeInTheDocument());
    expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([
      { staffCode: 'CB002', version: 3 },
      { staffCode: 'CB100', version: 3 },
    ]);
    expect(screen.getByLabelText(/^Mã CBVC/)).toHaveValue('CB100');
  });

  it('id lạ hoặc đã xóa → trang không tìm thấy hồ sơ', async () => {
    mockApi(base({ 'GET /employees/99': errorResponse(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ hoặc hồ sơ đã bị xóa') }));
    renderApp('/employees/99/edit');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy hồ sơ' })).toBeInTheDocument();
  });

  it('lỗi mạng khi tải hiện khối lỗi + Thử lại', async () => {
    mockApi(base({ 'GET /employees/1': errorResponse(500, 'INTERNAL', 'Lỗi') }));
    renderApp('/employees/1/edit');
    expect(await screen.findByText('Không tải được hồ sơ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('cảnh báo rời trang khi có thay đổi chưa lưu: Ở lại / Rời trang', async () => {
    mockApi(base({ 'GET /employees/1': jsonResponse(200, employee) }));
    const user = userEvent.setup();
    const { router } = renderApp('/employees/1/edit');
    await user.type(await screen.findByLabelText(/^Bí danh/), 'X');
    await user.click(screen.getByRole('link', { name: /Danh sách$/ }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Bạn có thay đổi chưa lưu' });
    await user.click(within(dialog).getByRole('button', { name: 'Ở lại' }));
    expect(router.state.location.pathname).toBe('/employees/1/edit');

    await user.click(screen.getByRole('link', { name: /Danh sách$/ }));
    await user.click(await screen.findByRole('button', { name: 'Rời trang' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/employees'));
  });

  it('không có thay đổi thì rời trang không bị hỏi', async () => {
    mockApi(base({ 'GET /employees/1': jsonResponse(200, employee), 'GET /employees': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 50 }) }));
    const user = userEvent.setup();
    const { router } = renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('link', { name: /Danh sách$/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/employees'));
  });
});

describe('đường dẫn sâu theo tab', () => {
  it('?tab=fn-<id> mở đúng tab chức năng (không cần mã chức năng); tab lạ ở lại Thông tin 1', async () => {
    mockApi(base({ 'GET /employees/1': jsonResponse(200, detail()), 'GET /employees/1/records': jsonResponse(200, { data: [] }) }));
    const first = renderApp('/employees/1/edit?tab=fn-1');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Khen thưởng' })).toHaveAttribute('aria-selected', 'true'));
    first.unmount();

    renderApp('/employees/1/edit?tab=fn-999');
    await screen.findByRole('tab', { name: 'Khen thưởng' });
    expect(screen.getByRole('tab', { name: 'Thông tin 1' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('ảnh đại diện', () => {
  const setup = () => {
    const createUrl = vi.fn(() => 'blob:preview');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    return mockApi(base({ 'GET /employees/1': jsonResponse(200, detail()), 'PUT /employees/1/photo': jsonResponse(200, { photoFileId: 7, photoUrl: '/api/employees/1/photo' }) }));
  };

  it('ảnh hợp lệ: xem trước ngay và gửi multipart `file`', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    const file = new File(['abc'], 'anh.png', { type: 'image/png' });
    await user.upload(await screen.findByLabelText('Chọn ảnh đại diện'), file);

    expect(await screen.findByRole('img', { name: 'Ảnh đại diện của Nguyễn Thị Ánh' })).toHaveAttribute('src', 'blob:preview');
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT');
    expect((put?.body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('sai loại hoặc > 2 MB: báo lỗi, không gọi API', async () => {
    const { calls } = setup();
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/employees/1/edit');
    const input = await screen.findByLabelText('Chọn ảnh đại diện');
    await user.upload(input, new File(['x'], 'a.gif', { type: 'image/gif' }));
    expect(await screen.findByText('Ảnh phải là JPG hoặc PNG, tối đa 2 MB')).toBeInTheDocument();
    await user.upload(input, new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' }));
    expect(screen.getByText('Ảnh phải là JPG hoặc PNG, tối đa 2 MB')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });
});

describe('tra cứu theo Mã CBVC', () => {
  it('/employees/code/:staffCode chuyển tới hồ sơ', async () => {
    const { calls } = mockApi(base({ 'GET /employees/by-code/CB001': jsonResponse(200, detail()), 'GET /employees': jsonResponse(200, { data: [], total: 0 }) }));
    const { router } = renderApp('/employees/code/cb001');
    await waitFor(() => expect(router.state.location.pathname).toBe('/employees/1'));
    expect(calls.some((c) => c.path === '/employees/by-code/CB001')).toBe(true);
  });

  it('404 hiện trang lỗi riêng với gợi ý và nút về danh sách kèm ?q=', async () => {
    mockApi(base({ 'GET /employees/by-code/ZZ9': errorResponse(404, 'NOT_FOUND', 'Không có hồ sơ nào mang Mã CBVC này') }));
    renderApp('/employees/code/zz9');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy hồ sơ' })).toBeInTheDocument();
    expect(screen.getByText(/Kiểm tra lại mã hoặc tìm theo họ tên/)).toHaveTextContent('ZZ9');
    expect(screen.getByRole('link', { name: 'Về danh sách' })).toHaveAttribute('href', '/employees?q=ZZ9');
  });

  it('mã dài hơn 20 ký tự báo ngay, không gọi API', async () => {
    const { calls } = mockApi(base());
    renderApp(`/employees/code/${'A'.repeat(21)}`);
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy hồ sơ' })).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/employees/by-code'))).toBe(false);
  });

  it('ô "Mở theo Mã CBVC" trên thanh trên chuyển tới trang tra mã rồi tới hồ sơ', async () => {
    mockApi(base({ 'GET /employees': jsonResponse(200, { data: [], total: 0 }), 'GET /employees/by-code/CB001': jsonResponse(200, detail()) }));
    const user = userEvent.setup();
    const { router } = renderApp('/employees');
    await user.type(await screen.findByLabelText('Mở hồ sơ theo Mã CBVC'), 'cb001{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/employees/1'));
  });
});
