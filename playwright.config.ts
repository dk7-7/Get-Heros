import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: 'http://127.0.0.1:3001',
    headless: true,
    channel: 'msedge',
  },
});
