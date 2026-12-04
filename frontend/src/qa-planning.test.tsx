import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CriterionKey, CriterionResult, ReviewPerson, ReviewResult } from './api/appointment';
import type { FunctionDefinition } from './api/functions';
import type { LibraryItem } from './api/library';
import type { PendingGroup } from './api/planning';
import type { PlanningEntry } from './api/planning';
import type { PositionStandard, StandardGroup } from './api/positionStandards';
import { validateLibraryFile } from './api/library';
import { validateYearRange } from './components/ui/YearRangeInput';
import { detail, layoutHandlers, referenceHandlers, ref } from './test/fixtures';
import { adminUser, errorResponse, jsonResponse, mockApi, normalUser } from './test/mockApi';
import { renderApp } from './test/renderApp';

/**
 * QA (tester) cho frontend Quy hoạch – Bổ nhiệm (QH-F01..F10).
 * Nhóm "hồi quy lỗi đã sửa": các lỗi QH-F-L1, QH-F-L2 (xem docs/REVIEW.md, mục QH-F) đã sửa.
 */
afterEach(() => vi.unstubAllGlobals());

type Handlers = Parameters<typeof mockApi>[0];
const axeOptions = { rules: { 'color-contrast': { enabled: false } } };

const lookup = (id: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, sortOrder: id, isActive: true, deleted: false, rankLevel: null, isSystem: false, ...extra,
});
const pageOf = <T,>(data: T[], total = data.length) => jsonResponse(200, { data, total, page: 1, pageSize: 50 });
const conflict = errorResponse(409, 'CONFLICT', 'Chưa chuyển đổi');

/* ------------------------------------------------------------------ biên đầu vào (hàm thuần) */

describe('QA: biên nhiệm kỳ quy hoạch (khớp backend: 2000–2100, ≤ 10 năm)', () => {
  it.each([
    ['2025', '2035', {}],
    ['2025', '2036', { end: 'Nhiệm kỳ quy hoạch tối đa 10 năm' }],
    ['2025', '2024', { end: 'Năm kết thúc phải từ năm bắt đầu trở đi' }],
    ['2000', '2000', {}],
    ['2100', '2100', {}],
    ['1999', '2005', { start: 'Năm từ 2000 đến 2100' }],
    ['2095', '2101', { end: 'Năm từ 2000 đến 2100' }],
    ['', '', { start: 'Nhập năm bắt đầu', end: 'Nhập năm kết thúc' }],
    ['abcd', '2030', { start: 'Năm từ 2000 đến 2100' }],
    ['-2025', '2030', { start: 'Năm từ 2000 đến 2100' }],
    ['20255', '2030', { start: 'Năm từ 2000 đến 2100' }],
    ['2025.5', '2030', { start: 'Năm từ 2000 đến 2100' }],
  ])('%s – %s', (start, end, expected) => {
    expect(validateYearRange(start, end)).toEqual(expected);
  });
});

describe('QA: biên tệp thư viện (đuôi, rỗng, 10 MB)', () => {
  const MB10 = 10 * 1024 * 1024;
  it.each([
    [{ name: 'qd.pdf', size: 1 }, null],
    [{ name: 'QD.PDF', size: 1 }, null],
    [{ name: 'qd.pdf', size: MB10 }, null],
    [{ name: 'qd.pdf', size: MB10 + 1 }, 'Tệp vượt quá 10 MB'],
    [{ name: 'qd.pdf', size: 0 }, 'Tệp rỗng'],
    [{ name: 'qd.exe', size: 5 }, 'Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG'],
    [{ name: 'qd.pdf.exe', size: 5 }, 'Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG'],
    [{ name: 'khongcoduoi', size: 5 }, 'Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG'],
    [{ name: 'qd.', size: 5 }, 'Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG'],
    [{ name: 'a.svg', size: 5 }, 'Chỉ nhận tệp PDF, DOC, DOCX, XLS, XLSX, JPG, PNG'],
  ])('%j', (file, expected) => {
    expect(validateLibraryFile(file)).toBe(expected);
  });
});

/* ------------------------------------------------------------------ trợ năng (axe) cho các trang mới */

const LABELS: Record<CriterionKey, string> = { PRO: 'Trình độ chuyên môn', POLITICAL: 'Lý luận chính trị', MGMT_CERT: 'Chứng chỉ quản lý', EXPERIENCE: 'Kinh nghiệm cấp liền kề' };
const criteria = (): CriterionResult[] =>
  (Object.keys(LABELS) as CriterionKey[]).map((key) => ({ key, label: LABELS[key], status: key === 'PRO' ? 'FAIL' : 'PASS', reason: key === 'PRO' ? 'Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học' : null, warnings: [] }));
