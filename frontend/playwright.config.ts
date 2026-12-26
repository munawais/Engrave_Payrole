import { defineConfig } from '@playwright/test';
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.startsWith('/payroll_test')) throw new Error('TEST_DATABASE_URL must point to a disposable payroll_test database');
export default defineConfig({
  testDir: './e2e', workers: 1, timeout: 60000,
  use: { baseURL: 'http://127.0.0.1:3300', trace: 'retain-on-failure' },
  webServer: [
    { command: 'npm run start:prod', cwd: '../backend', url: 'http://127.0.0.1:3302/api/ready', env: { DATABASE_URL: process.env.TEST_DATABASE_URL, JWT_SECRET: 'browser-test-secret-not-for-production-12345678', PORT: '3302', NODE_ENV: 'test' }, reuseExistingServer: false },
    { command: 'npm run dev -- --webpack --port 3300', url: 'http://127.0.0.1:3300', env: { API_BASE_URL: 'http://127.0.0.1:3302', NEXT_DIST_DIR: '.next/e2e' }, reuseExistingServer: false },
  ],
});
