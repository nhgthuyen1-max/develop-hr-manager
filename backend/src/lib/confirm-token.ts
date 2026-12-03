import { createHash, randomBytes } from 'node:crypto';
import type { Kysely, Transaction } from 'kysely';
import type { Database } from '../db/schema';
import { badRequest } from './errors';

export const CONFIRM_TOKEN_TTL_MS = 5 * 60 * 1000;

type Executor = Kysely<Database> | Transaction<Database>;

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export interface TokenScope {
  userId: number;
  entity: string;
  entityId: number;
}

/** Cấp token xóa (32 byte ngẫu nhiên, chỉ lưu hash) gắn với người/đối tượng/chuỗi xác nhận. */
export async function issueConfirmToken(
  db: Executor,
  scope: TokenScope,
  confirmText: string,
): Promise<string> {
  const now = Date.now();
  await db.deleteFrom('delete_tokens').where('expires_at', '<', now - 60 * 60 * 1000).execute();
  const token = randomBytes(32).toString('hex');
  await db
    .insertInto('delete_tokens')
    .values({
      token_hash: hashToken(token),
      user_id: scope.userId,
      entity: scope.entity,
      entity_id: scope.entityId,
      confirm_text: confirmText,
      expires_at: now + CONFIRM_TOKEN_TTL_MS,
    })
    .execute();
  return token;
}

/**
 * Dùng token đúng 1 lần: một câu UPDATE nguyên tử kiểm tra đồng thời token, người, đối tượng,
 * chuỗi xác nhận, hạn và chưa dùng. Gọi trong transaction xóa để xóa lỗi thì token chưa bị đốt.
 * Mọi lý do thất bại đều trả cùng một lỗi 400 (không tiết lộ lý do).
 */
export async function consumeConfirmToken(
  db: Executor,
  token: string,
  scope: TokenScope,
  confirmText: string,
): Promise<void> {
  const now = Date.now();
  const result = await db
    .updateTable('delete_tokens')
    .set({ used_at: now })
    .where('token_hash', '=', hashToken(token))
    .where('user_id', '=', scope.userId)
    .where('entity', '=', scope.entity)
    .where('entity_id', '=', scope.entityId)
    .where('confirm_text', '=', confirmText)
    .where('used_at', 'is', null)
    .where('expires_at', '>', now)
    .executeTakeFirst();
  if (Number(result.numUpdatedRows) !== 1) {
    throw badRequest('Mã xác nhận xóa không hợp lệ, đã hết hạn hoặc chuỗi xác nhận không khớp');
  }
}
