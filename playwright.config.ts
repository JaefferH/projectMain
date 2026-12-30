import { defineConfig } from '@playwright/test';

/**
 * Drives the production build in a real browser.
 * Set E2E_DATABASE_URL to an empty, throwaway database: the tests write to it.
 * Or set E2E_URL to test an app that is already running on an empty test database.
 */
const url = process.env.E2E_URL ?? 'http://localhost:4173';
const env = { DATABASE_URL: process.env.E2E_DATABASE_URL ?? '', ADMIN_INITIAL_PASSWORD: 'first-admin-pw1', PORT: '5000' };

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: { baseURL: url, locale: 'en-GB' },
  webServer: process.env.E2E_URL ? undefined : [
    { command: 'npm --prefix server run build && npm --prefix server run db:migrate && npm --prefix server run db:seed && npm --prefix server start', url: 'http://localhost:5000/api/health', env, timeout: 120_000 },
    { command: 'npm run build && npx vite preview --port 4173 --strictPort', url, timeout: 120_000 },
  ],
});
