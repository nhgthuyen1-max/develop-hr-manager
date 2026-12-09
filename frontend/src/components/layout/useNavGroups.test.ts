import { describe, expect, it } from 'vitest';
import { groupOfPath } from './navConfig';
import { parseCollapsed } from './useNavGroups';

describe('parseCollapsed', () => {
  it('không có khóa hoặc rỗng → bung hết', () => {
    expect(parseCollapsed(null)).toEqual([]);
    expect(parseCollapsed('')).toEqual([]);
    expect(parseCollapsed('[]')).toEqual([]);
  });

  it('đọc đúng mảng id, giữ thứ tự chuẩn của phân hệ', () => {
    expect(parseCollapsed('["admin","planning"]')).toEqual(['planning', 'admin']);
  });

  it('JSON hỏng, sai kiểu hoặc id lạ → bỏ qua, không ném lỗi', () => {
    expect(parseCollapsed('{oops')).toEqual([]);
    expect(parseCollapsed('[1,2]')).toEqual([]);
    expect(parseCollapsed('{"a":1}')).toEqual([]);
    expect(parseCollapsed('["xyz"]')).toEqual([]);
    expect(parseCollapsed('["xyz","admin"]')).toEqual(['admin']);
  });
});

describe('groupOfPath', () => {
  it.each([
    ['/employees/12/edit', 'personnel'],
    ['/employees/new', 'personnel'],
    ['/employees', 'personnel'],
    ['/employees/missing-info', 'personnel'],
    ['/import', 'personnel'],
    ['/planning', 'planning'],
    ['/planning/pending', 'planning'],
    ['/admin/position-standards', 'planning'],
    ['/appointment/review', 'planning'],
    ['/admin/users', 'admin'],
    ['/library', 'admin'],
    ['/training', 'training'],
    ['/training/5', 'training'],
    ['/403', null],
    ['/', null],
  ])('%s → %s', (path, expected) => {
    expect(groupOfPath(path)).toBe(expected);
  });
});
