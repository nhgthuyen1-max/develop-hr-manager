#!/usr/bin/env node
// Kiểm tra bản release bằng cách giải nén zip vào thư mục tạm rồi chạy server THẬT từ đó (phần Node của B20).
//   node scripts/verify-release.mjs [--zip <đường dẫn>] [--node <node.exe/node>]
// Không kiểm được các tệp .cmd (cần Windows). Thoát mã 1 nếu có bước hỏng.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const zipPath = path.resolve(option('--zip') ?? path.join(root, 'release', `hr-manager-${version}.zip`));
const nodeBin = option('--node') ?? process.execPath;

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures += 1;
  process.stdout.write(`${ok ? 'OK  ' : 'FAIL'} ${name}${!ok && detail ? ` -> ${detail}` : ''}\n`);
}

async function extract(target) {
  const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
  for (const entry of Object.values(zip.files)) {
    const destination = path.join(target, entry.name);
    if (path.relative(target, destination).startsWith('..')) throw new Error(`Đường dẫn zip không an toàn: ${entry.name}`);
    if (entry.dir) fs.mkdirSync(destination, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, await entry.async('nodebuffer'));
    }
  }
}

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  if (!fs.existsSync(zipPath)) throw new Error(`Không thấy ${zipPath}. Chạy "npm run release" trước.`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-release-verify-'));
  await extract(work);
  const dir = path.join(work, `hr-manager-${version}`);
  const dataDir = path.join(work, 'data');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, SESSION_SECRET: randomBytes(32).toString('hex'), LOG_LEVEL: 'warn', NODE_ENV: 'production' };
  delete env.FRONTEND_DIST;
  const cli = (...cliArgs) => spawnSync(nodeBin, [path.join(dir, 'backend', 'dist', 'cli.js'), ...cliArgs], { cwd: dir, env, encoding: 'utf8' });

  process.stdout.write(`Node: ${spawnSync(nodeBin, ['-v'], { encoding: 'utf8' }).stdout.trim()}; thư mục giải nén: ${dir}\n`);
  for (const file of ['backend/dist/server.js', 'backend/dist/cli.js', 'frontend/dist/index.html', 'node_modules/better-sqlite3/package.json', 'backend/node_modules/express/package.json', 'node_modules/node-windows/package.json', '.env.example', 'package.json']) {
    check(`có ${file}`, fs.existsSync(path.join(dir, file)));
  }
  for (const cmd of ['install', 'uninstall', 'backup-now', 'restore', 'nssm-install', '_common']) {
    const text = fs.readFileSync(path.join(dir, 'scripts', 'windows', `${cmd}.cmd`), 'utf8');
    check(`${cmd}.cmd dùng CRLF`, !/[^\r]\n/.test(text));
  }

  let server = null;
  const start = async () => {
    server = spawn(nodeBin, [path.join(dir, 'backend', 'dist', 'server.js')], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    server.stdout.on('data', (chunk) => (log += chunk));
    server.stderr.on('data', (chunk) => (log += chunk));
    for (let i = 0; i < 100; i += 1) {
      if (server.exitCode !== null) throw new Error(`Server thoát sớm (${server.exitCode}): ${log}`);
      try {
        const res = await fetch(`${base}/api/health`);
        if (res.ok) return;
      } catch {
        // chưa lắng nghe
      }
      await sleep(200);
    }
    throw new Error(`Server không sẵn sàng: ${log}`);
  };
  const stop = async () => {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    await exited;
  };
  const json = async (url, init) => (await fetch(`${base}${url}`, init)).json();

  try {
    const seed = cli('seed');
    const password = /mật khẩu: (\S+)/.exec(seed.stdout)?.[1];
    check('cli seed tạo admin', seed.status === 0 && Boolean(password), seed.stderr);
    const seedAgain = cli('seed');
    check('cli seed chạy lại không lỗi, giữ admin', seedAgain.status === 0 && /đã có/.test(seedAgain.stdout), seedAgain.stderr);

    await start();
    const health = await json('/api/health');
    check('/api/health ok + db ok + OPEN', health.status === 'ok' && health.db === 'ok' && health.maintenance === 'OPEN', JSON.stringify(health));
    const home = await fetch(`${base}/`);
    const html = await home.text();
    check('GET / trả index.html của frontend', home.ok && html.includes('<div id="root"'));
    const spa = await fetch(`${base}/employees`);
    check('route SPA /employees trả index.html', spa.ok && (await spa.text()).includes('<div id="root"'));
    const asset = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
    const assetRes = asset ? await fetch(`${base}${asset}`) : null;
    check('tệp tĩnh /assets/*.js phục vụ được', Boolean(assetRes?.ok), asset);
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'hr-manager' },
      body: JSON.stringify({ username: 'admin', password }),
    });
    const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    check('đăng nhập admin bằng mật khẩu seed', login.ok && cookie !== '', String(login.status));
    const me = await json('/api/auth/me', { headers: { Cookie: cookie } });
    check('/api/auth/me trả admin', me.user?.username === 'admin', JSON.stringify(me));
    const whileRunning = cli('backup');
    check('cli backup khi server đang chạy (không dừng dịch vụ)', whileRunning.status === 0, whileRunning.stderr);
    await stop();

    const manual = cli('backup');
    const backupFile = fs.readdirSync(path.join(dataDir, 'backups')).filter((n) => n.endsWith('.db')).sort().at(-1);
    check('cli backup (backup-now.cmd) tạo tệp .db', manual.status === 0 && Boolean(backupFile), manual.stderr);

    const marker = path.join(dataDir, 'RESTORE_REQUIRED.json');
    fs.writeFileSync(marker, JSON.stringify({ jobId: 'x', backupPath: path.join(dataDir, 'backups', backupFile), failedDbPath: '', at: new Date().toISOString() }));
    await start();
    check('có RESTORE_REQUIRED.json -> health báo bảo trì', (await json('/api/health')).maintenance !== 'OPEN');
    await stop();

    const bad = path.join(work, 'khong-phai-db.db');
    fs.writeFileSync(bad, randomBytes(8192));
    const rejected = cli('restore', bad);
    check('cli restore từ chối tệp hỏng, giữ nguyên marker và hr.db', rejected.status === 1 && fs.existsSync(marker) && !fs.existsSync(`${path.join(dataDir, 'hr.db')}.before-restore`));

    const restored = cli('restore', path.join(dataDir, 'backups', backupFile));
    check('cli restore (restore.cmd) thành công + integrity_check ok', restored.status === 0 && /integrity_check = ok/.test(restored.stdout), restored.stderr);
    check('RESTORE_REQUIRED.json đã bị xóa', !fs.existsSync(marker));
    check('hr.db cũ được giữ thành hr.db.before-restore', fs.existsSync(path.join(dataDir, 'hr.db.before-restore')));
    const restoredAgain = cli('restore', path.join(dataDir, 'backups', backupFile));
    check('cli restore chạy lại không lỗi', restoredAgain.status === 0, restoredAgain.stderr);

    await start();
    const after = await json('/api/health');
    check('sau khôi phục health OPEN', after.maintenance === 'OPEN' && after.db === 'ok', JSON.stringify(after));
    await stop();
  } finally {
    if (server && server.exitCode === null) server.kill('SIGKILL');
    fs.rmSync(work, { recursive: true, force: true });
  }
  process.stdout.write(failures === 0 ? '\nTất cả kiểm tra phần Node đều đạt.\n' : `\n${failures} kiểm tra thất bại.\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
