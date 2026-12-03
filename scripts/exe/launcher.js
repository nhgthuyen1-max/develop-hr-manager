// Bộ khởi chạy HR-Manager.exe (Node SEA). Chạy bằng cách bấm đúp:
//  1. lần đầu: tạo .env (SESSION_SECRET ngẫu nhiên), tạo CSDL + tài khoản admin;
//  2. khởi động máy chủ (backend/dist/server.js trong thư mục app\);
//  3. mở trình duyệt tới giao diện.
// Dữ liệu (data\, .env) nằm cạnh tệp exe nên nâng cấp chỉ cần thay thư mục app\ và tệp exe.
'use strict';
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { createRequire } = require('node:module');
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');

const exeDir = path.dirname(process.execPath);
const appDir = path.join(exeDir, 'app');
const say = (msg) => process.stdout.write(`${msg}\n`);

function pause(code) {
  if (process.platform === 'win32' && process.stdin.isTTY) {
    say('\nBấm phím bất kỳ để đóng cửa sổ...');
    spawnSync('cmd', ['/c', 'pause >nul'], { stdio: 'inherit' });
  }
  process.exit(code);
}

function die(msg) {
  process.stderr.write(`\n[LỖI] ${msg}\n`);
  pause(1);
}

function readEnvFile(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });
}

function openBrowser(url) {
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], { stdio: 'ignore', detached: true }).unref();
}

async function waitForPort(port, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await portInUse(port)) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function main() {
  if (process.platform === 'win32') spawnSync('cmd', ['/c', 'chcp 65001 >nul'], { stdio: 'inherit' });
  say('=== HR Manager - Quản lý nhân sự ===');
  if (!fs.existsSync(path.join(appDir, 'backend', 'dist', 'server.js'))) {
    die(`Không thấy thư mục app\\ cạnh tệp exe (${appDir}).\nHãy giải nén TOÀN BỘ tệp zip rồi mới chạy HR-Manager.exe.`);
  }

  process.chdir(exeDir);
  const envFile = path.join(exeDir, '.env');
  let firstRun = false;
  if (!fs.existsSync(envFile)) {
    firstRun = true;
    fs.writeFileSync(
      envFile,
      ['HOST=0.0.0.0', 'PORT=8080', `DATA_DIR=${path.join(exeDir, 'data')}`, `SESSION_SECRET=${crypto.randomBytes(32).toString('hex')}`, 'LOG_LEVEL=info', ''].join('\r\n'),
    );
    say('Đã tạo tệp .env (có thể sửa cổng PORT rồi chạy lại).');
  }
  const env = readEnvFile(envFile);
  const port = Number(env.PORT || 8080);
  const url = `http://localhost:${port}`;

  if (await portInUse(port)) {
    say(`HR Manager đã chạy sẵn tại ${url}, mở trình duyệt.`);
    openBrowser(url);
    return pause(0);
  }

  const req = createRequire(path.join(appDir, 'backend', 'dist', 'server.js'));
  // Tạo CSDL + admin ở lần đầu (cùng việc "cli.js seed").
  const dbExists = fs.existsSync(path.join(env.DATA_DIR || path.join(exeDir, 'data'), 'hr.db'));
  if (firstRun || !dbExists) {
    say('Đang khởi tạo cơ sở dữ liệu...');
    const { loadConfigFromProcess } = req('./config');
    const { openDb, closeDb } = req('./db/connection');
    const { runSeed } = req('./db/seed');
    const config = loadConfigFromProcess();
    openDb(config.dbPath);
    try {
      const lines = await runSeed(config, 'base');
      lines.forEach(say);
      const pw = lines.find((l) => l.includes('mật khẩu:'));
      if (pw) fs.writeFileSync(path.join(exeDir, 'MAT-KHAU-ADMIN.txt'), `${pw}\r\nĐổi mật khẩu ở lần đăng nhập đầu rồi xóa tệp này.\r\n`);
    } finally {
      await closeDb();
    }
  }

  say(`\nĐang khởi động máy chủ tại cổng ${port}...`);
  say('GIỮ cửa sổ này mở trong khi dùng; đóng cửa sổ (hoặc Ctrl+C) để dừng.');
  req('./server.js');
  if (await waitForPort(port, 30000)) {
    say(`\nMở trình duyệt: ${url}`);
    say('Máy khác trong mạng LAN truy cập bằng http://<IP máy này>:' + port);
    openBrowser(url);
  } else {
    say('Máy chủ chưa sẵn sàng sau 30 giây; xem data\\logs\\app.log.');
  }
}

main().catch((err) => die(err instanceof Error ? err.stack || err.message : String(err)));
