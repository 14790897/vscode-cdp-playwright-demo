# VS Code CDP Playwright Demo

Minimal standalone example of testing VS Code via Playwright + Chrome DevTools Protocol.

## How it works

```
Playwright → chromium.connectOverCDP() → CDP WebSocket → VS Code (port 9333)
```

1. Find VS Code CLI (`code.cmd` / `code`)
2. Spawn VS Code with `--remote-debugging-port=9333`
3. Poll `http://127.0.0.1:9333/json/version` until CDP responds
4. Connect Playwright via `chromium.connectOverCDP()`
5. Run tests against the VS Code window
6. Clean up via CDP `Browser.close` + kill process

## Requirements

- [VS Code](https://code.visualstudio.com/) installed
- Node.js 22+

## Quick Start

```bash
npm install
npx playwright test
```

## Test Cases

| # | Test | What it verifies |
|---|------|-----------------|
| 1 | VS Code window renders | `.monaco-workbench` is visible |
| 2 | Activity bar tabs | Core navigation tabs exist |
| 3 | Editor typing | Create new file, type text, verify content |
| 4 | Command Palette | F1 opens, Escape closes |

## Why CDP instead of \_electron.launch()?

Playwright's `_electron.launch()` uses `--remote-debugging-port` as a CLI flag,
which Electron 30+ removed. The workaround is to pass `--remote-debugging-port`
directly to the VS Code / Electron binary and connect via `connectOverCDP()`.

Playwright 1.58+ (PR [#39012](https://github.com/microsoft/playwright/pull/39012))
fixed this for `_electron.launch()` by switching to `app.commandLine.appendSwitch()`,
but `connectOverCDP()` remains useful for VS Code extension testing where you
want full control over the launch arguments.

## Related

- [stevez/playwright-repl PR #556](https://github.com/stevez/playwright-repl/pull/556) — original CDP-based VS Code extension E2E pattern
- [Playwright PR #39012](https://github.com/microsoft/playwright/pull/39012) — fix for `_electron.launch()` on Electron 34+