const person = (id: number, code: string, extra: Partial<ReviewPerson> = {}): ReviewPerson => ({
  employeeId: id, staffCode: code, fullName: `Người ${id}`, employeeStatus: 'WORKING', departmentId: 1, departmentName: 'Khoa Nội',
  entries: [{ id: id * 10, slot: 1, positionId: 3, positionName: 'Trưởng khoa', departmentId: 1, departmentName: 'Khoa Nội', termStartYear: 2099, termEndYear: 2100, decisionNo: null }],
  overall: 'QUALIFIED', criteria: criteria().map((c) => ({ ...c, status: 'PASS' as const, reason: null })), ...extra,
});
const positions = [
  lookup(1, 'KHONG', 'Không', { isSystem: true }),
  lookup(2, 'PTK', 'Phó trưởng khoa', { rankLevel: 2 }),
  lookup(3, 'TK', 'Trưởng khoa', { rankLevel: 3 }),
];
const group: StandardGroup = {
  id: 30, isDefault: true, name: 'Các khoa/phòng còn lại', departments: [], proOptions: [], minPoliticalItemId: null, certAnyItemIds: [], certAllItemIds: [],
  requireLowerExperience: true, minLowerYears: 2, note: null, configured: true, version: 1, updatedAt: null,
};
const standard: PositionStandard = { positionId: 3, code: 'TK', name: 'Trưởng khoa', rankLevel: 3, isActive: true, configured: true, groups: [group] };
const review = (): ReviewResult => ({
  position: { id: 3, code: 'TK', name: 'Trưởng khoa', rankLevel: 3 }, department: { id: 1, name: 'Khoa Nội' }, standard: group, standardConfigured: true,
  qualified: { sameDepartment: [person(1, 'CB001')], equivalentElsewhere: [person(3, 'CB003', { departmentId: 2, departmentName: 'Khoa Ngoại' })] },
  notQualified: [person(4, 'CB004', { overall: 'NOT_QUALIFIED', criteria: criteria() })],
  warnings: { pendingRows: 1, invalidRows: 0 },
});
const departments = [{ ...lookup(1, 'KN', 'Khoa Nội'), unitId: 1 }, { ...lookup(2, 'KNG', 'Khoa Ngoại'), unitId: 1 }];

const base = (extra: Handlers = {}, user: { role: 'ADMIN' | 'USER' } = adminUser): Handlers => ({
  ...layoutHandlers(),
  ...referenceHandlers(),
  'GET /auth/me': jsonResponse(200, { user }),
  'GET /planning/work-history/pending': conflict,
  'GET /lookups/POSITION': jsonResponse(200, { data: positions, total: positions.length }),
  'GET /departments': jsonResponse(200, { data: departments, total: 2 }),
  'GET /units': jsonResponse(200, { data: [lookup(1, 'BVA', 'BV A')], total: 1 }),
  'GET /functions': jsonResponse(200, { data: [] }),
  ...extra,
});

