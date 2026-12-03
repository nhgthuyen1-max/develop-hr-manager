import { describe, expect, it } from 'vitest';
import { age, todayVN } from '../src/lib/age';
import { normalize } from '../src/lib/normalize';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, parsePagination, toPage } from '../src/lib/pagination';
import { normalizeStaffCode } from '../src/lib/staff-code';
import { isLookupType, LOOKUP_TYPES } from '../src/modules/lookups/types';
import { escapeLike } from '../src/db/dialect';

describe('normalize', () => {
  it('bỏ dấu tiếng Việt, hạ chữ thường', () => {
    expect(normalize('Nguyễn Văn Ấn Đức')).toBe('nguyen van an duc');
    expect(normalize('  ĐẶNG   Thị  Ánh ')).toBe('dang thi anh');
  });
  it('escapeLike thoát %, _ và \\', () => {
    expect(escapeLike('50%_a\\')).toBe('50\\%\\_a\\\\');
  });
});

describe('normalizeStaffCode', () => {
  it('trim + IN HOA', () => {
    expect(normalizeStaffCode(' cb001 ')).toBe('CB001');
    expect(normalizeStaffCode('00123')).toBe('00123');
    expect(normalizeStaffCode('   ')).toBe('');
  });
});

describe('age (giờ VN)', () => {
  it('ranh giới sinh nhật', () => {
    // 2026-06-15 00:00 VN = 2026-06-14T17:00Z
    const day = new Date('2026-06-14T17:00:00Z');
    expect(todayVN(day)).toBe('2026-06-15');
    expect(age('2008-06-15', day)).toBe(18); // đúng sinh nhật
    expect(age('2008-06-16', day)).toBe(17); // mai mới sinh nhật
    expect(age('2008-06-14', day)).toBe(18);
  });
  it('dùng múi giờ VN, không phải UTC', () => {
    // 2026-06-14T20:00Z đã là 15/06 ở VN dù UTC vẫn là 14/06
    expect(age('2008-06-15', new Date('2026-06-14T20:00:00Z'))).toBe(18);
    expect(age('2008-06-15', new Date('2026-06-14T16:59:59Z'))).toBe(17);
  });
  it('sinh 29/02 qua năm không nhuận', () => {
    expect(age('2000-02-29', new Date('2025-02-28T05:00:00Z'))).toBe(24);
    expect(age('2000-02-29', new Date('2025-03-01T05:00:00Z'))).toBe(25);
  });
});

describe('pagination', () => {
  it('mặc định 50, tối đa 100, giá trị rác về mặc định', () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: DEFAULT_PAGE_SIZE, offset: 0 });
    expect(parsePagination({ page: '3', pageSize: '500' })).toEqual({ page: 3, pageSize: MAX_PAGE_SIZE, offset: 200 });
    expect(parsePagination({ page: '-1', pageSize: 'abc' })).toEqual({ page: 1, pageSize: 50, offset: 0 });
  });
  it('toPage đóng gói data/total/page/pageSize', () => {
    expect(toPage([1], 7, parsePagination({ page: 2, pageSize: 5 }))).toEqual({
      data: [1],
      total: 7,
      page: 2,
      pageSize: 5,
    });
  });
});

describe('lookup types', () => {
  it('đủ 15 loại, mỗi loại có nhãn tiếng Việt', () => {
    expect(LOOKUP_TYPES).toHaveLength(15);
    expect(LOOKUP_TYPES.every((t) => t.label.length > 0)).toBe(true);
    expect(isLookupType('POSITION')).toBe(true);
    expect(isLookupType('NOPE')).toBe(false);
  });
});
