import type { Kysely, Transaction } from 'kysely';
import type { Database } from '../db/schema';

/**
 * Kysely không kiểu cho các đoạn truy vấn dựng theo bảng/cột động (đã được cố định trong mã,
 * không lấy từ request). Chỉ dùng khi kiểu tĩnh của `Database` không diễn đạt được.
 */
export const untyped = (db: Kysely<Database> | Transaction<Database>): Kysely<any> => db as unknown as Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
