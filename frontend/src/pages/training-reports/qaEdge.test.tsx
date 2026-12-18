import { renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { BnvReport, CheckRow } from '../../api/trainingReports';
import { parseHeadcount } from '../admin/training-report-config/configDraft';
import { nhapTtMismatchMessage } from '../import/importErrors';
import { splitDegree } from '../import/NhapTtPreview';
import { lockReason } from './BnvTab';
import { groupByReason } from './CheckTab';
import { fixOf } from './reasonFixes';
import { currentYearVN, useReportYear } from './reportCommon';

const wrap = (url: string) => ({ children }: { children: ReactNode }) => createElement(MemoryRouter, { initialEntries: [url] }, children);
const row = (id: number, reasons: string[]): CheckRow => ({ courseId: id, staffCode: `NV${id}`, fullName: 'A', departmentName: 'K', className: 'L', startDate: null, reasons });

describe('QA biên: năm báo cáo trên URL', () => {
  const now = currentYearVN();
  it.each(['1999', '2101', 'abc', '', '20260', '2026.5', '-2026', ' 2026', '2026; DROP'])('year=%j → năm hiện tại kèm thông báo', (raw) => {
    const { result } = renderHook(() => useReportYear(), { wrapper: wrap(`/training/reports?year=${encodeURIComponent(raw)}`) });
    expect(result.current.year).toBe(now);
    expect(result.current.invalidNotice).toBe(`Năm không hợp lệ, đã chuyển về năm ${now}.`);
  });
  it.each(['2000', '2100'])('year=%s hợp lệ ở hai biên', (raw) => {
    const { result } = renderHook(() => useReportYear(), { wrapper: wrap(`/training/reports?year=${raw}`) });
    expect(result.current.year).toBe(Number(raw));
    expect(result.current.invalidNotice).toBeNull();
  });
  it('thiếu year: không có thông báo', () => {
    const { result } = renderHook(() => useReportYear(), { wrapper: wrap('/training/reports') });
    expect(result.current.invalidNotice).toBeNull();
  });
});

describe('QA biên: hàm thuần', () => {
  it('parseHeadcount: biên 0, 1.000.000, 1.000.001, âm, thập phân, chữ', () => {
    expect(parseHeadcount('0')).toBe(0);
    expect(parseHeadcount('1.000.000')).toBe(1_000_000);
    expect(parseHeadcount('1000001')).toBeUndefined();
    expect(parseHeadcount('-1')).toBeUndefined();
    expect(parseHeadcount('1,5')).toBeUndefined();
    expect(parseHeadcount('abc')).toBeUndefined();
    expect(parseHeadcount('  ')).toBeNull();
  });
  it('splitDegree / nhapTtMismatchMessage / fixOf với đầu vào lạ', () => {
    expect(splitDegree('')).toBeNull();
    expect(splitDegree(null)).toBeNull();
    expect(splitDegree('Thạc sĩ (suy từ tên lớp)')).toEqual({ name: 'Thạc sĩ', suggested: true });
    expect(nhapTtMismatchMessage('lỗi lạ')).toBe('Tệp chưa đúng dạng NHAP TT. Cần có cột "Họ và tên" và "Tên lớp" ở một trong 10 dòng đầu.');
    expect(fixOf('<img src=x onerror=alert(1)>')).toEqual({ course: true, employee: true });
  });
  it('groupByReason: danh sách rỗng, lý do không có trong byReason', () => {
    expect(groupByReason([], {})).toEqual([]);
    expect(groupByReason([row(1, ['X'])], {})[0].count).toBe(1);
  });
  it('lockReason: USER vs ADMIN khi chỉ thiếu cấu hình; OK → null', () => {
    const base = { status: 'INCOMPLETE', blockingCount: 0, configIncomplete: true, configReasons: ['A', 'B'] } as BnvReport;
    expect(lockReason(base, true)).toBe('Chưa xuất chính thức được: A; B.');
    expect(lockReason(base, false)).toContain('báo quản trị viên');
    expect(lockReason({ ...base, status: 'OK' }, false)).toBeNull();
  });
});
