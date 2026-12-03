'use strict';
// Đăng ký "HR Manager" làm Windows service bằng node-windows (tự khởi động, tự chạy lại khi lỗi).
// Chạy lại khi service đã có thì chỉ báo và thoát 0 (idempotent). Cần quyền Administrator.
const path = require('node:path');
const { Service } = require('node-windows');
const { loadConfigFromProcess } = require(path.join(__dirname, '..', '..', 'backend', 'dist', 'config'));

const root = path.resolve(__dirname, '..', '..');
const config = loadConfigFromProcess();

const service = new Service({
  name: 'HR Manager',
  description: 'Phân hệ quản lý thông tin nhân sự (HR Manager)',
  script: path.join(root, 'backend', 'dist', 'server.js'),
  workingDirectory: root,
  logpath: config.logsDir,
  maxRestarts: 10,
  wait: 2,
  grow: 0.5,
});
// Tệp của service nằm ở <thư mục cài đặt>\daemon để nâng cấp (thay backend, frontend…) không làm mất.
service.directory(root);

const giveUp = setTimeout(() => {
  process.stderr.write('Quá thời gian chờ cài service.\n');
  process.exit(1);
}, 60000);

const done = (code, message) => {
  clearTimeout(giveUp);
  (code === 0 ? process.stdout : process.stderr).write(`${message}\n`);
  process.exit(code);
};

service.on('install', () => done(0, 'Đã cài service "HR Manager".'));
service.on('alreadyinstalled', () => done(0, 'Service "HR Manager" đã được cài trước đó, giữ nguyên.'));
service.on('invalidinstallation', () => done(1, 'Cài đặt service không hợp lệ: thiếu tệp trong thư mục daemon. Chạy uninstall.cmd rồi install.cmd.'));
service.on('error', (error) => done(1, `Lỗi cài service: ${error}`));

service.install();
