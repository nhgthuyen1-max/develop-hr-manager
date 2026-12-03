'use strict';
// In cấu hình đang dùng (từ .env ở thư mục cài đặt) dạng khóa=giá trị để các tệp .cmd đọc.
// Chạy từ thư mục cài đặt:  node scripts\windows\env-info.js
const os = require('node:os');
const path = require('node:path');

function lanAddresses() {
  const found = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) found.push(info.address);
    }
  }
  return found;
}

try {
  const { loadConfigFromProcess } = require(path.join(__dirname, '..', '..', 'backend', 'dist', 'config'));
  const config = loadConfigFromProcess();
  process.stdout.write(`dataDir=${config.dataDir}\nport=${config.port}\nhost=${config.host}\nlanIps=${lanAddresses().join(',')}\n`);
} catch (error) {
  process.stderr.write(`Không đọc được cấu hình: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
