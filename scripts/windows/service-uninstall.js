'use strict';
// Gỡ service "HR Manager" do service-install.js tạo. Chưa cài thì thoát 0 (idempotent). Cần quyền Administrator.
const path = require('node:path');
const { Service } = require('node-windows');

const root = path.resolve(__dirname, '..', '..');
const service = new Service({ name: 'HR Manager', script: path.join(root, 'backend', 'dist', 'server.js') });
service.directory(root);

const giveUp = setTimeout(() => {
  process.stderr.write('Quá thời gian chờ gỡ service.\n');
  process.exit(1);
}, 60000);

const done = (code, message) => {
  clearTimeout(giveUp);
  (code === 0 ? process.stdout : process.stderr).write(`${message}\n`);
  process.exit(code);
};

service.on('uninstall', () => done(0, 'Đã gỡ service "HR Manager".'));
service.on('alreadyuninstalled', () => done(0, 'Service "HR Manager" chưa được cài, không cần gỡ.'));
service.on('error', (error) => done(1, `Lỗi gỡ service: ${error}`));

service.uninstall();
