import { auditViewOf, countEmployeesUsing } from '../../lib/code-list';
import { registerSoftDeleteEntity } from '../../lib/soft-delete';
import { countRecordsUsingLookupItem, formatCount } from '../functions/shared';
import { LOOKUP_EMPLOYEE_FIELDS } from './columns';
import { isLookupType, LOOKUP_TYPES } from './types';

const typeLabel = (type: string): string => LOOKUP_TYPES.find((t) => t.type === type)?.label ?? type;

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
      return `Mục "${row.name}" (${typeLabel(row.type)}). Đang được ${employees} hồ sơ sử dụng, ${formatCount(records)} bản ghi chức năng`;
    },
    auditView: (row) => auditViewOf(row, { type: row.type }),
  });
}
