import { sql } from 'kysely';
import { auditViewOf, countEmployeesUsing, countPlanningEntries, isSystemLookupRow } from '../../lib/code-list';
import { conflict } from '../../lib/errors';
import { blockIfUsed, countOf, countRecordsUsingLookupItem as countAllRecordsUsingLookupItem, newOutcome } from '../../lib/purge-helpers';
import { DbRow, PurgeOutcome, registerSoftDeleteEntity, Tx } from '../../lib/soft-delete';
import { countRecordsUsingLookupItem, formatCount } from '../functions/shared';
import { LOOKUP_EMPLOYEE_FIELDS } from './columns';
import { isLookupType, LOOKUP_TYPES } from './types';

const typeLabel = (type: string): string => LOOKUP_TYPES.find((t) => t.type === type)?.label ?? type;

/** Chặn xóa vĩnh viễn khi nhân sự, mục quy hoạch, tiêu chuẩn hoặc bản ghi (kể cả mục đã xóa mềm) còn dùng mục. */
async function purgeLookup(tx: Tx, row: DbRow): Promise<PurgeOutcome> {
  const column = isLookupType(row.type) ? LOOKUP_EMPLOYEE_FIELDS[row.type].column : null;
  const count = (query: ReturnType<typeof sql<{ n: number }>>) => countOf(tx, query);
  const isPosition = row.type === 'POSITION';
  blockIfUsed(`Mục danh mục "${row.name}"`, [
    [column ? await count(sql<{ n: number }>`SELECT COUNT(*) AS n FROM employees WHERE ${sql.ref(column)} = ${row.id}`) : 0, 'hồ sơ nhân sự'],
    [isPosition ? await count(sql<{ n: number }>`SELECT COUNT(*) AS n FROM planning_entries WHERE position_id = ${row.id}`) : 0, 'mục quy hoạch'],
    [isPosition ? await count(sql<{ n: number }>`SELECT COUNT(*) AS n FROM position_standard_groups WHERE position_id = ${row.id}`) : 0, 'nhóm tiêu chuẩn chức vụ'],
    [await countAllRecordsUsingLookupItem(tx, row.type, row.id), 'bản ghi'],
  ]);
  return newOutcome();
}

/** Mục danh mục chung; DELETE đi qua route lồng `/api/lookups/:type/:id` nên không có routePath. */
export function registerLookupEntity(): void {
  registerSoftDeleteEntity({
    entity: 'lookup',
    table: 'lookup_items',
    label: (row) => `${typeLabel(row.type)}: ${row.code} — ${row.name}`,
    confirmText: (row) => String(row.code),
    impact: async (tx, row) => {
      const column = isLookupType(row.type) ? LOOKUP_EMPLOYEE_FIELDS[row.type].column : null;
      const employees = column ? await countEmployeesUsing(tx, column, row.id) : 0;
      const records = await countRecordsUsingLookupItem(tx, row.type, row.id);
      const planning = row.type === 'POSITION' ? await countPlanningEntries(tx, 'position_id', row.id) : 0;
      const planningText = row.type === 'POSITION' ? `, ${formatCount(planning)} mục quy hoạch` : '';
      return `Mục "${row.name}" (${typeLabel(row.type)}). Đang được ${employees} hồ sơ sử dụng, ${formatCount(records)} bản ghi chức năng${planningText}`;
    },
    guardDelete: (row) => {
      if (isSystemLookupRow(row)) throw conflict('Mục hệ thống, không xóa được');
    },
    purge: purgeLookup,
    auditView: (row) => auditViewOf(row, { type: row.type }),
  });
}
