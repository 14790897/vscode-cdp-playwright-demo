/**
 * VS Code test via Playwright CDP (manual spawn + connectOverCDP).
 *
 * VS Code's Code.exe rejects --remote-debugging-port when passed as
 * a direct CLI flag, so _electron.launch() does NOT work here.
 * The CDP approach (PR #556) is the only viable method.
 *
 * Run: npx playwright test --project=vscode-cdp
 */
import { test, expect, chromium } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const CDP_PORT = 9333;

/** Find VS Code CLI */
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
  if (process.platform === 'darwin')
    return '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code';
  return '/usr/bin/code';
}

async function waitForCDP(port: number, timeoutMs = 60_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`CDP port ${port} not available in ${timeoutMs}ms`);
}

function killProcessTree(proc: ChildProcess): void {
  if (!proc || proc.killed) return;
  const pid = proc.pid;
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
      setTimeout(() => { try { proc.kill('SIGKILL') } catch {} }, 3000);
    }
  } catch {
    try { proc.kill('SIGKILL') } catch {}
  }
}

test.describe('VS Code (CDP)', () => {
  let vscodeProcess: ChildProcess | null = null;
  let browser: Browser | null = null;
  let page: Page;

  test.beforeAll(async () => {
    const codeCLI = findVSCodeCLI();
    if (!fs.existsSync(codeCLI)) {
      test.skip(true, 'VS Code not installed — skipping CDP tests');
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-cdp-'));
    const userDataDir = path.join(tmpDir, 'user-data');
    fs.mkdirSync(userDataDir, { recursive: true });

    const args = [
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-sandbox',
      '--disable-gpu',
      '--skip-welcome',
      '--skip-release-notes',
      `--user-data-dir=${userDataDir}`,
      tmpDir,
    ];

    if (process.platform === 'win32') {
      const argStr = args.map((a) => `"${a}"`).join(' ');
      vscodeProcess = spawn(`"${codeCLI}" ${argStr}`, [], {
        stdio: 'pipe',
        shell: true,
      });
    } else {
      vscodeProcess = spawn(codeCLI, args, { stdio: 'pipe' });
    }

    await waitForCDP(CDP_PORT);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
    page = browser.contexts()[0]?.pages()[0];
    if (!page) throw new Error('No VS Code window found');
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(3000);
  }, 90_000);

  test.afterAll(async () => {
    await browser?.close().catch(() => {});
    if (vscodeProcess) killProcessTree(vscodeProcess);
  });

  test('workbench renders', async () => {
    await expect(page.locator('.monaco-workbench')).toBeVisible({
      timeout: 30_000,
    });
  });
});
