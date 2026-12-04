import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/connection';
import {
  dayNumber, evaluateCandidate, lowerAdjacentRank, mergedDays,
  type CandidateFacts, type ExperienceRow, type PositionInfo, type ProRecord, type ReviewRules, type StandardRule,
} from '../src/modules/appointment/review';
import { createTestContext, TestContext } from './helpers';

/* ---------- Hàm thuần (4.3 bước 5–6) ---------- */

const PRO_MIN = 11;
const PRO_HIGH = 12;
const POL_MIN = 21;
const CERT_A = 31;
const CERT_B = 32;
const CERT_C = 33;
const CERT_D = 34;
const NOT_PRO = 100;
const POS_NONE = 1;
const POS_NO_RANK = 2;
const POS_DEPUTY = 3;
const POS_HEAD = 4;
const POS_LOWEST = 5;
const POSITIONS = new Map<number, PositionInfo>([
  [POS_NONE, { name: 'Không', rankLevel: null }],
  [POS_NO_RANK, { name: 'Nhân viên', rankLevel: null }],
  [POS_LOWEST, { name: 'Điều dưỡng trưởng', rankLevel: 1 }],
  [POS_DEPUTY, { name: 'Phó trưởng khoa', rankLevel: 2 }],
  [POS_HEAD, { name: 'Trưởng khoa', rankLevel: 3 }],
]);
const catalog = (pairs: [number, number][]) => ({ usable: true, ranks: new Map(pairs) });
const STANDARD: StandardRule = { proOptions: [{ minItemId: PRO_MIN, majorItemIds: [] }], minPoliticalItemId: POL_MIN, certAnyItemIds: [CERT_A, CERT_B], certAllItemIds: [], requireLowerExperience: true, minLowerYears: 2 };
const rules = (over: Partial<ReviewRules> = {}, standard: Partial<StandardRule> = {}): ReviewRules => ({
  rankLevel: 3,
  today: '2026-06-01',
  standard: { ...STANDARD, ...standard },
  pro: catalog([[PRO_MIN, 2], [PRO_HIGH, 3], [10, 1]]),
  major: { usable: false },
  political: catalog([[POL_MIN, 2]]),
  cert: catalog([[CERT_A, 1], [CERT_B, 1]]),
  experience: { usable: true, excludedTypeItemIds: new Set([900]) },
  itemNames: new Map([[PRO_MIN, 'Đại học'], [PRO_HIGH, 'Thạc sĩ'], [10, 'Cao đẳng'], [POL_MIN, 'Trung cấp'], [CERT_A, 'QLNN'], [CERT_B, 'Quản lý bệnh viện'], [CERT_C, 'C'], [CERT_D, 'D']]),
  positions: POSITIONS,
  ...over,
});
const row = (positionId: number | null, from: string | null, to: string | null, typeItemId: number | null = null): ExperienceRow => ({ positionId, from, to, typeItemId });
/** Văn bằng chỉ có trình độ (chưa nhập chuyên ngành). */
const pro = (...levelItemIds: number[]): ProRecord[] => levelItemIds.map((levelItemId) => ({ levelItemId, majorItemId: null }));
const facts = (experienceRows: ExperienceRow[], over: Partial<CandidateFacts> = {}): CandidateFacts => ({
  proRecords: pro(PRO_MIN), politicalItemIds: [POL_MIN], certItemIds: [CERT_A], currentPositionId: null, experienceRows, ...over,
});
const experienceOf = (f: CandidateFacts, r: ReviewRules = rules()) => evaluateCandidate(f, r).criteria.find((c) => c.key === 'EXPERIENCE')!;

describe('review.ts: tiện ích', () => {
  it('dayNumber chỉ nhận ngày đúng lịch', () => {
    expect(dayNumber('2024-02-29')).not.toBeNull();
    for (const bad of ['2023-02-29', '2024-13-01', '24-01-01', '', null]) expect(dayNumber(bad)).toBeNull();
  });

  it('mergedDays gộp khoảng chồng lấn/liền nhau và giữ khoảng rời nhau', () => {
    // Khoảng gồm cả hai đầu: [0,10] = 11 ngày.
    expect(mergedDays([[0, 10], [5, 20]])).toBe(21);
    expect(mergedDays([[0, 10], [10, 15]])).toBe(16);
    expect(mergedDays([[0, 10], [11, 15]])).toBe(16);
    expect(mergedDays([[0, 5], [10, 15]])).toBe(12);
    expect(mergedDays([[0, 100], [10, 20]])).toBe(101);
    expect(mergedDays([])).toBe(0);
  });

  it('cấp liền kề thấp hơn bỏ qua "Không" và chức vụ không cấp', () => {
    expect(lowerAdjacentRank(POSITIONS, 3)).toBe(2);
    expect(lowerAdjacentRank(POSITIONS, 2)).toBe(1);
    expect(lowerAdjacentRank(POSITIONS, 1)).toBeNull();
  });
});

describe('review.ts: chuyên môn / lý luận chính trị', () => {
  const crit = (f: Partial<CandidateFacts>, r: ReviewRules = rules(), key = 'PRO') =>
    evaluateCandidate(facts([row(POS_DEPUTY, '2020-01-01', null)], f), r).criteria.find((c) => c.key === key)!;

  it('đạt khi bậc cao nhất >= tối thiểu; bỏ qua mục chưa xếp bậc', () => {
    expect(crit({ proRecords: pro(PRO_HIGH) }).status).toBe('PASS');
    expect(crit({ proRecords: pro(NOT_PRO, PRO_MIN) }).status).toBe('PASS');
  });
  it('FAIL nêu mục cao nhất và yêu cầu tối thiểu', () => {
    expect(crit({ proRecords: pro(10) })).toMatchObject({ status: 'FAIL', reason: 'Trình độ chuyên môn: Cao đẳng, yêu cầu tối thiểu Đại học' });
  });
  it('không có bản ghi mang mục đã xếp bậc → NO_DATA', () => {
    expect(crit({ politicalItemIds: [] }, rules(), 'POLITICAL')).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Lý luận chính trị' });
    expect(crit({ proRecords: pro(NOT_PRO) }).status).toBe('NO_DATA');
  });
  it('không đặt mức tối thiểu → NOT_REQUIRED; nguồn hỏng → NO_DATA; mục tối thiểu mất bậc → NO_DATA', () => {
    expect(crit({}, rules({}, { proOptions: [] })).status).toBe('NOT_REQUIRED');
    expect(crit({}, rules({ pro: { usable: false, ranks: new Map() } }))).toMatchObject({ status: 'NO_DATA', reason: 'Chưa cấu hình nguồn dữ liệu' });
    expect(crit({}, rules({ pro: catalog([[10, 1]]) })).status).toBe('NO_DATA');
  });
});