describe('QA: axe trên trang mới (không vi phạm)', () => {
  it('/appointment/review có kết quả đủ 2 tab', async () => {
    mockApi(base({ 'GET /appointment/review': jsonResponse(200, review()) }));
    const { container } = renderApp('/appointment/review?positionId=3&departmentId=1');
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });

  it('/appointment/review tab Chưa đạt', async () => {
    mockApi(base({ 'GET /appointment/review': jsonResponse(200, review()) }));
    const { container } = renderApp('/appointment/review?positionId=3&departmentId=1&tab=notqualified');
    await screen.findByRole('table', { name: 'Chưa đạt tiêu chuẩn' });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });

  it('/planning', async () => {
    const entry: PlanningEntry = {
      id: 10, employeeId: 1, staffCode: 'CB001', employeeName: 'Nguyễn Thị Ánh', employeeStatus: 'WORKING', slot: 1, positionId: 3, positionCode: 'TK',
      positionName: 'Trưởng khoa', rankLevel: 3, departmentId: 1, departmentName: 'Khoa Nội', unitId: 1, termStartYear: 2099, termEndYear: 2100,
      decisionNo: null, libraryFile: null, version: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
    };
    mockApi(base({ 'GET /planning-entries': pageOf([entry]) }));
    const { container } = renderApp('/planning');
    await screen.findByRole('table', { name: 'Danh sách quy hoạch' });
    await screen.findByText('Trưởng khoa');
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });

  it('/library', async () => {
    const file: LibraryItem = { id: 1, name: 'qd.pdf', originalName: 'qd.pdf', displayName: null, mime: 'application/pdf', size: 1000, version: 1, createdAt: '2026-12-04T03:00:00.000Z' };
    mockApi(base({ 'GET /library': pageOf([file]) }));
    const { container } = renderApp('/library');
    await screen.findByText('qd.pdf');
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });

  it('/planning/pending (2 chế độ)', async () => {
    const groups: PendingGroup[] = [{ text: 'Trưởng khoa Nội', sample: ['Trưởng khoa Nội', 'trưởng khoa nội'], rowCount: 12, employeeCount: 9 }];
    mockApi(base({ 'GET /planning/work-history/pending': (call) => (call.query.view === 'row' ? pageOf([]) : pageOf(groups)) }));
    const { container, router } = renderApp('/planning/pending');
    await screen.findByText('Trưởng khoa Nội');
    expect(await axe(container, axeOptions)).toHaveNoViolations();
    await router.navigate('/planning/pending?view=row&text=Tr%C6%B0%E1%BB%9Fng%20khoa%20N%E1%BB%99i');
    await screen.findByText('Không có dòng phù hợp');
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });

  it('/admin/position-standards và /admin/criteria-sources', async () => {
    const std: PositionStandard = { ...standard, configured: false, groups: [{ ...group, id: null, configured: false, version: 0, requireLowerExperience: false, minLowerYears: 0 }] };
    mockApi(base({
      'GET /position-standards': jsonResponse(200, { data: [std] }),
      'GET /position-standards/cert-source': jsonResponse(200, { functionId: null, fieldId: null, items: [] }),
      'GET /position-standards/major-source': jsonResponse(200, { status: 'NO_PRO_SOURCE', functionId: null, functionName: null, fieldId: null, catalogId: null, items: [] }),
      'GET /planning/criteria-sources': jsonResponse(200, { data: ['PRO', 'POLITICAL', 'EXPERIENCE'].map((criterion) => ({ criterion, functionId: null, fieldId: null, ranks: [], fieldMap: null, updatedAt: null })) }),
    }));
    const { container, router } = renderApp('/admin/position-standards');
    await screen.findByRole('form', { name: 'Tiêu chuẩn Trưởng khoa' });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
    await router.navigate('/admin/criteria-sources');
    await screen.findByRole('heading', { name: /Kinh nghiệm giữ chức vụ/ });
    expect(await axe(container, axeOptions)).toHaveNoViolations();
  });
});

/* ------------------------------------------------------------------ phân quyền ADMIN / USER */

