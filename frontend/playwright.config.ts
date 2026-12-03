import { defineConfig } from '@playwright/test';

const PORT = 8091;
// Chromium có sẵn trên máy (không chạy `playwright install`); đặt PW_CHROMIUM_PATH để đổi.
const executablePath = process.env.PW_CHROMIUM_PATH ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  // Một tiến trình, tuần tự: các kịch bản dùng chung một CSDL và nối tiếp nhau.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    locale: 'vi-VN',
    acceptDownloads: true,
    launchOptions: { executablePath, args: ['--no-sandbox'] },
  },
  // Backend thật phục vụ frontend/dist (cần `npm run build` trước), CSDL tạm được seed lại mỗi lần chạy.
  webServer: {
    command: 'node e2e/start-server.mjs',
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { E2E_PORT: String(PORT) },
  },
});