describe('review.ts: Trình độ chuyên môn 2 phương án + chuyên ngành (CS3-B04, bảng 11.4)', () => {
  const [DH, THS, CKII, TS, CHUNGCHI] = [51, 52, 53, 54, 55];
  const [QLBV, YTCC, NOI, KTYT] = [201, 202, 203, 204];
  const names = new Map([[DH, 'Đại học'], [THS, 'Thạc sĩ'], [CKII, 'CKII'], [TS, 'Tiến sĩ'], [CHUNGCHI, 'Chứng chỉ'], [QLBV, 'QLBV'], [YTCC, 'YTCC'], [NOI, 'Nội khoa'], [KTYT, 'Kinh tế y tế']]);
  const ranked = catalog([[DH, 3], [THS, 4], [CKII, 5], [TS, 5]]);
  const PA1 = { minItemId: THS, majorItemIds: [QLBV, YTCC] };
  const PA2 = { minItemId: CKII, majorItemIds: [NOI] };
  const noExperience = { requireLowerExperience: false, minLowerYears: 0, certAnyItemIds: [], certAllItemIds: [], minPoliticalItemId: null };
  const evalPro = (proRecords: ProRecord[], proOptions: StandardRule['proOptions'], over: Partial<ReviewRules> = {}) =>
    evaluateCandidate(facts([], { proRecords }), rules({ pro: ranked, major: { usable: true }, itemNames: names, ...over }, { ...noExperience, proOptions }))
      .criteria.find((c) => c.key === 'PRO')!;
  const degree = (levelItemId: number, majorItemId: number | null = null): ProRecord => ({ levelItemId, majorItemId });
  const both = [PA1, PA2];

  it('1. Thạc sĩ – QLBV → PASS', () => {
    expect(evalPro([degree(THS, QLBV)], both)).toMatchObject({ status: 'PASS', reason: null, warnings: [] });
  });
  it('2. CKII – Nội khoa → PASS', () => {
    expect(evalPro([degree(CKII, NOI)], both).status).toBe('PASS');
  });
  it('3. Tiến sĩ – QLBV → PASS (bậc 5 ≥ 4)', () => {
    expect(evalPro([degree(TS, QLBV)], both).status).toBe('PASS');
  });
  it('4. Thạc sĩ – Kinh tế y tế; Đại học – QLBV → FAIL: mỗi điều kiện phải đúng trên cùng 1 văn bằng, lý do của 2 PA', () => {
    const c = evalPro([degree(THS, KTYT), degree(DH, QLBV)], both);
    expect(c.status).toBe('FAIL');
    expect(c.reason).toBe(
      'PA1: Chưa có bằng từ Thạc sĩ trở lên thuộc chuyên ngành QLBV, YTCC; đang có: Thạc sĩ – Kinh tế y tế, Đại học – QLBV; '
      + 'PA2: Chưa có bằng từ CKII trở lên thuộc chuyên ngành Nội khoa; đang có: Thạc sĩ – Kinh tế y tế, Đại học – QLBV',
    );
    expect(c.warnings).toEqual([]);
  });
  it('5. Thạc sĩ chưa nhập chuyên ngành → FAIL (PA2 trượt) kèm cảnh báo PA1', () => {
    const c = evalPro([degree(THS)], both);
    expect(c.status).toBe('FAIL');
    expect(c.reason).toBe('Chưa có bằng từ CKII trở lên thuộc chuyên ngành Nội khoa; đang có: Thạc sĩ – chưa nhập chuyên ngành');
    expect(c.warnings).toEqual(['PA1: Thạc sĩ chưa nhập chuyên ngành']);
  });
  it('6. CKII chưa nhập chuyên ngành → NO_DATA, lý do trùng chỉ nêu 1 lần', () => {
    expect(evalPro([degree(CKII)], both)).toMatchObject({ status: 'NO_DATA', reason: 'CKII chưa nhập chuyên ngành', warnings: [] });
  });
  it('7. không có bản ghi, hoặc chỉ có "Chứng chỉ" (không bậc) → NO_DATA "Chưa có dữ liệu Trình độ chuyên môn"', () => {
    expect(evalPro([], both)).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Trình độ chuyên môn' });
    expect(evalPro([degree(CHUNGCHI, QLBV)], both)).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Trình độ chuyên môn' });
  });
  it('8. Đại học – QLBV → FAIL', () => {
    expect(evalPro([degree(DH, QLBV)], both).status).toBe('FAIL');
  });
  it('9. Thạc sĩ – QLBV và CKII – trống (2 bản ghi) → PASS dù PA2 NO_DATA', () => {
    expect(evalPro([degree(THS, QLBV), degree(CKII)], both)).toMatchObject({ status: 'PASS', warnings: [] });
  });

  it('PA không chọn chuyên ngành: kết quả và câu lý do giống hệt cách cũ (biên a)', () => {
    const single = [{ minItemId: DH, majorItemIds: [] }];
    expect(evalPro([degree(DH), degree(THS, QLBV)], single).status).toBe('PASS');
    expect(evalPro([degree(THS)], single).status).toBe('PASS');
    expect(evalPro([], single)).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Trình độ chuyên môn' });
    expect(evalPro([degree(DH)], [{ minItemId: THS, majorItemIds: [] }])).toMatchObject({ status: 'FAIL', reason: 'Trình độ chuyên môn: Đại học, yêu cầu tối thiểu Thạc sĩ' });
    expect(evalPro([], [])).toMatchObject({ status: 'NOT_REQUIRED', reason: null });
  });
  it('1 PA có chuyên ngành: không có tiền tố PA, đủ 3 nhánh PASS/FAIL/NO_DATA', () => {
    const one = [PA1];
    expect(evalPro([degree(THS, YTCC)], one).status).toBe('PASS');
    expect(evalPro([degree(THS, NOI)], one)).toMatchObject({ status: 'FAIL', reason: 'Chưa có bằng từ Thạc sĩ trở lên thuộc chuyên ngành QLBV, YTCC; đang có: Thạc sĩ – Nội khoa' });
    expect(evalPro([degree(THS)], one)).toMatchObject({ status: 'NO_DATA', reason: 'Thạc sĩ chưa nhập chuyên ngành' });
  });
  it('biên b: PA1 từ Đại học không chuyên ngành + PA2 từ Thạc sĩ {QLBV}: PA2 không mở rộng thêm ai, vẫn tính được', () => {
    const opts = [{ minItemId: DH, majorItemIds: [] }, { minItemId: THS, majorItemIds: [QLBV] }];
    expect(evalPro([degree(DH)], opts).status).toBe('PASS');
    expect(evalPro([degree(CKII, NOI)], opts).status).toBe('PASS');
    expect(evalPro([degree(CHUNGCHI)], opts).status).toBe('NO_DATA');
  });
  it('biên c: nguồn chuyên ngành mất → PA có chuyên ngành NO_DATA "Chưa có danh mục Chuyên ngành", PA không chuyên ngành không bị ảnh hưởng', () => {
    const lost = { major: { usable: false } };
    expect(evalPro([degree(THS, QLBV)], [PA1], lost)).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có danh mục Chuyên ngành' });
    expect(evalPro([degree(THS, QLBV)], [PA1, { minItemId: DH, majorItemIds: [] }], lost).status).toBe('PASS');
    expect(evalPro([degree(THS, QLBV)], both, lost)).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có danh mục Chuyên ngành' });
    expect(evalPro([degree(DH)], [{ minItemId: THS, majorItemIds: [] }, PA2], lost)).toMatchObject({ status: 'FAIL', warnings: ['PA2: Chưa có danh mục Chuyên ngành'] });
  });
  it('nguồn PRO hỏng hoặc trình độ tối thiểu mất bậc → NO_DATA như cũ', () => {
    expect(evalPro([degree(THS, QLBV)], both, { pro: { usable: false, ranks: new Map() } })).toMatchObject({ status: 'NO_DATA', reason: 'Chưa cấu hình nguồn dữ liệu' });
    expect(evalPro([degree(THS, QLBV)], [PA1], { pro: catalog([[DH, 3]]) })).toMatchObject({ status: 'NO_DATA', reason: 'Mục tối thiểu của Trình độ chuyên môn chưa được xếp bậc' });
  });
  it('liệt kê tối đa 5 văn bằng rồi thêm "…"; chuyên ngành mục đã mất tên hiện #id', () => {
    const many = Array.from({ length: 6 }, (_, i) => degree(THS, i === 0 ? 999 : KTYT));
    const c = evalPro(many, [{ minItemId: CKII, majorItemIds: [NOI] }]);
    expect(c.status).toBe('FAIL');
    expect(c.reason).toBe(`Chưa có bằng từ CKII trở lên thuộc chuyên ngành Nội khoa; đang có: Thạc sĩ – #999, ${Array(4).fill('Thạc sĩ – Kinh tế y tế').join(', ')}, …`);
  });
});