describe('QA: phân quyền', () => {
  it('USER vào /admin/position-standards bị chuyển sang trang 403 và không gọi API tiêu chuẩn', async () => {
    const { calls } = mockApi(base({ 'GET /position-standards': jsonResponse(200, { data: [] }) }, normalUser));
    renderApp('/admin/position-standards');
    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/position-standards')).toBe(false);
  });

  it('USER trên /planning/pending: không có "Gán chức vụ…" ở cả hai chế độ; trên /library: không có Đổi tên/Xóa', async () => {
    const group: PendingGroup = { text: 'Phó khoa', sample: ['Phó khoa'], rowCount: 2, employeeCount: 2 };
    const file: LibraryItem = { id: 1, name: 'qd.pdf', originalName: 'qd.pdf', displayName: null, mime: 'application/pdf', size: 1000, version: 1, createdAt: '2026-12-04T03:00:00.000Z' };
    mockApi(base({ 'GET /planning/work-history/pending': pageOf([group]), 'GET /library': pageOf([file]) }, normalUser));
    const first = renderApp('/planning/pending');
    await screen.findByText('Phó khoa');
    expect(screen.queryByRole('button', { name: /Gán chức vụ/ })).not.toBeInTheDocument();
    first.unmount();
    renderApp('/library');
    await screen.findByText('qd.pdf');
    expect(screen.getByRole('button', { name: /Tải xuống/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đổi tên/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Xóa/ })).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ lỗi đã biết */

describe('QA: hồi quy lỗi đã sửa (QH-F-L1, QH-F-L2)', () => {
  // QH-F-L1 (xem REVIEW): cấp liền kề trên trang Rà soát tính cả chức vụ ĐÃ XÓA, backend (`loadPositions`) bỏ chức vụ đã xóa.
  it('Rà soát: "Cấp liền kề thấp hơn" và "Tiêu chuẩn áp dụng" không tính chức vụ đã xóa', async () => {
    const withDeleted = [
      lookup(1, 'KHONG', 'Không', { isSystem: true }),
      lookup(4, 'DDT', 'Điều dưỡng trưởng', { rankLevel: 1 }),
      lookup(2, 'PTK', 'Phó trưởng khoa', { rankLevel: 2, deleted: true }),
      lookup(3, 'TK', 'Trưởng khoa', { rankLevel: 3 }),
    ];
    mockApi(base({
      'GET /lookups/POSITION': jsonResponse(200, { data: withDeleted, total: 4 }),
      'GET /appointment/review': jsonResponse(200, review()),
    }));
    const user = userEvent.setup();
    renderApp('/appointment/review?positionId=3&departmentId=1');
    await screen.findByRole('heading', { name: /Kết quả cho/ });
    await user.click(screen.getByText('Tiêu chuẩn áp dụng'));
    // Đúng theo backend: r' = 1 (chức vụ cấp 2 đã xóa bị bỏ).
    expect(screen.getByText(/Kinh nghiệm cấp liền kề: tối thiểu 2 năm giữ chức vụ cấp ≥ 1/)).toBeInTheDocument();
  });

  // QH-F-L2: LibraryPicker là con (theo cây React) của <form> trong PlanningEntryModal; Ctrl+S trong hộp chọn tệp nổi bọt lên form và gửi form quy hoạch.
  it('Ctrl+S trong hộp "Chọn tệp quyết định" không được kích hoạt lưu form quy hoạch phía sau', async () => {
    const entries: PlanningEntry[] = [];
    mockApi(base({
      'GET /employees/1': jsonResponse(200, detail({ positionId: 3, position: ref(3, 'Trưởng khoa') })),
      'GET /employees/1/planning-entries': jsonResponse(200, { data: entries }),
      'GET /library': pageOf([]),
    }));
    const user = userEvent.setup();
    renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('tab', { name: 'Quy hoạch' }));
    await user.click(await screen.findByRole('button', { name: 'Thêm quy hoạch' }));
    const modal = await screen.findByRole('dialog', { name: /Thêm quy hoạch/ });
    await user.click(within(modal).getByRole('button', { name: 'Chọn tệp từ thư viện…' }));
    const picker = await screen.findByRole('dialog', { name: 'Chọn tệp quyết định' });
    fireEvent.keyDown(within(picker).getByRole('textbox', { name: 'Tìm theo tên tệp' }), { key: 's', ctrlKey: true });
    // Nếu lỗi: form quy hoạch phía sau đã chạy kiểm tra và hiện lỗi "Chọn chức vụ quy hoạch".
    expect(screen.queryByText('Chọn chức vụ quy hoạch')).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ hồi quy chức năng động (dữ liệu QTCT) */

describe('QA: tab Quá trình công tác sau chuyển đổi', () => {
  const qtct = {
    id: 3, code: 'qua_trinh_cong_tac', name: 'Quá trình công tác', description: null, sortOrder: 2, isActive: true, catalogs: [],
    fields: [
      { id: 301, functionId: 3, key: 'tu_ngay', label: 'Từ ngày', type: 'date', required: true, sortOrder: 2, filterable: false, showInList: true, options: {} },
      { id: 305, functionId: 3, key: 'chuc_vu', label: 'Chức vụ', type: 'lookup', required: true, sortOrder: 5, filterable: false, showInList: true, options: { lookupType: 'POSITION' } },
      { id: 306, functionId: 3, key: 'chuc_vu_ghi_cu', label: 'Chức vụ (ghi cũ)', type: 'text', required: false, sortOrder: 6, filterable: false, showInList: true, options: {} },
    ],
  } as unknown as FunctionDefinition;

  // QH-F-M1: seed/chuyển đổi đặt chuc_vu showInList=true nên cột Chức vụ và chip dòng chờ hiện (UI-SPEC 15.12).
  it('showInList=true cho Chức vụ: cột Chức vụ và chip dòng chờ hiện (UI-SPEC 15.12)', async () => {
    mockApi(base({
      'GET /functions': jsonResponse(200, { data: [qtct] }),
      'GET /employees/1': jsonResponse(200, detail()),
      'GET /employees/1/records': jsonResponse(200, { data: [{ id: 9, employeeId: 1, functionId: 3, version: 1, data: { tu_ngay: '2010-01-05', chuc_vu_ghi_cu: 'Phó khoa' }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }] }),
    }));
    const user = userEvent.setup();
    renderApp('/employees/1');
    await user.click(await screen.findByRole('tab', { name: /Quá trình công tác/ }));
    expect(await screen.findByText(/1 dòng chưa chọn chức vụ/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Chức vụ' })).toBeInTheDocument();
    expect(screen.getByText('Chưa chọn chức vụ')).toBeInTheDocument();
  });
});
