import { badRequest } from '../../lib/errors';
import type { Tx } from '../../lib/soft-delete';
import { CERT_FUNCTION_NAME, findCertSource } from '../planning/cert-source';
import { findMajorSource } from '../planning/major-source';
import type { GroupDto } from './groups-store';
import type { ProOptionInput } from './schemas';

const MAX_CERTS_PER_GROUP = 3;

const fieldError = (key: string, message: string) => badRequest(message, { [key]: message });

/** Mục phải thuộc danh mục của trường nguồn và đã được xếp bậc; trả về lỗi theo trường nếu sai. */
export async function assertRankedItems(tx: Tx, criterion: 'PRO' | 'POLITICAL', label: string, key: string, itemIds: number[]): Promise<void> {
  if (itemIds.length === 0) return;
  const source = await tx.selectFrom('criteria_sources').select('criterion').where('criterion', '=', criterion).executeTakeFirst();
  if (!source) throw fieldError(key, `Chưa đặt nguồn tiêu chí "${label}"`);
  const ranked = await tx.selectFrom('criteria_item_ranks as r')
    .innerJoin('function_catalog_items as i', 'i.id', 'r.catalog_item_id')
    .select('r.catalog_item_id').where('r.criterion', '=', criterion).where('i.deleted_at', 'is', null).where('r.catalog_item_id', 'in', itemIds).execute();
  if (ranked.length !== new Set(itemIds).size) throw fieldError(key, 'Chỉ chọn mục đã được xếp bậc');
}

/** Kiểm tra từng nhóm chứng chỉ (≤ 3, không trùng) và giữa 2 nhóm (không trùng); lỗi trả theo tên trường. */
export function assertCertGroups(input: { certAnyItemIds: number[]; certAllItemIds: number[] }): { any: number[]; all: number[] } {
  const groups = [['certAnyItemIds', input.certAnyItemIds], ['certAllItemIds', input.certAllItemIds]] as const;
  for (const [key, ids] of groups) {
    if (ids.length > MAX_CERTS_PER_GROUP) throw fieldError(key, `Tối đa ${MAX_CERTS_PER_GROUP} chứng chỉ`);
    if (new Set(ids).size !== ids.length) throw fieldError(key, 'Chứng chỉ bị trùng trong nhóm');
  }
  const inAny = new Set(input.certAnyItemIds);
  if (input.certAllItemIds.some((id) => inAny.has(id))) throw fieldError('certAllItemIds', 'Chứng chỉ không được nằm ở cả 2 nhóm');
  return { any: input.certAnyItemIds, all: input.certAllItemIds };
}

/**
 * Chứng chỉ không cần xếp bậc: chỉ cần thuộc danh mục của chức năng "Chứng chỉ quản lý" (xem `findCertSource`) và chưa xóa.
 * Mục đang ẩn chỉ được giữ nếu tiêu chuẩn đã có sẵn mục đó.
 */
export async function assertCertItems(tx: Tx, key: string, itemIds: number[], alreadyChosen: ReadonlySet<number>): Promise<void> {
  if (itemIds.length === 0) return;
  const source = await findCertSource(tx);
  if (!source) throw fieldError(key, `Chưa có chức năng "${CERT_FUNCTION_NAME}"`);
  const rows = await tx.selectFrom('function_catalog_items').select(['id', 'is_active'])
    .where('catalog_id', '=', source.catalogId).where('deleted_at', 'is', null).where('id', 'in', itemIds).execute();
  if (rows.length !== itemIds.length) throw fieldError(key, 'Chứng chỉ phải thuộc danh mục nguồn và chưa bị xóa');
  if (rows.some((r) => r.is_active !== 1 && !alreadyChosen.has(r.id))) throw fieldError(key, 'Chứng chỉ đang ẩn, không thể chọn thêm');
}

const sameSet = (a: number[], b: number[]): boolean => a.length === b.length && a.every((id) => b.includes(id));

/** Chuyên ngành của 1 phương án: không trùng, thuộc danh mục nguồn (chưa xóa); mục đang ẩn chỉ được giữ nếu phương án đã có mục đó. */
async function assertMajors(tx: Tx, key: string, ids: number[], alreadyChosen: ReadonlySet<number>): Promise<void> {
  if (new Set(ids).size !== ids.length) throw fieldError(key, 'Chuyên ngành bị trùng trong danh sách');
  const source = await findMajorSource(tx);
  if (source.status === 'NO_PRO_SOURCE') throw fieldError(key, 'Chưa đặt nguồn Trình độ chuyên môn');
  if (source.status === 'NO_MAJOR_FIELD' || source.catalogId === null) throw fieldError(key, 'Chưa có danh mục "Chuyên ngành" trong chức năng nguồn');
  const rows = await tx.selectFrom('function_catalog_items').select(['id', 'is_active'])
    .where('catalog_id', '=', source.catalogId).where('deleted_at', 'is', null).where('id', 'in', ids).execute();
  if (rows.length !== ids.length) throw fieldError(key, 'Chuyên ngành phải thuộc danh mục nguồn và chưa bị xóa');
  if (rows.some((r) => r.is_active !== 1 && !alreadyChosen.has(r.id))) throw fieldError(key, 'Chuyên ngành đang ẩn, không thể chọn thêm');
}

/** Phương án trình độ: ≤ 2 (schema), PA2 khác PA1, trình độ đã xếp bậc, chuyên ngành hợp lệ. */
export async function assertProOptions(tx: Tx, options: ProOptionInput[], before: GroupDto | null): Promise<void> {
  if (options.length === 2 && options[0].minItemId === options[1].minItemId && sameSet(options[0].majorItemIds, options[1].majorItemIds)) {
    throw fieldError('proOptions.1', 'Trình độ thứ hai phải khác trình độ thứ nhất');
  }
  const previousMajors = new Set((before?.proOptions ?? []).flatMap((o) => o.majorItemIds));
  for (const [index, option] of options.entries()) {
    await assertRankedItems(tx, 'PRO', 'Trình độ chuyên môn', `proOptions.${index}.minItemId`, [option.minItemId]);
    if (option.majorItemIds.length > 0) await assertMajors(tx, `proOptions.${index}.majorItemIds`, option.majorItemIds, previousMajors);
  }
}