describe('review.ts: chứng chỉ', () => {
  const cert = (certItemIds: number[], standard: Partial<StandardRule>, r: ReviewRules = rules({}, standard)) =>
    evaluateCandidate(facts([row(POS_DEPUTY, '2020-01-01', null)], { certItemIds }), r).criteria.find((c) => c.key === 'MGMT_CERT')!;

  const names = new Map([[CERT_A, 'A'], [CERT_B, 'B'], [CERT_C, 'C'], [CERT_D, 'D']]);
  const both = { certAnyItemIds: [CERT_A, CERT_B], certAllItemIds: [CERT_C, CERT_D] };
  const bothRules = () => rules({ itemNames: names }, both);

  it('cả 2 nhóm tắt → NOT_REQUIRED', () => {
    expect(cert([], { certAnyItemIds: [], certAllItemIds: [] }).status).toBe('NOT_REQUIRED');
  });
  it('chỉ nhóm 1: có 1 trong danh sách → PASS; chứng chỉ khác → FAIL kèm đang có; không có gì → NO_DATA', () => {
    expect(cert([CERT_B], {}).status).toBe('PASS');
    const other = rules({ itemNames: new Map([[CERT_A, 'QLNN'], [CERT_B, 'Quản lý bệnh viện'], [CERT_C, 'Khác']]) });
    expect(cert([CERT_C], {}, other)).toMatchObject({ status: 'FAIL', reason: 'Thiếu 1 trong các chứng chỉ: QLNN, Quản lý bệnh viện; đang có: Khác' });
    expect(cert([], {}).status).toBe('NO_DATA');
  });
  it('chỉ nhóm 2: phải có đủ mọi chứng chỉ', () => {
    const std = { certAnyItemIds: [], certAllItemIds: [CERT_A, CERT_B] };
    expect(cert([CERT_A, CERT_B], std).status).toBe('PASS');
    expect(cert([CERT_B], std)).toMatchObject({ status: 'FAIL', reason: 'Thiếu chứng chỉ bắt buộc: QLNN; đang có: Quản lý bệnh viện' });
  });
  it('2 nhóm: PASS khi đủ cả hai', () => {
    expect(cert([CERT_A, CERT_C, CERT_D], both, bothRules()).status).toBe('PASS');
    expect(cert([CERT_B, CERT_D, CERT_C, 99], both, bothRules()).status).toBe('PASS');
  });
  it('2 nhóm: FAIL nhóm 1', () => {
    expect(cert([CERT_C, CERT_D], both, bothRules())).toMatchObject({ status: 'FAIL', reason: 'Thiếu 1 trong các chứng chỉ: A, B; đang có: C, D' });
  });
  it('2 nhóm: FAIL nhóm 2 chỉ nêu mục còn thiếu', () => {
    expect(cert([CERT_A, CERT_C], both, bothRules())).toMatchObject({ status: 'FAIL', reason: 'Thiếu chứng chỉ bắt buộc: D; đang có: A, C' });
  });
  it('2 nhóm: FAIL cả hai thì ghép lý do', () => {
    expect(cert([CERT_C], both, bothRules())).toMatchObject({
      status: 'FAIL', reason: 'Thiếu 1 trong các chứng chỉ: A, B; thiếu chứng chỉ bắt buộc: D; đang có: C',
    });
  });
  it('2 nhóm: không có bản ghi nào → NO_DATA', () => {
    expect(cert([], both, bothRules())).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Chứng chỉ quản lý' });
  });
  it('tên chứng chỉ lấy từ danh mục, không cần có bậc', () => {
    const unranked = rules({ itemNames: names, cert: { usable: true, ranks: new Map() } }, both);
    expect(cert([CERT_C], both, unranked).reason).toContain('A, B');
  });
  it('nguồn hỏng → NO_DATA', () => {
    expect(cert([CERT_A], {}, rules({ cert: { usable: false, ranks: new Map() } })).status).toBe('NO_DATA');
  });
});

