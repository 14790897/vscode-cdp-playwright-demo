/**
 * Generic Electron app test via Playwright _electron.launch().
 *
 * Since Playwright 1.58+ (PR #39012), _electron.launch() uses
 * app.commandLine.appendSwitch() instead of the removed
 * --remote-debugging-port CLI flag.  One-line launch + cleanup.
 *
 * This works with ANY standard Electron app.
 * Run: npx playwright test --project=electron-launch
 */
import { _electron as electron, test, expect } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { resolve } from 'node:path';

const FIXTURE_DIR = resolve(__dirname, '..', 'fixtures', 'hello-electron');

test.describe('Electron _electron.launch()', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;

    electronApp = await electron.launch({
      args: [FIXTURE_DIR],
      env,
      chromiumSandbox: false,
    });
    page = await electronApp.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // Wait for app to fully render
    await expect(page.locator('h1').first()).toBeVisible({
      timeout: 30_000,
    });
    console.log('[test] App ready');
  }, 60_000);

  test.afterAll(async () => {
    await electronApp?.close().catch(() => {});
  });

  test('window opens and renders', async () => {
    // Verify page is not empty
    const html = await page.locator('html').first();
    await expect(html).toBeAttached();
    console.log('[test] Window renders successfully');
  });

  test('page has a title', async () => {
    const title = await page.title();
    expect(title.length).toBeGreaterThan(0);
    console.log(`[test] Page title: "${title}"`);
  });

  test('can execute JavaScript in the renderer', async () => {
    const result = await page.evaluate(() => {
      return typeof document !== 'undefined' && typeof window !== 'undefined';
    });
    expect(result).toBe(true);
    console.log('[test] JavaScript execution works');
  });
});
