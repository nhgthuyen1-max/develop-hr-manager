import { apiFetch } from './client';
import type { Page } from './employees';
import type { Role as UserRole, User } from './auth';


export const fetchUsers = (q: string, page: number, pageSize: number): Promise<Page<User>> => apiFetch('/users', { query: { q, page, pageSize } });

export interface CreateUserInput {
  username: string;
  fullName: string;
  password: string;
  role: UserRole;
}
export const createUser = (input: CreateUserInput): Promise<User> => apiFetch('/users', { method: 'POST', body: input });
export const updateUser = (id: number, input: { fullName?: string; role?: UserRole; isActive?: boolean }): Promise<User> =>
  apiFetch(`/users/${id}`, { method: 'PATCH', body: input });
export const resetUserPassword = (id: number, newPassword: string): Promise<User> =>
  apiFetch(`/users/${id}/reset-password`, { method: 'POST', body: { newPassword } });