describe('review.ts: kinh nghiệm cấp liền kề', () => {
  it('tắt, hoặc không có cấp thấp hơn → NOT_REQUIRED', () => {
    expect(experienceOf(facts([]), rules({}, { requireLowerExperience: false })).status).toBe('NOT_REQUIRED');
    expect(experienceOf(facts([]), rules({ rankLevel: 1 })).status).toBe('NOT_REQUIRED');
  });
  it('nguồn hỏng → NO_DATA "Chưa cấu hình nguồn kinh nghiệm"', () => {
    const broken = rules({ experience: { usable: false, excludedTypeItemIds: new Set() } });
    expect(experienceOf(facts([]), broken)).toMatchObject({ status: 'NO_DATA', reason: 'Chưa cấu hình nguồn kinh nghiệm' });
  });
  it('r\' bỏ qua "Không"/chức vụ không cấp: chỉ có các dòng đó → FAIL "Chưa giữ chức vụ cấp ≥ 2"', () => {
    const c = experienceOf(facts([row(POS_NONE, '2010-01-01', null), row(POS_NO_RANK, '2010-01-01', null)]));
    expect(c).toMatchObject({ status: 'FAIL', reason: 'Chưa giữ chức vụ cấp ≥ 2' });
  });
  it('r\' là cấp lớn nhất < r: cấp 1 không được tính khi yêu cầu cấp ≥ 2', () => {
    expect(experienceOf(facts([row(POS_LOWEST, '2010-01-01', null)])).status).toBe('FAIL');
  });
  it('chức vụ cấp cao hơn r\' vẫn tính (cấp ≥ r\')', () => {
    expect(experienceOf(facts([row(POS_HEAD, '2020-01-01', '2023-01-01')])).status).toBe('PASS');
  });
  it('gộp chồng lấn: 2 dòng chồng nhau, dòng sau đến nay → PASS', () => {
    const c = experienceOf(facts([row(POS_DEPUTY, '2020-01-01', '2021-06-01'), row(POS_DEPUTY, '2021-01-01', null)]));
    expect(c.status).toBe('PASS');
  });
  it('chồng lấn không cộng đôi: 2 dòng cùng 1,5 năm → FAIL "1,5 năm"', () => {
    const c = experienceOf(facts([row(POS_DEPUTY, '2022-01-01', '2023-07-01'), row(POS_DEPUTY, '2022-01-01', '2023-07-01')]));
    expect(c).toMatchObject({ status: 'FAIL', reason: 'Đã giữ cấp ≥ 2 tổng 1,5 năm, yêu cầu 2 năm' });
  });
  it('1 năm → FAIL "1,0 năm"', () => {
    expect(experienceOf(facts([row(POS_DEPUTY, '2023-01-01', '2024-01-01')])).reason).toBe('Đã giữ cấp ≥ 2 tổng 1,0 năm, yêu cầu 2 năm');
  });
  it('dòng loại bị loại (Nghỉ việc) bị bỏ', () => {
    const c = experienceOf(facts([row(POS_DEPUTY, '2010-01-01', '2020-01-01', 900)]));
    expect(c).toMatchObject({ status: 'FAIL', reason: 'Chưa giữ chức vụ cấp ≥ 2' });
  });
  it('dòng chưa chọn chức vụ → NO_DATA, không phải FAIL; đếm pendingRows', () => {
    const v = evaluateCandidate(facts([row(null, '2020-01-01', null)]), rules());
    expect(v.criteria[3]).toMatchObject({ status: 'NO_DATA', reason: '1 dòng Quá trình công tác chưa chọn chức vụ' });
    expect(v.overall).toBe('INSUFFICIENT_DATA');
    expect(v.pendingRows).toBe(1);
  });
  it('sai ngày (thiếu từ ngày, ngày không có thật, đến < từ) → NO_DATA, đếm invalidRows', () => {
    const v = evaluateCandidate(facts([row(POS_DEPUTY, null, null), row(POS_DEPUTY, '2023-02-30', null), row(POS_DEPUTY, '2022-01-01', '2021-01-01')]), rules());
    expect(v.criteria[3]).toMatchObject({ status: 'NO_DATA', reason: '3 dòng Quá trình công tác sai ngày' });
    expect(v.invalidRows).toBe(3);
  });
  it('PASS mà vẫn có dòng chờ → giữ PASS kèm cảnh báo', () => {
    const v = evaluateCandidate(facts([row(POS_DEPUTY, '2020-01-01', null), row(null, null, null)]), rules());
    expect(v.criteria[3]).toMatchObject({ status: 'PASS', warnings: ['1 dòng Quá trình công tác chưa chọn chức vụ'] });
    expect(v.overall).toBe('QUALIFIED');
  });
  it('đang giữ chức vụ cấp ≥ r\' (position_id) nhưng không có dòng → NO_DATA "chưa có ngày bổ nhiệm"', () => {
    const c = experienceOf(facts([], { currentPositionId: POS_DEPUTY }));
    expect(c).toMatchObject({ status: 'NO_DATA', reason: 'Đang giữ Phó trưởng khoa nhưng chưa có ngày bổ nhiệm' });
  });
  it('đang giữ chức vụ, dòng còn mở nhưng chưa đủ năm → FAIL (curDated)', () => {
    const c = experienceOf(facts([row(POS_DEPUTY, '2025-06-01', null)], { currentPositionId: POS_DEPUTY }));
    expect(c.status).toBe('FAIL');
  });
  it('minLowerYears = 0: có dòng hợp lệ hoặc đang giữ → PASS; không có gì → FAIL', () => {
    const zero = rules({}, { minLowerYears: 0 });
    expect(experienceOf(facts([row(POS_DEPUTY, '2026-05-01', null)]), zero).status).toBe('PASS');
    expect(experienceOf(facts([], { currentPositionId: POS_DEPUTY }), zero).status).toBe('PASS');
    expect(experienceOf(facts([]), zero).status).toBe('FAIL');
  });
});

