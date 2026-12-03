import { apiFetch } from './client';

export type Role = 'ADMIN' | 'USER';

export interface User {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

export const fetchMe = async (): Promise<User> => (await apiFetch<{ user: User }>('/auth/me')).user;

export const login = async (username: string, password: string): Promise<User> =>
  (await apiFetch<{ user: User }>('/auth/login', { method: 'POST', body: { username, password } })).user;

export const logout = (): Promise<void> => apiFetch<void>('/auth/logout', { method: 'POST' });

export const changePassword = async (currentPassword: string, newPassword: string): Promise<User> =>
  (await apiFetch<{ user: User }>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } })).user;
