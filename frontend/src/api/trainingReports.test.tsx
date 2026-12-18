import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, mockApi } from '../test/mockApi';
import {
  exportBnv, exportClasses, getClasses, invalidateReports, putReportConfig, reportKeys, useBnv, useReportConfig,
  type ReportConfigInput,
} from './trainingReports';

afterEach(() => vi.unstubAllGlobals());

const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const xlsx = (name: string) => new Response('x', { status: 200, headers: { 'Content-Disposition': `attachment; filename="${name}"` } });

describe('api/trainingReports', () => {
  it('useBnv gọi /training-reports/bnv?year= và trả đúng kiểu', async () => {
    const { calls } = mockApi({ 'GET /training-reports/bnv': jsonResponse(200, { year: 2026, status: 'INCOMPLETE', blockingCount: 2, configIncomplete: false, configReasons: [], columns: [], rows: [], balance: [], balanced: true }) });
    const { result } = renderHook(() => useBnv(2026), { wrapper: wrapper(newClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.status).toBe('INCOMPLETE');
    expect(calls[0].query).toEqual({ year: '2026' });
  });

  it('xuất bản nháp gửi draft=1, xuất chính thức không gửi draft', async () => {
    const { calls } = mockApi({ 'GET /training-reports/bnv/export': xlsx('bieu.xlsx') });
    await exportBnv(2026, true);
    mockApi({ 'GET /training-reports/bnv/export': xlsx('bieu.xlsx') });
    const second = mockApi({ 'GET /training-reports/bnv/export': xlsx('bieu.xlsx') });
    const file = await exportBnv(2026, false);
    expect(calls[0].query).toEqual({ year: '2026', draft: '1' });
    expect(second.calls[0].query).toEqual({ year: '2026' });
    expect(file.fileName).toBe('bieu.xlsx');
  });

  it('thống kê theo lớp và xuất dùng chung bộ lọc, bỏ q trống', async () => {
    const empty = { year: 2026, rows: [], totals: { vcql: 0, vcqh: 0, vc: 0, nld: 0, total: 0, turns: 0, costVc: 0 } };
    const { calls } = mockApi({ 'GET /training-reports/classes': jsonResponse(200, empty), 'GET /training-reports/classes/export': xlsx('c.xlsx') });
    await getClasses({ year: 2026, typeItemId: 3, q: '' });
    await exportClasses({ year: 2026, typeItemId: 3, q: 'lớp' });
    expect(calls[0].query).toEqual({ year: '2026', typeItemId: '3' });
    expect(calls[1].query).toEqual({ year: '2026', typeItemId: '3', q: 'lớp' });
  });

  it('cấu hình: GET rồi PUT thay toàn bộ kèm version', async () => {
    const config = { typeGroups: [], titles: [], civilServantTypeIds: [], majorityEthnicityIds: [], totalDoctors: null, totalNurses: null, version: 1, unconfigured: { typeGroups: [], titlesWithoutRank: [], titlesWithoutJobGroup: [], civilServantTypes: true, majorityEthnicities: true } };
    const { calls } = mockApi({ 'GET /training-reports/config': jsonResponse(200, config), 'PUT /training-reports/config': jsonResponse(200, { ...config, version: 2 }) });
    const { result } = renderHook(() => useReportConfig(), { wrapper: wrapper(newClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const body: ReportConfigInput = { typeGroups: [], titles: [], civilServantTypeIds: [1], majorityEthnicityIds: [2], totalDoctors: null, totalNurses: 5, version: 1 };
    expect((await putReportConfig(body)).version).toBe(2);
    expect(calls[1].body).toEqual(body);
  });

  it('invalidateReports làm mới báo cáo nhưng giữ nguyên cấu hình', async () => {
    const client = newClient();
    client.setQueryData(reportKeys.bnv(2026), { year: 2026 });
    client.setQueryData(reportKeys.check(2026), { year: 2026 });
    client.setQueryData(reportKeys.config, { version: 1 });
    await invalidateReports(client);
    expect(client.getQueryState(reportKeys.bnv(2026))?.isInvalidated).toBe(true);
    expect(client.getQueryState(reportKeys.check(2026))?.isInvalidated).toBe(true);
    expect(client.getQueryState(reportKeys.config)?.isInvalidated).toBe(false);
  });
});