describe('review.ts: kết luận', () => {
  it('FAIL thắng NO_DATA; NO_DATA thắng đạt', () => {
    const failAndNoData = evaluateCandidate(facts([row(null, null, null)], { proRecords: pro(10) }), rules());
    expect(failAndNoData.overall).toBe('NOT_QUALIFIED');
    expect(evaluateCandidate(facts([row(POS_DEPUTY, '2020-01-01', null)], { politicalItemIds: [] }), rules()).overall).toBe('INSUFFICIENT_DATA');
    expect(evaluateCandidate(facts([row(POS_DEPUTY, '2020-01-01', null)]), rules()).overall).toBe('QUALIFIED');
  });
  it('chưa có tiêu chuẩn → mọi tiêu chí NOT_REQUIRED, QUALIFIED', () => {
    const v = evaluateCandidate(facts([]), rules({ standard: null }));
    expect(v.overall).toBe('QUALIFIED');
    expect(v.criteria.every((c) => c.status === 'NOT_REQUIRED')).toBe(true);
  });
});

/* ---------- API: bộ A–N ---------- */

let ctx: TestContext;
let admin: Awaited<ReturnType<TestContext['loginAs']>>;
let user: Awaited<ReturnType<TestContext['loginAs']>>;
let counter = 0;

interface World {
  unitId: number; deptD: number; deptE: number; typeId: number;
  hrFn: number; proKey: string; polKey: string; certKey: string;
  qtctFn: number; fromKey: string; toKey: string; posKey: string; typeKey: string;
  pos: Record<string, number>;
  item: Record<string, number>;
}
let w: World;

