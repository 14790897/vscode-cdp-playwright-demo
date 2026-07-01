import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  workers: 1,
  reporter: 'list',
  projects: [
    {
      name: 'electron-launch',
      testMatch: 'electron-launch.spec.ts',
    },
    {
      name: 'vscode-cdp',
      testMatch: 'vscode-cdp.spec.ts',
    },
  ],
});
