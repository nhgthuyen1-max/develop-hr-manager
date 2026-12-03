import type { CodeListSpec } from '../../lib/code-list';

/** Mã duy nhất theo (type, code) — các loại danh mục có thể trùng mã với nhau. */
export const LOOKUP_SPEC: CodeListSpec = { table: 'lookup_items', entity: 'lookup', uniqueScope: ['type'] };