const post = async (path: string, body: object) => {
  const res = await admin.agent.post(path).send(body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const put = async (path: string, body: object) => {
  const res = await admin.agent.put(path).send(body);
  expect(res.status, res.text).toBe(200);
  return res.body;
};
const position = async (code: string, name: string, rank: number | null): Promise<number> =>
  (await getDb().insertInto('lookup_items').values({ type: 'POSITION', code, name, rank_level: rank }).returning('id').executeTakeFirstOrThrow()).id;

interface PersonSpec {
  code: string;
  status?: 'WORKING' | 'LEFT';
  department?: number;
  currentPosition?: number | null;
  entry?: { position: number; department: number; endYear?: number };
  pro?: string | null; pol?: string | null; cert?: string | null;
  work?: { position: string | null; from: string; to: string | null; type?: string }[];
}
const people: Record<string, number> = {};

async function addPerson(spec: PersonSpec): Promise<void> {
  counter += 1;
  const db = getDb();
  const id = (await db.insertInto('employees').values({
    full_name: `Người ${spec.code}`, staff_code: `NV${spec.code}`, search_text: `nguoi ${spec.code}`, gender: 'MALE', date_of_birth: '1985-01-01',
    unit_id: w.unitId, department_id: spec.department ?? w.deptD, employee_type_id: w.typeId, status: spec.status ?? 'WORKING',
    position_id: spec.currentPosition ?? null,
  }).returning('id').executeTakeFirstOrThrow()).id;
  people[spec.code] = id;
  if (spec.entry) {
    await db.insertInto('planning_entries').values({
      employee_id: id, slot: 1, position_id: spec.entry.position, department_id: spec.entry.department, term_start_year: 2000, term_end_year: spec.entry.endYear ?? 2100,
    }).execute();
  }
  const hr: Record<string, number> = {};
  if (spec.pro) hr[w.proKey] = w.item[spec.pro];
  if (spec.pol) hr[w.polKey] = w.item[spec.pol];
  if (spec.cert) hr[w.certKey] = w.item[spec.cert];
  if (Object.keys(hr).length > 0) await db.insertInto('function_records').values({ function_id: w.hrFn, employee_id: id, data: JSON.stringify(hr) }).execute();
  for (const r of spec.work ?? []) {
    const data: Record<string, unknown> = { [w.fromKey]: r.from, ...(r.to ? { [w.toKey]: r.to } : {}), ...(r.position ? { [w.posKey]: w.pos[r.position] } : {}), ...(r.type ? { [w.typeKey]: w.item[r.type] } : {}) };
    await db.insertInto('function_records').values({ function_id: w.qtctFn, employee_id: id, data: JSON.stringify(data) }).execute();
  }
}

const ok = { pro: 'DH', pol: 'TC', cert: 'C1' };
const deputy = (from: string, to: string | null) => [{ position: 'PHO', from, to }];

beforeAll(async () => {
  ctx = await createTestContext();
  admin = await ctx.loginAs('ADMIN');
  user = await ctx.loginAs('USER');
  const db = getDb();
  const unitId = (await db.insertInto('units').values({ code: 'RU', name: 'Đơn vị' }).returning('id').executeTakeFirstOrThrow()).id;
  const dept = async (code: string) => (await db.insertInto('departments').values({ unit_id: unitId, code, name: `Khoa ${code}` }).returning('id').executeTakeFirstOrThrow()).id;
  const typeId = (await db.insertInto('lookup_items').values({ type: 'EMPLOYEE_TYPE', code: 'RT', name: 'VC' }).returning('id').executeTakeFirstOrThrow()).id;

  const pos = {
    KHONG: await position('KHONG', 'Không', null),
    NV: await position('NV', 'Nhân viên', null),
    PHO: await position('PHO', 'Phó trưởng khoa', 2),
    TRUONG: await position('TRUONG', 'Trưởng khoa', 3),
    TRPHONG: await position('TRPHONG', 'Trưởng phòng', 3),
    CAP4: await position('CAP4', 'Phó giám đốc', 4),
  };
  // Tên chức năng này là nguồn chứng chỉ; trường "Chứng chỉ" được chọn nhờ tên chứa "chứng chỉ" (không phải trường đầu tiên).
  const hrFn = (await post('/api/functions', { name: 'chứng chỉ QUẢN LÝ' })).id;
  const qtctFn = (await post('/api/functions', { name: 'Công tác nguồn' })).id;
  const item: Record<string, number> = {};
  const catalogField = async (fnId: number, label: string, items: string[]) => {
    const cat = (await post(`/api/functions/${fnId}/catalogs`, { name: label })).id;
    for (const code of items) item[code] = (await post(`/api/catalogs/${cat}/items`, { code, name: code })).id;
    const field = await post(`/api/functions/${fnId}/fields`, { label, type: 'catalog', options: { catalogId: cat } });
    return { field, cat };
  };
  const pro = await catalogField(hrFn, 'Chuyên môn', ['CD', 'DH']);
  const pol = await catalogField(hrFn, 'LLCT', ['SC', 'TC']);
  const cert = await catalogField(hrFn, 'Chứng chỉ', ['C1', 'C2']);
  const type = await catalogField(qtctFn, 'Loại', ['BT', 'NGHIVIEC']);
  const from = await post(`/api/functions/${qtctFn}/fields`, { label: 'Từ ngày', type: 'date' });
  const to = await post(`/api/functions/${qtctFn}/fields`, { label: 'Đến ngày', type: 'date' });
  const position_ = await post(`/api/functions/${qtctFn}/fields`, { label: 'Chức vụ', type: 'lookup', options: { lookupType: 'POSITION' } });

  const rankSource = (criterion: string, fnId: number, field: { id: number }, ranks: [string, number][]) =>
    put(`/api/planning/criteria-sources/${criterion}`, { functionId: fnId, fieldId: field.id, ranks: ranks.map(([c, r]) => ({ catalogItemId: item[c], rankValue: r })) });
  await rankSource('PRO', hrFn, pro.field, [['CD', 1], ['DH', 2]]);
  await rankSource('POLITICAL', hrFn, pol.field, [['SC', 1], ['TC', 2]]);
  await put('/api/planning/criteria-sources/EXPERIENCE', {
    functionId: qtctFn,
    fieldMap: { fromFieldId: from.id, toFieldId: to.id, positionFieldId: position_.id, typeFieldId: type.field.id, excludedTypeItemIds: [item.NGHIVIEC] },
  });
  await put(`/api/position-standards/${pos.TRUONG}`, {
    proOptions: [{ minItemId: item.DH, majorItemIds: [] }], minPoliticalItemId: item.TC, certAnyItemIds: [item.C1], certAllItemIds: [], requireLowerExperience: true, minLowerYears: 2,
  });
  w = {
    unitId, deptD: await dept('D'), deptE: await dept('E'), typeId, hrFn, qtctFn, pos, item,
    proKey: pro.field.key, polKey: pol.field.key, certKey: cert.field.key,
    fromKey: from.key, toKey: to.key, posKey: position_.key, typeKey: type.field.key,
  };

  const D = w.deptD; const E = w.deptE;
  await addPerson({ code: 'A', entry: { position: pos.TRUONG, department: D }, ...ok, work: deputy('2019-01-01', null) });
  await addPerson({ code: 'B', department: E, entry: { position: pos.TRPHONG, department: E }, ...ok, work: deputy('2019-01-01', null) });
  await addPerson({ code: 'C', entry: { position: pos.TRUONG, department: D }, ...ok, pro: 'CD', work: deputy('2019-01-01', null) });
  await addPerson({ code: 'E', entry: { position: pos.TRUONG, department: D }, ...ok, pol: null, work: deputy('2019-01-01', null) });
  await addPerson({ code: 'F', department: E, entry: { position: pos.TRPHONG, department: E }, ...ok, pro: 'CD', work: deputy('2019-01-01', null) });
  await addPerson({ code: 'G1', status: 'LEFT', entry: { position: pos.TRUONG, department: D }, ...ok, work: deputy('2019-01-01', null) });
  await addPerson({ code: 'G2', entry: { position: pos.TRUONG, department: D, endYear: 2001 }, ...ok, work: deputy('2019-01-01', null) });
  await addPerson({ code: 'H', entry: { position: pos.TRUONG, department: D }, ...ok, work: [...deputy('2020-01-01', '2021-06-01'), ...deputy('2021-01-01', null)] });
  await addPerson({ code: 'I', entry: { position: pos.TRUONG, department: D }, ...ok, work: [{ position: null, from: '2020-01-01', to: null }] });
  await addPerson({ code: 'K', entry: { position: pos.TRUONG, department: D }, ...ok, work: deputy('2023-01-01', '2024-01-01') });
  await addPerson({ code: 'L', entry: { position: pos.TRUONG, department: D }, ...ok, currentPosition: pos.PHO });
  await addPerson({ code: 'M', entry: { position: pos.TRUONG, department: D }, ...ok, work: [{ position: 'PHO', from: '2010-01-01', to: '2020-01-01', type: 'NGHIVIEC' }] });
  await addPerson({ code: 'N', entry: { position: pos.TRUONG, department: D }, ...ok, work: [{ position: 'KHONG', from: '2010-01-01', to: null }, { position: 'NV', from: '2010-01-01', to: null }] });
  await addPerson({ code: 'O', entry: { position: pos.TRUONG, department: D }, ...ok, work: deputy('2019-01-01', null) });
});
afterAll(async () => {
  await ctx.cleanup();
});

const review = (extra = '', positionId = w.pos.TRUONG, departmentId = w.deptD, agent = user.agent) =>
  agent.get(`/api/appointment/review?positionId=${positionId}&departmentId=${departmentId}${extra}`);
const codes = (list: { staffCode: string }[]): string[] => list.map((p) => p.staffCode.replace('NV', '')).sort();
const find = (body: { qualified: Record<string, { staffCode: string }[]>; notQualified: { staffCode: string }[] }, code: string) =>
  [...body.qualified.sameDepartment, ...body.qualified.equivalentElsewhere, ...body.notQualified].find((p) => p.staffCode === `NV${code}`) as unknown as {
    overall: string; criteria: { key: string; status: string; reason: string | null; warnings: string[] }[]; entries: { positionId: number }[];
  };
const criterion = (body: Parameters<typeof find>[0], code: string, key: string) => find(body, code).criteria.find((c) => c.key === key)!;

describe('QH-US7 API rà soát: bộ A–N', () => {
  it('khung phản hồi và phân tab', async () => {
    const res = await review();
    expect(res.status, res.text).toBe(200);
    expect(res.body).toMatchObject({
      position: { id: w.pos.TRUONG, code: 'TRUONG', rankLevel: 3 }, department: { id: w.deptD, name: 'Khoa D' }, standardConfigured: true,
      standard: { id: expect.any(Number), isDefault: true, name: 'Các khoa/phòng còn lại', minLowerYears: 2, configured: true },
    });
    expect(codes(res.body.qualified.sameDepartment)).toEqual(['A', 'H', 'O']);
    expect(codes(res.body.qualified.equivalentElsewhere)).toEqual(['B']);
    expect(codes(res.body.notQualified)).toEqual(['C', 'E', 'I', 'K', 'L', 'M', 'N']);
    expect(res.body.warnings).toEqual({ pendingRows: 1, invalidRows: 0 });
  });

  it('A đủ chuẩn; B cùng cấp ở khoa khác đủ chuẩn; F không đạt thì không xuất hiện', async () => {
    const body = (await review()).body;
    expect(find(body, 'A')).toMatchObject({ overall: 'QUALIFIED', entries: [{ positionId: w.pos.TRUONG }] });
    expect(find(body, 'B')).toMatchObject({ overall: 'QUALIFIED', entries: [{ positionId: w.pos.TRPHONG }] });
    expect(find(body, 'F')).toBeUndefined();
  });

  it('C: Cao đẳng khi yêu cầu Đại học; E: chưa có LLCT → INSUFFICIENT_DATA', async () => {
    const body = (await review()).body;
    expect(find(body, 'C').overall).toBe('NOT_QUALIFIED');
    expect(criterion(body, 'C', 'PRO')).toMatchObject({ status: 'FAIL', reason: 'Trình độ chuyên môn: CD, yêu cầu tối thiểu DH' });
    expect(find(body, 'E').overall).toBe('INSUFFICIENT_DATA');
    expect(criterion(body, 'E', 'POLITICAL')).toMatchObject({ status: 'NO_DATA', reason: 'Chưa có dữ liệu Lý luận chính trị' });
  });

  it('G: nghỉ việc / hết nhiệm kỳ chỉ xuất hiện khi bật includeLeft / includeExpired', async () => {
    const base = (await review()).body;
    expect(find(base, 'G1')).toBeUndefined();
    expect(find(base, 'G2')).toBeUndefined();
    const left = (await review('&includeLeft=true')).body;
    expect(find(left, 'G1')).toMatchObject({ overall: 'QUALIFIED' });
    expect(find(left, 'G2')).toBeUndefined();
    const expired = (await review('&includeExpired=1')).body;
    expect(find(expired, 'G2')).toMatchObject({ overall: 'QUALIFIED' });
    expect(find(expired, 'G1')).toBeUndefined();
  });

  it('kinh nghiệm: H PASS, I NO_DATA, K FAIL, L NO_DATA, M bị loại, N FAIL', async () => {
    const body = (await review()).body;
    expect(criterion(body, 'H', 'EXPERIENCE').status).toBe('PASS');
    expect(criterion(body, 'I', 'EXPERIENCE')).toMatchObject({ status: 'NO_DATA', reason: '1 dòng Quá trình công tác chưa chọn chức vụ' });
    expect(criterion(body, 'K', 'EXPERIENCE')).toMatchObject({ status: 'FAIL', reason: 'Đã giữ cấp ≥ 2 tổng 1,0 năm, yêu cầu 2 năm' });
    expect(criterion(body, 'L', 'EXPERIENCE')).toMatchObject({ status: 'NO_DATA', reason: 'Đang giữ Phó trưởng khoa nhưng chưa có ngày bổ nhiệm' });
    expect(criterion(body, 'M', 'EXPERIENCE')).toMatchObject({ status: 'FAIL', reason: 'Chưa giữ chức vụ cấp ≥ 2' });
    expect(criterion(body, 'N', 'EXPERIENCE')).toMatchObject({ status: 'FAIL', reason: 'Chưa giữ chức vụ cấp ≥ 2' });
  });

  it('người ở cả 2 nhóm → chỉ nhóm 1; mỗi người một dòng', async () => {
    await getDb().insertInto('planning_entries').values({
      employee_id: people.A, slot: 2, position_id: w.pos.TRPHONG, department_id: w.deptE, term_start_year: 2020, term_end_year: 2100,
    }).execute();
    const body = (await review()).body;
    expect(codes(body.qualified.sameDepartment)).toContain('A');
    expect(codes(body.qualified.equivalentElsewhere)).toEqual(['B']);
    expect(body.qualified.sameDepartment.filter((p: { staffCode: string }) => p.staffCode === 'NVA')).toHaveLength(1);
    await getDb().deleteFrom('planning_entries').where('employee_id', '=', people.A).where('slot', '=', 2).execute();
  });

  it('khoa/phòng khác: không ai quy hoạch → danh sách rỗng', async () => {
    const dept = (await getDb().insertInto('departments').values({ unit_id: w.unitId, code: 'Z', name: 'Khoa Z' }).returning('id').executeTakeFirstOrThrow()).id;
    const empty = await review('', w.pos.PHO, dept);
    expect(empty.status).toBe(200);
    expect(empty.body.qualified).toEqual({ sameDepartment: [], equivalentElsewhere: [] });
    expect(empty.body.notQualified).toEqual([]);
  });

  it('chưa có tiêu chuẩn → standardConfigured=false, mọi tiêu chí NOT_REQUIRED', async () => {
    const dept = (await getDb().insertInto('departments').values({ unit_id: w.unitId, code: 'Y', name: 'Khoa Y' }).returning('id').executeTakeFirstOrThrow()).id;
    await addPerson({ code: 'P', department: dept, entry: { position: w.pos.TRPHONG, department: dept } });
    const res = await review('', w.pos.TRPHONG, dept);
    expect(res.status).toBe(200);
    expect(res.body.standardConfigured).toBe(false);
    expect(codes(res.body.qualified.sameDepartment)).toEqual(['P']);
    expect(find(res.body, 'P').criteria.every((c) => c.status === 'NOT_REQUIRED')).toBe(true);
  });

  it('sắp xếp theo họ tên không dấu rồi mã CBVC', async () => {
    const list = (await review()).body.notQualified as { fullName: string }[];
    const names = list.map((p) => p.fullName);
    expect(names).toEqual([...names].sort());
  });
});

describe('QH-US7 nguồn tiêu chí hỏng (4.3)', () => {
  it('xóa trường nguồn bằng SQL (bỏ qua chặn) → tiêu chí thành NO_DATA "Chưa cấu hình nguồn dữ liệu", không 500', async () => {
    const db = getDb();
    const before = (await db.selectFrom('criteria_sources').selectAll().where('criterion', '=', 'POLITICAL').executeTakeFirstOrThrow());
    await db.updateTable('function_fields').set({ deleted_at: new Date().toISOString() }).where('id', '=', before.field_id as number).execute();
    const res = await review();
    expect(res.status, res.text).toBe(200);
    expect(criterion(res.body, 'A', 'POLITICAL')).toMatchObject({ status: 'NO_DATA', reason: 'Chưa cấu hình nguồn dữ liệu' });
    expect(find(res.body, 'A').overall).toBe('INSUFFICIENT_DATA');
    await db.updateTable('function_fields').set({ deleted_at: null }).where('id', '=', before.field_id as number).execute();
  });

  it('nguồn kinh nghiệm hỏng (chức năng bị xóa) → NO_DATA "Chưa cấu hình nguồn kinh nghiệm"', async () => {
    const db = getDb();
    await db.updateTable('functions').set({ deleted_at: new Date().toISOString() }).where('id', '=', w.qtctFn).execute();
    const res = await review();
    expect(res.status, res.text).toBe(200);
    expect(criterion(res.body, 'A', 'EXPERIENCE')).toMatchObject({ status: 'NO_DATA', reason: 'Chưa cấu hình nguồn kinh nghiệm' });
    await db.updateTable('functions').set({ deleted_at: null }).where('id', '=', w.qtctFn).execute();
  });
});

describe('QH-US7 nạp theo lô', () => {
  it('hơn 500 nhân sự vẫn nạp đủ dữ liệu từng người', async () => {
    const db = getDb();
    const dept = (await db.insertInto('departments').values({ unit_id: w.unitId, code: 'BIG', name: 'Khoa BIG' }).returning('id').executeTakeFirstOrThrow()).id;
    const total = 520;
    await db.transaction().execute(async (tx) => {
      for (let i = 0; i < total; i += 1) {
        const id = (await tx.insertInto('employees').values({
          full_name: `Lô ${String(i).padStart(4, '0')}`, staff_code: `LO${i}`, search_text: `lo ${i}`, gender: 'MALE', date_of_birth: '1985-01-01',
          unit_id: w.unitId, department_id: dept, employee_type_id: w.typeId,
        }).returning('id').executeTakeFirstOrThrow()).id;
        await tx.insertInto('planning_entries').values({ employee_id: id, slot: 1, position_id: w.pos.TRUONG, department_id: dept, term_start_year: 2020, term_end_year: 2100 }).execute();
        await tx.insertInto('function_records').values({ function_id: w.hrFn, employee_id: id, data: JSON.stringify({ [w.proKey]: w.item.DH, [w.polKey]: w.item.TC, [w.certKey]: w.item.C1 }) }).execute();
        await tx.insertInto('function_records').values({ function_id: w.qtctFn, employee_id: id, data: JSON.stringify({ [w.fromKey]: '2019-01-01', [w.posKey]: w.pos.PHO }) }).execute();
      }
    });
    const res = await review('', w.pos.TRUONG, dept);
    expect(res.status, res.text).toBe(200);
    expect(res.body.qualified.sameDepartment).toHaveLength(total);
  });
});

describe('QH-US7 lỗi', () => {
  it('401 khi chưa đăng nhập', async () => {
    expect((await review('', w.pos.TRUONG, w.deptD, ctx.anonymous())).status).toBe(401);
  });
  it('400 thiếu/sai tham số', async () => {
    expect((await user.agent.get('/api/appointment/review')).status).toBe(400);
    expect((await user.agent.get(`/api/appointment/review?positionId=${w.pos.TRUONG}`)).status).toBe(400);
    expect((await user.agent.get(`/api/appointment/review?positionId=abc&departmentId=${w.deptD}`)).status).toBe(400);
    expect((await review('&includeLeft=maybe')).status).toBe(400);
  });
  it('404 chức vụ/khoa phòng không có hoặc đã xóa', async () => {
    expect((await review('', 999999)).status).toBe(404);
    expect((await review('', w.pos.TRUONG, 999999)).status).toBe(404);
    const gone = (await getDb().insertInto('departments').values({ unit_id: w.unitId, code: 'DEL', name: 'Đã xóa', deleted_at: new Date().toISOString() }).returning('id').executeTakeFirstOrThrow()).id;
    expect((await review('', w.pos.TRUONG, gone)).status).toBe(404);
  });
  it('409 chức vụ không có cấp (gồm "Không")', async () => {
    for (const id of [w.pos.NV, w.pos.KHONG]) {
      const res = await review('', id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('POSITION_NO_RANK');
    }
  });
});
