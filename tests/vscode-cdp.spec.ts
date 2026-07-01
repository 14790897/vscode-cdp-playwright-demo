/**
 * Standalone demo: test VS Code via Playwright + CDP.
 *
 * How it works:
 *   1. Find VS Code CLI (system install or portable)
 *   2. Spawn VS Code with --remote-debugging-port=9333
 *   3. Poll http://127.0.0.1:9333/json/version until CDP responds
 *   4. Connect Playwright via chromium.connectOverCDP()
 *   5. Run tests against the VS Code window
 *   6. Send Browser.close via CDP WebSocket, then kill the process
 *
 * Requirements: VS Code installed + Node 22+
 * Run: npm install && npx playwright test
 */
import { test, expect, chromium } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const CDP_PORT = 9333;
const BOOT_TIMEOUT = 60_000;

// ─── Helpers ──────────────────────────────────────────────────────

/** Find VS Code CLI binary on this system */
function findVSCodeCLI(): string {
  if (process.platform === 'win32') {
    const p = path.join(
      process.env.LOCALAPPDATA || '',
      'Programs',
      'Microsoft VS Code',
      'bin',
      'code.cmd',
    );
    if (fs.existsSync(p)) return p;
  }
  if (process.platform === 'darwin') {
    return '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code';
  }
  return '/usr/bin/code';
}

/** Poll CDP endpoint until it responds */
async function waitForCDP(port: number, timeoutMs = 30_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) return;
    } catch {
      // not ready
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`CDP on port ${port} did not respond in ${timeoutMs}ms`);
}

/** Kill process tree (cross-platform) */
function killProcessTree(proc: ChildProcess): void {
  if (!proc || proc.killed) return;
  const pid = proc.pid;
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
      setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      }, 3000);
    }
  } catch {
    try { proc.kill('SIGKILL'); } catch { /* ignore */ }
  }
}

// ─── Test Suite ───────────────────────────────────────────────────

test.describe('VS Code CDP E2E', () => {
  let vscodeProcess: ChildProcess | null = null;
  let browser: Browser | null = null;
  let page: Page;

  test.beforeAll(async () => {
    const codeCLI = findVSCodeCLI();
    console.log(`[demo] VS Code CLI: ${codeCLI}`);

    // Temp dirs for a clean VS Code launch
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-cdp-demo-'));
    const userDataDir = path.join(tmpDir, 'user-data');
    fs.mkdirSync(userDataDir, { recursive: true });

    // Spawn VS Code with CDP port
    const isCmd = codeCLI.endsWith('.cmd');
    const args = [
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-sandbox',
      '--disable-gpu',
      '--disable-updates',
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-workspace-trust',
      `--user-data-dir=${userDataDir}`,
      tmpDir, // open empty dir as workspace
    ];

    // On Windows, .cmd files need cmd.exe shell.
    // On macOS/Linux, the binary can be spawned directly.
    if (process.platform === 'win32') {
      const argStr = args.map((a) => `"${a}"`).join(' ');
      vscodeProcess = spawn(`"${codeCLI}" ${argStr}`, [], {
        stdio: 'pipe',
        shell: true,
      });
    } else {
      vscodeProcess = spawn(codeCLI, args, { stdio: 'pipe' });
    }

    vscodeProcess.stdout?.on('data', (d) =>
      process.stdout.write(`[vscode:out] ${d}`),
    );
    vscodeProcess.stderr?.on('data', (d) =>
      process.stderr.write(`[vscode:err] ${d}`),
    );
    vscodeProcess.on('exit', (code) =>
      console.log(`[demo] VS Code exited code=${code}`),
    );

    // Wait for CDP endpoint and connect
    await waitForCDP(CDP_PORT, BOOT_TIMEOUT);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);

    const context = browser.contexts()[0];
    page = context.pages()[0];
    if (!page) throw new Error('No VS Code window found');
    await page.waitForLoadState('domcontentloaded');

    // Give VS Code time to finish activating
    await page.waitForTimeout(3000);
    console.log('[demo] VS Code ready');
  }, BOOT_TIMEOUT + 30_000);

  test.afterAll(async () => {
    await browser?.close().catch(() => {});
    if (vscodeProcess) killProcessTree(vscodeProcess);
  });

  // ═══════════════════════════════════════════════════════════════

  test('VS Code window renders the workbench', async () => {
    await expect(page.locator('.monaco-workbench')).toBeVisible({
      timeout: 30_000,
    });
    console.log('[demo] Workbench visible');
  });

  test('activity bar contains core navigation tabs', async () => {
    const activityBar = page.locator('.activitybar');
    await expect(activityBar).toBeVisible();

    // Each activity bar button has an aria-label like "Explorer (Ctrl+Shift+E)"
    const tabs = activityBar.locator('[role="tab"]');
    const count = await tabs.count();
    expect(count).toBeGreaterThanOrEqual(4); // at minimum: Explorer, Search, SCM, Extensions
    console.log(`[demo] Activity bar: ${count} tabs found`);
  });

  test('can type in editor and verify content', async () => {
    // Open a new untitled file via Command Palette: "File: New Untitled Text File"
    await page.keyboard.press('F1');
    const palette = page.locator('.quick-input-widget');
    await expect(palette).toBeVisible({ timeout: 10_000 });

    // Type to filter
    await page.keyboard.type('>File: New Untitled Text File');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);

    // Type content
    const editor = page.locator('.monaco-editor').first();
    await editor.click();
    await page.keyboard.type('Hello from Playwright + CDP!');
    await page.waitForTimeout(500);

    // Verify text appeared in the editor
    await expect(
      page.getByText('Hello from Playwright + CDP!'),
    ).toBeVisible({ timeout: 5_000 });
    console.log('[demo] Editor typing works');
  });

  test('Command Palette opens and closes', async () => {
    await page.keyboard.press('F1');
    const palette = page.locator('.quick-input-widget');
    await expect(palette).toBeVisible({ timeout: 10_000 });
    console.log('[demo] Command Palette opened');

    // Dismiss
    await page.keyboard.press('Escape');
    await expect(palette).not.toBeVisible({ timeout: 5_000 });
    console.log('[demo] Command Palette closed');
  });
});
