import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCourse, createCoursesBulk, exportCourses, getLinkConfig, listCourses, listEmployeeCourses, updateCourse } from './training';
import { mockApi, jsonResponse } from '../test/mockApi';

afterEach(() => vi.unstubAllGlobals());

describe('api/training', () => {
  it('listCourses gửi đúng tham số (bỏ tham số trống, cờ dạng true/false) và đọc totalCost', async () => {
    const { calls } = mockApi({ 'GET /training-courses': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 50, totalCost: 7 }) });
    const page = await listCourses({ q: '', typeItemId: 3, completed: false, includeLeft: true, sort: '-startDate', page: 2 });
    expect(page.totalCost).toBe(7);
    expect(calls[0].query).toEqual({ typeItemId: '3', completed: 'false', includeLeft: 'true', sort: '-startDate', page: '2' });
  });

  it('create/update/employee/link-config dùng đúng đường dẫn và thân', async () => {
    const course = { id: 9, version: 1 };
    const { calls } = mockApi({
      'POST /training-courses': jsonResponse(201, course),
      'PATCH /training-courses/9': jsonResponse(200, course),
      'GET /employees/4/training-courses': jsonResponse(200, { data: [course] }),
      'GET /training/link-config': jsonResponse(200, { data: [{ typeCode: 'CHUYEN_MON' }] }),
    });
    await createCourse({ employeeId: 4, typeItemId: 1, className: 'A' });
    await updateCourse(9, { className: 'B', version: 1 });
    expect(await listEmployeeCourses(4)).toEqual([course]);
    expect(await getLinkConfig()).toEqual([{ typeCode: 'CHUYEN_MON' }]);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /training-courses', 'PATCH /training-courses/9', 'GET /employees/4/training-courses', 'GET /training/link-config',
    ]);
    expect(calls[1].body).toEqual({ className: 'B', version: 1 });
  });

  it('exportCourses không gửi page/pageSize', async () => {
    const { calls } = mockApi({ 'GET /training-courses/export': new Response('x', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="a.xlsx"' } }) });
    const file = await exportCourses({ typeItemId: 2, page: 3, pageSize: 20 });
    expect(file.fileName).toBe('a.xlsx');
    expect(calls[0].query).toEqual({ typeItemId: '2' });
  });

  it('bộ lọc mới (chức danh, loại NV, kinh phí, quy hoạch, phạm vi, năm) lên đúng tham số; planned dạng 1/0', async () => {
    const { calls } = mockApi({ 'GET /training-courses': jsonResponse(200, { data: [], total: 0, page: 1, pageSize: 50, totalCost: 0 }) });
    await listCourses({ professionalTitleId: 4, employeeTypeId: 2, costMin: 1000, planned: false, scope: 'FOREIGN', year: 2026 });
    await listCourses({ planned: true });
    expect(calls[0].query).toEqual({ professionalTitleId: '4', employeeTypeId: '2', costMin: '1000', planned: '0', scope: 'FOREIGN', year: '2026' });
    expect(calls[1].query).toEqual({ planned: '1' });
  });

  it('createCoursesBulk gửi POST /training-courses/bulk với employeeIds và trường mới', async () => {
    const { calls } = mockApi({ 'POST /training-courses/bulk': jsonResponse(201, { created: [5, 6] }) });
    const result = await createCoursesBulk({ employeeIds: [1, 2], typeItemId: 3, className: 'A', scope: 'FOREIGN', foreignContent: 'NGOAI_NGU', costOther: 5, note: 'x' });
    expect(result.created).toEqual([5, 6]);
    expect(calls[0].body).toEqual({ employeeIds: [1, 2], typeItemId: 3, className: 'A', scope: 'FOREIGN', foreignContent: 'NGOAI_NGU', costOther: 5, note: 'x' });
  });
});
