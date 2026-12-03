import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ConfigError, parseConfig } from '../src/config';
import { createLogger } from '../src/logger';

const SECRET = 'x'.repeat(40);
let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-b01-'));
});
afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function makeApp(frontendDist: string) {
  const config = parseConfig({
    SESSION_SECRET: SECRET,
    DATA_DIR: path.join(tmp, 'data'),
    FRONTEND_DIST: frontendDist,
  });
  return createApp({ config, logger: pino({ level: 'silent' }) });
}

describe('B01 khung Express', () => {
  it('GET /api/health trả 200', async () => {
    const res = await request(makeApp(path.join(tmp, 'none'))).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('/api/xyz trả 404 đúng định dạng lỗi', async () => {
    const res = await request(makeApp(path.join(tmp, 'none'))).get('/api/xyz');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(typeof res.body.error.message).toBe('string');
    expect(res.body.error.stack).toBeUndefined();
  });

  it('JSON sai cú pháp trả 400, không lộ stack', async () => {
    const res = await request(makeApp(path.join(tmp, 'none')))
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('route ngoài /api trả index.html khi frontend/dist tồn tại', async () => {
    const dist = path.join(tmp, 'dist');
    fs.mkdirSync(dist, { recursive: true });
    fs.writeFileSync(path.join(dist, 'index.html'), '<html>SPA</html>');
    const app = makeApp(dist);
    const res = await request(app).get('/employees/12');
    expect(res.status).toBe(200);
    expect(res.text).toContain('SPA');
    // /api vẫn là JSON 404, không bị fallback
    expect((await request(app).get('/api/xyz')).status).toBe(404);
  });

  it('route ngoài /api trả 404 khi chưa có frontend/dist', async () => {
    const res = await request(makeApp(path.join(tmp, 'missing'))).get('/employees');
    expect(res.status).toBe(404);
  });
});

describe('B01 cấu hình & log', () => {
  it('thiếu SESSION_SECRET ném ConfigError', () => {
    expect(() => parseConfig({})).toThrow(ConfigError);
    expect(() => parseConfig({ SESSION_SECRET: 'ngan' })).toThrow(/32/);
  });

  it('server thoát mã 1 kèm thông báo khi thiếu SESSION_SECRET', () => {
    const env = { ...process.env, DATA_DIR: path.join(tmp, 'd2') };
    delete env.SESSION_SECRET;
    const res = spawnSync(
      process.execPath,
      [path.join(path.dirname(require.resolve('tsx/package.json')), 'dist/cli.mjs'), 'src/server.ts'],
      { cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8', timeout: 30000 },
    );
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('SESSION_SECRET');
  });

  it('logger ghi ra DATA_DIR/logs/app.log', () => {
    const logsDir = path.join(tmp, 'data', 'logs');
    const logger = createLogger({ logsDir, logLevel: 'info' });
    logger.info('xin chao');
    const content = fs.readFileSync(path.join(logsDir, 'app.log'), 'utf8');
    expect(content).toContain('xin chao');
  });
});
