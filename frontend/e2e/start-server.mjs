// Dựng CSDL tạm, seed, ghi mật khẩu admin ngẫu nhiên ra tệp rồi chạy backend đã build.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dataDir = path.join(here, '.data');
const env = {
  ...process.env,
  HOST: '127.0.0.1',
  PORT: process.env.E2E_PORT ?? '8091',
  DATA_DIR: dataDir,
  SESSION_SECRET: 'e2e-session-secret-e2e-session-secret-0123',
  LOG_LEVEL: 'silent',
  FRONTEND_DIST: path.join(root, 'frontend/dist'),
};

rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });
const seedOutput = execFileSync('node', [path.join(root, 'backend/dist/cli.js'), 'seed'], { env, encoding: 'utf8' });
const password = /mật khẩu: (\S+)/.exec(seedOutput)?.[1];
if (!password) throw new Error(`Không đọc được mật khẩu admin từ seed:\n${seedOutput}`);
writeFileSync(path.join(dataDir, 'admin-password.txt'), password);

const server = spawn('node', [path.join(root, 'backend/dist/server.js')], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
