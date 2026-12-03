import { sql } from 'kysely';
import { getDb } from '../../db/connection';
import { escapeLike } from '../../db/dialect';
import { audit } from '../../lib/audit';
import type { Role, UsersTable } from '../../db/schema';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { Page, PageParams, toPage } from '../../lib/pagination';
import { destroyUserSessions } from '../../middleware/session';
import { hashPassword } from '../auth/password';
import type { Selectable } from 'kysely';

export interface PublicUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

type UserRow = Selectable<UsersTable>;

/** Chuyển dòng DB thành dạng trả ra ngoài — KHÔNG bao giờ có password_hash. */
export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active === 1,
    mustChangePassword: row.must_change_password === 1,
    createdAt: row.created_at,
  };
}

/** Dạng ghi vào nhật ký: không chứa mật khẩu/hash, bỏ thông tin không đổi nghĩa (id, ngày tạo). */
export function auditView(user: PublicUser): Record<string, unknown> {
  return {
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
  };
}

const nowIso = (): string => new Date().toISOString();

export async function listUsers(params: PageParams, q?: string): Promise<Page<PublicUser>> {
  const db = getDb();
  let query = db.selectFrom('users');
  if (q) {
    const pattern = `%${escapeLike(q.toLowerCase())}%`;
    query = query.where((eb) =>
      eb.or([
        sql<boolean>`lower(username) LIKE ${pattern} ESCAPE '\\'`,
        sql<boolean>`lower(full_name) LIKE ${pattern} ESCAPE '\\'`,
      ]),
    );
  }
  const { total } = await query
    .select((eb) => eb.fn.countAll<number>().as('total'))
    .executeTakeFirstOrThrow();
  const rows = await query
    .selectAll()
    .orderBy('username')
    .limit(params.pageSize)
    .offset(params.offset)
    .execute();
  return toPage(rows.map(toPublicUser), Number(total), params);
}

export interface CreateUserInput {
  username: string;
  fullName: string;
  password: string;
  role: Role;
}

export async function createUser(actorId: number, input: CreateUserInput): Promise<PublicUser> {
  const db = getDb();
  const existing = await db
    .selectFrom('users')
    .select('id')
    .where('username', '=', input.username)
    .executeTakeFirst();
  if (existing) throw conflict('Tên đăng nhập đã tồn tại', { username: 'Tên đăng nhập đã tồn tại' });

  const passwordHash = await hashPassword(input.password);
  const row = await db.transaction().execute(async (tx) => {
    const created = await tx
      .insertInto('users')
      .values({
        username: input.username,
        full_name: input.fullName,
        password_hash: passwordHash,
        role: input.role,
        must_change_password: 1,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await audit(tx, {
      userId: actorId,
      action: 'CREATE',
      entity: 'user',
      entityId: created.id,
      after: auditView(toPublicUser(created)),
    });
    return created;
  });
  return toPublicUser(row);
}

export interface UpdateUserInput {
  fullName?: string;
  role?: Role;
  isActive?: boolean;
}

export async function updateUser(
  actorId: number,
  targetId: number,
  input: UpdateUserInput,
): Promise<PublicUser> {
  const result = await getDb()
    .transaction()
    .execute(async (tx) => {
      const target = await tx.selectFrom('users').selectAll().where('id', '=', targetId).executeTakeFirst();
      if (!target) throw notFound('Không tìm thấy tài khoản');

      const losesAdmin =
        target.role === 'ADMIN' &&
        target.is_active === 1 &&
        (input.isActive === false || (input.role !== undefined && input.role !== 'ADMIN'));
      if (losesAdmin) {
        if (targetId === actorId) {
          throw badRequest('Không thể tự khóa hoặc tự hạ quyền chính mình');
        }
        const { admins } = await tx
          .selectFrom('users')
          .select((eb) => eb.fn.countAll<number>().as('admins'))
          .where('role', '=', 'ADMIN')
          .where('is_active', '=', 1)
          .executeTakeFirstOrThrow();
        if (Number(admins) <= 1) throw badRequest('Không thể khóa hoặc hạ quyền ADMIN hoạt động cuối cùng');
      }
      if (targetId === actorId && input.isActive === false) {
        throw badRequest('Không thể tự khóa chính mình');
      }

      const updated = await tx
        .updateTable('users')
        .set({
          ...(input.fullName !== undefined && { full_name: input.fullName }),
          ...(input.role !== undefined && { role: input.role }),
          ...(input.isActive !== undefined && { is_active: input.isActive ? 1 : 0 }),
          updated_at: nowIso(),
        })
        .where('id', '=', targetId)
        .returningAll()
        .executeTakeFirstOrThrow();
      await audit(tx, {
        userId: actorId,
        action: 'UPDATE',
        entity: 'user',
        entityId: targetId,
        before: auditView(toPublicUser(target)),
        after: auditView(toPublicUser(updated)),
      });
      return updated;
    });

  if (input.isActive === false) destroyUserSessions(targetId);
  return toPublicUser(result);
}

/** Đặt lại mật khẩu: bắt đổi ở lần đăng nhập sau, hủy mọi phiên cũ, xóa trạng thái khóa. */
export async function resetPassword(
  actorId: number,
  targetId: number,
  newPassword: string,
): Promise<PublicUser> {
  const passwordHash = await hashPassword(newPassword);
  const row = await getDb()
    .transaction()
    .execute(async (tx) => {
      const before = await tx.selectFrom('users').selectAll().where('id', '=', targetId).executeTakeFirst();
      if (!before) throw notFound('Không tìm thấy tài khoản');
      const updated = await tx
        .updateTable('users')
        .set({
          password_hash: passwordHash,
          must_change_password: 1,
          failed_count: 0,
          locked_until: null,
          updated_at: nowIso(),
        })
        .where('id', '=', targetId)
        .returningAll()
        .executeTakeFirstOrThrow();
      await audit(tx, {
        userId: actorId,
        action: 'UPDATE',
        entity: 'user',
        entityId: targetId,
        before: { ...auditView(toPublicUser(before)), passwordReset: false },
        after: { ...auditView(toPublicUser(updated)), passwordReset: true },
      });
      return updated;
    });
  destroyUserSessions(targetId);
  return toPublicUser(row);
}
