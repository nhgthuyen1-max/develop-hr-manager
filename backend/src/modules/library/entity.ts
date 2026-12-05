import { Kysely, sql, Transaction } from 'kysely';
import type { Database } from '../../db/schema';
import { conflict } from '../../lib/errors';
import { blockIfUsed, countOf, newOutcome } from '../../lib/purge-helpers';
import { registerSoftDeleteEntity } from '../../lib/soft-delete';

/** Số mục quy hoạch (chưa xóa) đang dùng tệp thư viện. */
export async function countLibraryFileUsage(
  db: Kysely<Database> | Transaction<Database>,
  fileId: number,
): Promise<number> {
  const { rows } = await sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM planning_entries WHERE library_file_id = ${fileId} AND deleted_at IS NULL`.execute(db);
  return rows[0].n;
}

export const libraryDisplayName = (row: { display_name: string | null; original_name: string }): string =>
  row.display_name ?? row.original_name;

export function registerLibraryEntity(): void {
  registerSoftDeleteEntity({
    entity: 'libraryFile',
    table: 'library_files',
    routePath: 'library',
    label: (row) => libraryDisplayName({ display_name: row.display_name, original_name: row.original_name }),
    confirmText: (row) => String(row.id),
    impact: async (tx, row) => {
      const used = await countLibraryFileUsage(tx, row.id);
      return `Tệp "${libraryDisplayName({ display_name: row.display_name, original_name: row.original_name })}" đang được ${used} mục quy hoạch sử dụng`;
    },
    onDelete: async (tx, row) => {
      const used = await countLibraryFileUsage(tx, row.id);
      if (used > 0) throw conflict(`Tệp đang được ${used} mục quy hoạch sử dụng, không thể xóa`);
    },
    purge: async (tx, row) => {
      const planning = await countOf(tx, sql<{ n: number }>`SELECT COUNT(*) AS n FROM planning_entries WHERE library_file_id = ${row.id}`);
      blockIfUsed(`Tệp "${libraryDisplayName({ display_name: row.display_name, original_name: row.original_name })}"`, [[planning, 'mục quy hoạch (kể cả đã xóa)']]);
      const outcome = newOutcome();
      outcome.files.push({ kind: 'LIBRARY', uuid: row.uuid });
      return outcome;
    },
    canRestore: async (tx, row) => {
      const { rows } = await sql`
        SELECT 1 FROM library_files WHERE sha256 = ${row.sha256} AND deleted_at IS NULL AND id <> ${row.id}`.execute(tx);
      if (rows.length > 0) throw conflict('Đã có tệp khác cùng nội dung trong thư viện, không thể khôi phục');
    },
    auditView: (row) => ({
      uuid: row.uuid,
      originalName: row.original_name,
      displayName: row.display_name ?? null,
      size: row.size,
      sha256: row.sha256,
    }),
  });
}
