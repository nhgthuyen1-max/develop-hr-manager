import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CriterionKey, CriterionResult, CriterionStatus, ReviewPerson, ReviewResult } from '../../api/appointment';
import type { StandardGroup } from '../../api/positionStandards';
import { layoutHandlers } from '../../test/fixtures';
import { adminUser, errorResponse, jsonResponse, mockApi, normalUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];

const lookup = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, sortOrder: id, isActive: true, deleted: false, rankLevel: null, isSystem: false, ...extra,
});
const positions = [
  lookup(1, 'KHONG', 'Không', { isSystem: true }),
  lookup(2, 'PTK', 'Phó trưởng khoa', { rankLevel: 2 }),
  lookup(3, 'TK', 'Trưởng khoa', { rankLevel: 3 }),
];

const LABELS: Record<CriterionKey, string> = { PRO: 'Trình độ chuyên môn', POLITICAL: 'Lý luận chính trị', MGMT_CERT: 'Chứng chỉ quản lý', EXPERIENCE: 'Kinh nghiệm cấp liền kề' };
const criteria = (overrides: Partial<Record<CriterionKey, [CriterionStatus, string | null, string[]?]>> = {}): CriterionResult[] =>
  (Object.keys(LABELS) as CriterionKey[]).map((key) => {
    const [status, reason, warnings] = overrides[key] ?? (['PASS', null] as [CriterionStatus, null]);
    return { key, label: LABELS[key], status, reason, warnings: warnings ?? [] };
  });

const person = (id: number, code: string, name: string, extra: Partial<ReviewPerson> = {}): ReviewPerson => ({
  employeeId: id, staffCode: code, fullName: name, employeeStatus: 'WORKING', departmentId: 1, departmentName: 'Khoa Nội',
  entries: [{ id: id * 10, slot: 1, positionId: 3, positionName: 'Trưởng khoa', departmentId: 1, departmentName: 'Khoa Nội', termStartYear: 2099, termEndYear: 2100, decisionNo: '123/QĐ' }],
  overall: 'QUALIFIED', criteria: criteria(), ...extra,
});

const standard: StandardGroup = {
  id: 30, isDefault: true, name: 'Các khoa/phòng còn lại', departments: [], proOptions: [{ minItemId: 71, majorItemIds: [] }], minPoliticalItemId: null,
  certAnyItemIds: [80, 81], certAllItemIds: [82], requireLowerExperience: true, minLowerYears: 2, note: null, configured: true, version: 1, updatedAt: null,
};

const review = (extra: Partial<ReviewResult> = {}): ReviewResult => ({
  position: { id: 3, code: 'TK', name: 'Trưởng khoa', rankLevel: 3 },
  department: { id: 1, name: 'Khoa Nội' },
  standard, standardConfigured: true,
  qualified: {
    sameDepartment: [person(1, 'CB001', 'Nguyễn Thị Ánh', { criteria: criteria({ EXPERIENCE: ['PASS', null, ['Chỉ có 1 dòng không ngày kết thúc']], MGMT_CERT: ['NOT_REQUIRED', null] }) }), person(2, 'CB002', 'Lê Văn B', { employeeStatus: 'LEFT' })],
    equivalentElsewhere: [person(3, 'CB003', 'Trần C', { departmentId: 2, departmentName: 'Khoa Ngoại' })],
  },
  notQualified: [
    person(4, 'CB004', 'Phạm D', { overall: 'NOT_QUALIFIED', criteria: criteria({ PRO: ['FAIL', 'Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học'] }) }),
    person(5, 'CB005', 'Hoàng E', { overall: 'INSUFFICIENT_DATA', criteria: criteria({ EXPERIENCE: ['NO_DATA', '2 dòng Quá trình công tác chưa chọn chức vụ'] }) }),
  ],
  warnings: { pendingRows: 3, invalidRows: 0 },
  ...extra,
});

