# Playwright Electron E2E Demo

Two approaches to testing Electron apps with Playwright, side by side.

## 1. `_electron.launch()` — standard Electron apps ✅

For regular Electron apps (e.g. MiQi Desktop, VS Code extension host),
Playwright 1.58+ handles CDP internally via `appendSwitch()`. One-line setup:

```ts
const app = await electron.launch({ args: ['./my-app'] });
const page = await app.firstWindow();
```

| Test | Status |
|------|--------|
| Window opens and renders | ✅ |
| Page has a title | ✅ |
| JavaScript execution | ✅ |

**Run:** `npx playwright test --project=electron-launch`

## 2. `connectOverCDP()` — VS Code only ⚠️

VS Code's `Code.exe` blocks `--remote-debugging-port` at the C++ CLI parser
level, before Playwright's loader script can intervene. Manual CDP is required:

```ts
spawn('code.cmd', ['--remote-debugging-port=9333', ...]);
await waitForCDP(9333);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
```

| Test | Status |
|------|--------|
| Workbench renders | ✅ |

**Run:** `npx playwright test --project=vscode-cdp`

## Requirements

- Node.js 22+
- VS Code installed (for CDP tests only)

```bash
npm install
npx playwright test  # runs both projects
```

## Key takeaways

| Electron app type | Use |
|-------------------|-----|
| Standard Electron (electron, ElectronNet, etc.) | `_electron.launch()` |
| VS Code | `connectOverCDP()` — _electron.launch() cannot work |

## Related

- [stevez/playwright-repl PR #556](https://github.com/stevez/playwright-repl/pull/556)
- [Playwright PR #39012](https://github.com/microsoft/playwright/pull/39012)
