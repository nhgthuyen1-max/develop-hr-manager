import { readFileSync } from 'node:fs';
import path from 'node:path';
import { request, type APIRequestContext, type FullConfig } from '@playwright/test';
import { ADMIN, DEPARTMENT, UNIT, USER } from './support/accounts';

const HEADERS = { 'X-Requested-With': 'hr-manager' };

async function post(api: APIRequestContext, url: string, data: unknown): Promise<void> {
  const response = await api.post(url, { data, headers: HEADERS });
  if (!response.ok()) throw new Error(`POST ${url} → ${response.status()}: ${await response.text()}`);
}

/** Đổi mật khẩu admin (bắt buộc ở lần đầu) và tạo dữ liệu nền: đơn vị, khoa/phòng, tài khoản USER. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  const seededPassword = readFileSync(path.join(process.cwd(), 'e2e/.data/admin-password.txt'), 'utf8').trim();
  const api = await request.newContext({ baseURL });
  await post(api, '/api/auth/login', { username: ADMIN.username, password: seededPassword });
  await post(api, '/api/auth/change-password', { currentPassword: seededPassword, newPassword: ADMIN.password });
  await post(api, '/api/units', UNIT);
  const units = (await (await api.get('/api/units')).json()) as { data: { id: number; code: string }[] };
  const unitId = units.data.find((u) => u.code === UNIT.code)?.id;
  await post(api, '/api/departments', { ...DEPARTMENT, unitId });
  await post(api, '/api/users', { username: USER.username, fullName: USER.fullName, password: USER.initialPassword, role: 'USER' });
  await api.dispose();

  // Tài khoản mới bị bắt đổi mật khẩu ở lần đăng nhập đầu: làm sẵn để các kịch bản đăng nhập thẳng.
  const userApi = await request.newContext({ baseURL });
  await post(userApi, '/api/auth/login', { username: USER.username, password: USER.initialPassword });
  await post(userApi, '/api/auth/change-password', { currentPassword: USER.initialPassword, newPassword: USER.password });
  await userApi.dispose();
}