const setup = (extra: Handlers = {}, user: { role: 'ADMIN' | 'USER' } = adminUser) =>
  mockApi({
    ...layoutHandlers(),
    'GET /auth/me': jsonResponse(200, { user }),
    'GET /planning/work-history/pending': errorResponse(409, 'CONFLICT', 'x'),
    'GET /lookups/POSITION': jsonResponse(200, { data: positions, total: 3 }),
    'GET /departments': jsonResponse(200, { data: [{ ...lookup(1, 'KN', 'Khoa Nội'), unitId: 1 }, { ...lookup(2, 'KNG', 'Khoa Ngoại'), unitId: 1 }], total: 2 }),
    'GET /units': jsonResponse(200, { data: [lookup(1, 'BVA', 'BV A')], total: 1 }),
    'GET /functions': jsonResponse(200, { data: [{ id: 1, code: 'x', name: 'x', description: null, sortOrder: 1, isActive: true, catalogs: [], fields: [{ id: 10, functionId: 1, key: 'td', label: 'Trình độ', type: 'lookup', required: false, sortOrder: 1, filterable: false, showInList: true, options: { lookupType: 'TRINH_DO' } }] }] }),
    'GET /planning/criteria-sources': jsonResponse(200, { data: ['PRO', 'POLITICAL'].map((criterion) => ({ criterion, functionId: 1, fieldId: 10, ranks: [], fieldMap: null, updatedAt: null })) }),
    'GET /lookups/TRINH_DO': jsonResponse(200, { data: [lookup(71, 'DH', 'Đại học'), lookup(90, 'THS', 'Thạc sĩ'), lookup(91, 'CKII', 'CKII')], total: 3 }),
    'GET /position-standards/cert-source': jsonResponse(200, { functionId: 2, fieldId: 20, items: [lookup(80, 'A', 'QLNN CV'), lookup(81, 'B', 'QL BV'), lookup(82, 'C', 'QL Dược')] }),
    'GET /position-standards/major-source': jsonResponse(200, { status: 'OK', functionId: 1, functionName: 'x', fieldId: 11, catalogId: 5, items: [lookup(92, 'QLBV', 'QLBV'), lookup(93, 'YTCC', 'YTCC'), lookup(94, 'NK', 'Nội khoa')] }),
    'GET /appointment/review': jsonResponse(200, review()),
    ...extra,
  });

const URL_OK = '/appointment/review?positionId=3&departmentId=1';

