import { createHash } from 'node:crypto';
import path from 'node:path';
import { Selectable, sql } from 'kysely';
import type { AppConfig } from '../../config';
import { getDb } from '../../db/connection';
import type { LibraryFilesTable } from '../../db/schema';
import { audit } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { cleanOriginalName, removeStoredFile, UploadedFile, validateUpload, writeStoredFile } from '../../lib/files';
import { normalize } from '../../lib/normalize';
import type { PageParams } from '../../lib/pagination';
import { libraryDisplayName } from './entity';

type LibraryRow = Pick<
  Selectable<LibraryFilesTable>,
  'id' | 'uuid' | 'original_name' | 'display_name' | 'mime' | 'size' | 'sha256' | 'version' | 'created_at'
>;

const COLUMNS = ['id', 'uuid', 'original_name', 'display_name', 'mime', 'size', 'sha256', 'version', 'created_at'] as const;

export interface LibraryItem {
  id: number;
  name: string;
  originalName: string;
  displayName: string | null;
  mime: string;
  size: number;
  version: number;
  createdAt: string;
}

export function toLibraryItem(row: LibraryRow): LibraryItem {
  return {
    id: row.id,
    name: libraryDisplayName(row),
    originalName: row.original_name,
    displayName: row.display_name,
    mime: row.mime,
    size: row.size,
    version: row.version,
    createdAt: row.created_at,
  };
}

const buildSearchText = (originalName: string, displayName: string | null): string =>
  normalize(`${displayName ?? ''} ${originalName}`);

const findActiveBySha = (sha256: string) =>
  getDb().selectFrom('library_files').select('id').where('sha256', '=', sha256).where('deleted_at', 'is', null).executeTakeFirst();

/** Thêm tệp vào thư viện; cùng nội dung (SHA-256) với tệp chưa xóa → trả tệp cũ (`duplicate: true`). */
export async function addLibraryFile(
  config: Pick<AppConfig, 'uploadsDir'>,
  file: UploadedFile | undefined,
  userId: number,
): Promise<{ id: number; duplicate: boolean }> {
  const upload = validateUpload(file, 'LIBRARY');
  const buffer = (file as UploadedFile).buffer;
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const existing = await findActiveBySha(sha256);
  if (existing) return { id: existing.id, duplicate: true };

  const uuid = writeStoredFile(config, 'LIBRARY', buffer);
  try {
    const id = await getDb()
      .transaction()
      .execute(async (tx) => {
        const row = await tx
          .insertInto('library_files')
          .values({
            uuid,
            original_name: upload.originalName,
            mime: upload.mime,
            size: upload.size,
            sha256,
            search_text: buildSearchText(upload.originalName, null),
            created_by: userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await audit(tx, {
          userId,
          action: 'CREATE',
          entity: 'libraryFile',
          entityId: row.id,
          after: { originalName: upload.originalName, size: upload.size, sha256 },
        });
        return row.id;
      });
    return { id, duplicate: false };
  } catch (err) {
    removeStoredFile(config, 'LIBRARY', uuid);
    if (isUniqueViolation(err)) {
      const raced = await findActiveBySha(sha256); // tải lên đồng thời cùng nội dung
      if (raced) return { id: raced.id, duplicate: true };
    }
    throw err;
  }
}

const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listLibraryFiles(query: string | undefined, params: PageParams) {
  const needle = query ? normalize(query) : '';
  let base = getDb().selectFrom('library_files').where('deleted_at', 'is', null);
  if (needle) base = base.where(sql<boolean>`search_text LIKE ${`%${escapeLike(needle)}%`} ESCAPE '\\'`);
  const total = await base.select(sql<number>`COUNT(*)`.as('n')).executeTakeFirstOrThrow();
  const rows = await base
    .select([...COLUMNS])
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .limit(params.pageSize)
    .offset(params.offset)
    .execute();
  return { data: rows.map(toLibraryItem), total: total.n, page: params.page, pageSize: params.pageSize };
}

export async function getLibraryFile(id: number) {
  const row = await getDb()
    .selectFrom('library_files')
    .select([...COLUMNS])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!row) throw notFound('Không tìm thấy tệp trong thư viện');
  return row;
}

/** Tên tải xuống: tên hiển thị, thêm phần mở rộng gốc nếu tên hiển thị không có. */
export function downloadName(row: LibraryRow): string {
  const name = libraryDisplayName(row);
  const extension = path.extname(row.original_name);
  return path.extname(name).toLowerCase() === extension.toLowerCase() ? name : `${name}${extension}`;
}

/** ADMIN đổi tên hiển thị (null/rỗng = về tên gốc); `version` cũ → 409. */
export async function renameLibraryFile(id: number, displayName: string | null, version: number, userId: number) {
  const cleaned = displayName === null ? '' : cleanOriginalName(displayName);
  if (displayName !== null && displayName.trim() !== '' && cleaned === '') throw badRequest('Tên không hợp lệ', { displayName: 'Tên không hợp lệ' });
  if (cleaned.length > 255) throw badRequest('Tên quá dài (tối đa 255 ký tự)', { displayName: 'Tên quá dài (tối đa 255 ký tự)' });
  const next = cleaned === '' ? null : cleaned;
  return getDb()
    .transaction()
    .execute(async (tx) => {
      const current = await tx
        .selectFrom('library_files')
        .select([...COLUMNS])
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!current) throw notFound('Không tìm thấy tệp trong thư viện');
      if (current.version !== version) throw conflict('Tệp đã được người khác thay đổi, hãy tải lại', undefined, 'VERSION_CONFLICT');
      const updated = await tx
        .updateTable('library_files')
        .set({
          display_name: next,
          search_text: buildSearchText(current.original_name, next),
          version: current.version + 1,
          updated_at: new Date().toISOString(),
          updated_by: userId,
        })
        .where('id', '=', id)
        .returning([...COLUMNS])
        .executeTakeFirstOrThrow();
      await audit(tx, {
        userId,
        action: 'UPDATE',
        entity: 'libraryFile',
        entityId: id,
        before: { displayName: current.display_name },
        after: { displayName: next },
      });
      return toLibraryItem(updated);
    });
}
