import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runQtctConversion } from '../src/conversions/qtct-chuc-vu';
import { getDb } from '../src/db/connection';
import { seedFunctions } from '../src/db/seed/base';
import { createTestContext, TestContext } from './helpers';

/** QA lần 2 cho QH-F-M1: cột Chức vụ/Chức danh của QTCT hiện ở bảng (cài mới và sau chuyển đổi). */
let ctx: TestContext;
beforeEach(async () => { ctx = await createTestContext(); });
afterEach(async () => { await ctx.cleanup(); });

const flags = async (fnId: number) => Object.fromEntries((await getDb().selectFrom('function_fields').select(['key', 'show_in_list', 'type']).where('function_id', '=', fnId).execute()).map((f) => [f.key, f.show_in_list]));

describe('QA QH-F-M1', () => {
  it('seed cài mới: chuc_vu, chuc_danh hiện ở bảng; so_qd, ngay_qd ẩn; bốn trường đầu vẫn hiện', async () => {
    await seedFunctions();
    const fn = await getDb().selectFrom('functions').select('id').where('code', '=', 'qua_trinh_cong_tac').executeTakeFirstOrThrow();
    const f = await flags(fn.id);
    expect(f).toMatchObject({ loai: 1, tu_ngay: 1, den_ngay: 1, noi_cong_tac: 1, chuc_vu: 1, chuc_danh: 1, so_qd: 0, ngay_qd: 0 });
    // Chức năng khác giữ quy tắc cũ (4 trường đầu)
    const others = await getDb().selectFrom('function_fields as f').innerJoin('functions as fn', 'fn.id', 'f.function_id')
      .select(['fn.code', 'f.sort_order', 'f.show_in_list']).where('fn.code', '!=', 'qua_trinh_cong_tac').execute();
    for (const r of others) expect(r.show_in_list).toBe(r.sort_order <= 4 ? 1 : 0);
  });

  it('chuyển đổi DB cũ: chuc_vu và Chức danh mới hiện ở bảng, ghi cũ hiện, khóa khác không đổi', async () => {
    const db = getDb();
    const fn = await db.insertInto('functions').values({ code: 'qua_trinh_cong_tac', name: 'QTCT' }).returning('id').executeTakeFirstOrThrow();
    for (const [i, key] of ['tu_ngay', 'chuc_vu', 'so_qd'].entries()) {
      await db.insertInto('function_fields').values({ function_id: fn.id, key, label: key, type: key === 'tu_ngay' ? 'date' : 'text', sort_order: (i + 1) * 10, filterable: 0, options: '{}' }).execute();
    }
    expect((await runQtctConversion()).status).toBe('DONE');
    const f = await flags(fn.id);
    expect(f).toMatchObject({ tu_ngay: 0, chuc_vu: 1, chuc_vu_ghi_cu: 1, chuc_danh: 1, so_qd: 0 });
  });
});