describe('trang Rà soát', () => {
  it('chưa chạy: hướng dẫn; bấm Rà soát khi thiếu chọn báo lỗi dưới ô và không gọi API', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/appointment/review');
    expect(await screen.findByText('Chọn chức vụ và khoa/phòng rồi bấm Rà soát')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rà soát' }));
    expect(await screen.findByText('Chọn chức vụ')).toBeInTheDocument();
    expect(screen.getByText('Chọn khoa/phòng')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/appointment/review')).toBe(false);
    expect(screen.getByRole('button', { name: 'Xuất Excel' })).toBeDisabled();
  });

  it('URL có đủ 2 id: tự rà soát, gửi đúng tham số; tab Đạt hiện 2 nhóm kèm số lượng', async () => {
    const { calls } = setup();
    renderApp(`${URL_OK}&includeExpired=1`);
    expect(await screen.findByRole('heading', { name: 'Kết quả cho: Trưởng khoa (cấp 3) tại Khoa Nội' })).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/appointment/review')?.query).toEqual({ positionId: '3', departmentId: '1', includeExpired: 'true' });
    expect(screen.getByRole('tab', { name: 'Đạt tiêu chuẩn (3)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Chưa đạt tiêu chuẩn (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Quy hoạch chức vụ này tại chính khoa\/phòng \(2\)/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /cấp tương đương tại khoa\/phòng khác \(1\)/ })).toBeInTheDocument();
    const same = screen.getByRole('table', { name: 'Quy hoạch tại chính khoa/phòng' });
    expect(within(same).getByRole('link', { name: 'CB001' })).toHaveAttribute('href', '/employees/code/CB001');
    expect(within(same).getByText('Đã nghỉ việc')).toBeInTheDocument();
    expect(within(same).getAllByText(/Trưởng khoa · Khoa Nội · 2099–2100 · QĐ 123\/QĐ/).length).toBe(2);
    expect(within(same).getAllByText('Còn hiệu lực').length).toBeGreaterThan(0);
    expect(screen.getByRole('table', { name: 'Quy hoạch cấp tương đương ở nơi khác' })).toBeInTheDocument();
  });

  it('tiêu chuẩn áp dụng: mục đã ẩn của danh mục nguồn vẫn hiện tên kèm "(đã ẩn)"', async () => {
    setup({ 'GET /lookups/TRINH_DO': jsonResponse(200, { data: [lookup(71, 'DH', 'Đại học', { isActive: false })], total: 1 }) });
    const user = userEvent.setup();
    renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByText('Tiêu chuẩn áp dụng'));
    expect(await screen.findByText('Trình độ chuyên môn: tối thiểu Đại học (đã ẩn)')).toBeInTheDocument();
  });

  it('tab Đạt: icon tiêu chí có chữ ẩn và cảnh báo; tiêu chuẩn áp dụng tra tên mục', async () => {
    setup();
    const user = userEvent.setup();
    renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    const same = screen.getByRole('table', { name: 'Quy hoạch tại chính khoa/phòng' });
    const rowOne = within(same).getAllByRole('row')[1];
    expect(within(rowOne).getByText(/Kinh nghiệm cấp liền kề: Có cảnh báo/)).toBeInTheDocument();
    expect(within(rowOne).getByText(/Chứng chỉ quản lý: Không yêu cầu/)).toBeInTheDocument();
    await user.click(screen.getByText('Tiêu chuẩn áp dụng'));
    expect(screen.getByText('Trình độ chuyên môn: tối thiểu Đại học')).toBeInTheDocument();
    expect(screen.getByText('Lý luận chính trị: Không yêu cầu')).toBeInTheDocument();
    expect(screen.getByText('Chứng chỉ quản lý: 1 trong: QLNN CV, QL BV; phải có: QL Dược')).toBeInTheDocument();
    expect(screen.getByText('Kinh nghiệm cấp liền kề: tối thiểu 2 năm giữ chức vụ cấp ≥ 2')).toBeInTheDocument();
  });

  it('tiêu chuẩn áp dụng: nhóm tự đặt, 2 phương án nối "hoặc" kèm chuyên ngành; ADMIN có link Sửa tiêu chuẩn tới đúng nhóm; USER không thấy', async () => {
    const group: StandardGroup = {
      ...standard, id: 55, isDefault: false, name: 'Khối Cận lâm sàng',
      proOptions: [{ minItemId: 90, majorItemIds: [92, 93] }, { minItemId: 91, majorItemIds: [94] }],
    };
    setup({ 'GET /appointment/review': jsonResponse(200, review({ standard: group })) });
    const user = userEvent.setup();
    const first = renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByText('Tiêu chuẩn áp dụng'));
    expect(screen.getByText('Nhóm tiêu chuẩn: Khối Cận lâm sàng')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sửa tiêu chuẩn' })).toHaveAttribute('href', '/admin/position-standards?positionId=3&groupId=55');
    expect(screen.getByText('Trình độ chuyên môn: tối thiểu Thạc sĩ (chuyên ngành: QLBV, YTCC) hoặc tối thiểu CKII (chuyên ngành: Nội khoa)')).toBeInTheDocument();
    first.unmount();
    setup({ 'GET /appointment/review': jsonResponse(200, review({ standard: group })) }, normalUser);
    renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByText('Tiêu chuẩn áp dụng'));
    expect(screen.getByText('Nhóm tiêu chuẩn: Khối Cận lâm sàng')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sửa tiêu chuẩn' })).not.toBeInTheDocument();
  });

  it('nhóm mặc định hiện tên mặc định, link sửa dùng groupId=default; chưa khai báo hiện "chưa khai báo"; cảnh báo PA hiện kèm nhãn "Lưu ý:"', async () => {
    setup({
      'GET /appointment/review': jsonResponse(200, review({
        notQualified: [person(4, 'CB004', 'Phạm D', { overall: 'NOT_QUALIFIED', criteria: criteria({ PRO: ['FAIL', 'PA1: …', ['PA2: Thạc sĩ chưa nhập chuyên ngành']] }) })],
      })),
    });
    const user = userEvent.setup();
    const first = renderApp(`${URL_OK}&tab=notqualified`);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    expect(screen.getByText('Lưu ý:')).toBeInTheDocument();
    expect(screen.getByText('PA2: Thạc sĩ chưa nhập chuyên ngành')).toBeInTheDocument();
    await user.click(screen.getByText('Tiêu chuẩn áp dụng'));
    expect(screen.getByText('Nhóm tiêu chuẩn: Các khoa/phòng còn lại')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sửa tiêu chuẩn' })).toHaveAttribute('href', '/admin/position-standards?positionId=3&groupId=default');
    first.unmount();
    setup({ 'GET /appointment/review': jsonResponse(200, review({ standardConfigured: false, standard: { ...standard, id: null, configured: false, proOptions: [] } })) });
    renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByText('Tiêu chuẩn áp dụng'));
    expect(screen.getByText('Nhóm tiêu chuẩn: chưa khai báo')).toBeInTheDocument();
    expect(screen.getByText('Trình độ chuyên môn: Không yêu cầu')).toBeInTheDocument();
  });

  it('tab Chưa đạt: kết luận, lý do từng tiêu chí, liên kết Chuẩn hóa, lọc nhanh theo kết luận; tab lưu trên URL', async () => {
    setup();
    const user = userEvent.setup();
    const { router } = renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByRole('tab', { name: /Chưa đạt tiêu chuẩn/ }));
    expect(router.state.location.search).toContain('tab=notqualified');
    const table = screen.getByRole('table', { name: 'Chưa đạt tiêu chuẩn' });
    expect(within(table).getByText('Chưa đạt')).toBeInTheDocument();
    expect(within(table).getByText('Chưa đủ dữ liệu')).toBeInTheDocument();
    expect(within(table).getByText('Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học')).toBeInTheDocument();
    expect(within(table).getByText('Không đạt')).toBeInTheDocument();
    expect(within(table).getByText('Thiếu dữ liệu')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Chuẩn hóa →' })).toHaveAttribute('href', '/planning/pending');
    await user.click(screen.getByRole('radio', { name: /Chưa đủ dữ liệu \(1\)/ }));
    expect(within(screen.getByRole('table', { name: 'Chưa đạt tiêu chuẩn' })).queryByText('CB004')).not.toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Chưa đạt tiêu chuẩn' })).getByText('CB005')).toBeInTheDocument();
  });

  it('ô lọc theo Mã/Họ tên lọc phía client (không dấu)', async () => {
    setup();
    const user = userEvent.setup();
    renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.type(screen.getByRole('textbox', { name: 'Lọc theo Mã/Họ tên' }), 'anh');
    const same = screen.getByRole('table', { name: 'Quy hoạch tại chính khoa/phòng' });
    expect(within(same).getByText('CB001')).toBeInTheDocument();
    expect(within(same).queryByText('CB002')).not.toBeInTheDocument();
  });

  it('banner dòng chờ có liên kết sang Chuẩn hóa; chưa khai báo tiêu chuẩn: ADMIN có liên kết, USER có hướng dẫn', async () => {
    setup({ 'GET /appointment/review': jsonResponse(200, review({ standardConfigured: false, warnings: { pendingRows: 3, invalidRows: 2 } })) });
    const first = renderApp(URL_OK);
    expect(await screen.findByText(/3 dòng Quá trình công tác chưa chọn chức vụ nên chưa được tính vào kinh nghiệm/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chuẩn hóa chức vụ cũ' })).toHaveAttribute('href', '/planning/pending');
    expect(screen.getByText(/2 dòng Quá trình công tác sai hoặc thiếu ngày nên bị bỏ qua/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Khai báo tiêu chuẩn' })).toHaveAttribute('href', '/admin/position-standards?positionId=3');
    first.unmount();
    setup({ 'GET /appointment/review': jsonResponse(200, review({ standardConfigured: false })) }, normalUser);
    renderApp(URL_OK);
    expect(await screen.findByText(/Hãy nhờ quản trị viên khai báo tiêu chuẩn/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Khai báo tiêu chuẩn' })).not.toBeInTheDocument();
  });

  it('đổi tùy chọn sau khi có kết quả: không tự chạy lại, hiện gợi ý; Rà soát gửi lại với tham số mới', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByRole('checkbox', { name: /đã nghỉ việc/ }));
    expect(screen.getByText('Tùy chọn đã đổi — bấm Rà soát để cập nhật.')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/appointment/review')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Rà soát' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/appointment/review')).toHaveLength(2));
    expect(calls.filter((c) => c.path === '/appointment/review')[1].query.includeLeft).toBe('true');
  });

  it('chọn bằng form rồi Rà soát: ghi tham số lên URL', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    const { router } = renderApp('/appointment/review');
    await user.click(await screen.findByRole('combobox', { name: /Chức vụ/ }));
    await user.click(await screen.findByRole('option', { name: /Trưởng khoa/ }));
    expect(screen.getByText('Cấp liền kề thấp hơn: cấp 2')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: /Khoa\/phòng/ }));
    await user.click(await screen.findByRole('option', { name: /Khoa Nội/ }));
    await user.click(screen.getByRole('button', { name: 'Rà soát' }));
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    expect(router.state.location.search).toContain('positionId=3');
    expect(router.state.location.search).toContain('departmentId=1');
    expect(calls.find((c) => c.path === '/appointment/review')?.query).toEqual({ positionId: '3', departmentId: '1' });
  });

  it('không ai quy hoạch: trạng thái rỗng với liên kết Thêm quy hoạch', async () => {
    setup({ 'GET /appointment/review': jsonResponse(200, review({ qualified: { sameDepartment: [], equivalentElsewhere: [] }, notQualified: [] })) });
    renderApp(URL_OK);
    expect(await screen.findByText(/Chưa có ai quy hoạch chức vụ này tại khoa\/phòng này/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Thêm quy hoạch' })).toHaveAttribute('href', '/planning');
  });

  it('tab Chưa đạt rỗng: "Không có ai chưa đạt tiêu chuẩn."; nhóm Đạt rỗng: "Không có nhân sự."', async () => {
    setup({ 'GET /appointment/review': jsonResponse(200, review({ qualified: { sameDepartment: [person(1, 'CB001', 'A')], equivalentElsewhere: [] }, notQualified: [] })) });
    const user = userEvent.setup();
    renderApp(URL_OK);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    expect(screen.getByText('Không có nhân sự.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Chưa đạt tiêu chuẩn/ }));
    expect(screen.getByText('Không có ai chưa đạt tiêu chuẩn.')).toBeInTheDocument();
  });

  it('lỗi: 409 POSITION_NO_RANK, 404, lỗi chung có Thử lại', async () => {
    setup({ 'GET /appointment/review': errorResponse(409, 'POSITION_NO_RANK', 'Chức vụ chưa có cấp bậc') });
    const a = renderApp(URL_OK);
    expect(await screen.findByText(/Chức vụ này chưa có cấp bậc nên không rà soát được/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đặt cấp bậc ở Danh mục' })).toHaveAttribute('href', '/admin/catalogs?c=POSITION');
    a.unmount();
    setup({ 'GET /appointment/review': errorResponse(404, 'NOT_FOUND', 'Không tìm thấy khoa/phòng') });
    const b = renderApp(URL_OK);
    expect(await screen.findByText('Chức vụ hoặc khoa/phòng không còn tồn tại. Hãy chọn lại.')).toBeInTheDocument();
    b.unmount();
    let fail = true;
    setup({ 'GET /appointment/review': () => (fail ? errorResponse(500, 'INTERNAL', 'Lỗi') : jsonResponse(200, review())) });
    const user = userEvent.setup();
    renderApp(URL_OK);
    expect(await screen.findByText('Không rà soát được')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: /Kết quả cho/ })).toBeInTheDocument();
  });

  it('Xuất Excel: gọi export cùng tham số, lưu tệp theo tên header và báo toast', async () => {
    const createUrl = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { calls } = setup({
      'GET /appointment/review/export': new Response('xlsx', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="ra-soat-TK-KN-20261204.xlsx"' } }),
    });
    const user = userEvent.setup();
    renderApp(`${URL_OK}&includeLeft=1`);
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    expect(await screen.findByText('Đã xuất ra-soat-TK-KN-20261204.xlsx')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/appointment/review/export')?.query).toEqual({ positionId: '3', departmentId: '1', includeLeft: 'true' });
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });
});
