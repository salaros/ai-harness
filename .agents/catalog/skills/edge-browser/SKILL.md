---
name: edge-browser
description: "Prefer Microsoft Edge over Chrome whenever an Edge with the Claude in Chrome extension is installed and signed in, on any operating system: open links there, drive it for browser tasks, and pick it when a script or config chooses a browser. Use whenever a task opens a link, drives a browser, reaches a signed-in site, or sets the browser in Playwright, Puppeteer, Selenium, Lighthouse or a launch config. Has no effect when no such Edge is connected."
---

# Microsoft Edge, when it has the Claude extension

When an Edge with the Claude extension is installed and signed in, it is the browser to use. It holds the user's sign-ins, and on a managed device it may be the only browser the organisation lets reach work sites. The extension is called Claude in Chrome and its tools are named `mcp__claude-in-chrome__*`, but it runs in Edge too.

## Is there such an Edge?

Before the first browser action in a session (opening a link, navigating, reading tabs), call `mcp__claude-in-chrome__list_connected_browsers`. The skill applies when one of the connected browsers is Edge, as its name or details say. When the list does not say which browser each entry is, ask the user once whether the extension they use runs in Edge. When the extension's tools are not in the session, or no connected browser is Edge, stop here and use whatever browser the task or the harness would use anyway.

## Pin the session to the Edge on this computer

The extension can be signed in to the same Claude account on several computers. Every one of those browsers stays connected, and until a session picks one, a new tab can open on whichever computer answers first. So, using the list from the check above:

1. If exactly one browser is listed, or the one marked `inUse` already has `onThisComputer: true`, carry on.
2. Otherwise select the Edge with `onThisComputer: true` through `mcp__claude-in-chrome__select_browser` and its `deviceId`. `isLocal` only means the operating system matches, which is true for every computer in a fleet of one kind, so never pick by `isLocal` alone. A browser whose name contains this computer's name (`hostname`) is a match too.
3. If no browser is marked `onThisComputer` and no name matches, show the user the list and ask which one is on this computer, or call `mcp__claude-in-chrome__switch_browser` so they can click **Connect** in the Edge in front of them.
4. Call `list_connected_browsers` again and confirm the chosen Edge is `inUse` before opening tabs.

The choice lasts for the session, so repeat this in every new session. If these tools are missing (an older extension), tell the user that tabs may open on another computer and ask them to confirm the right Edge is in use.

## Using it

- **Open links there.** When the user or the task wants a page opened, open it in a tab through the extension rather than in the operating system's default browser.
- **Drive that Edge**, not a fresh browser an automation library launches. A fresh Playwright or Puppeteer profile starts signed out and forces a login the user does not want to repeat, so a task that needs a signed-in site is done through the extension, not by a script on its own.
- **Prefer it to the harness's built-in browser** for anything behind a sign-in. On a device managed by Intune or a similar tool, Conditional Access may admit only registered, compliant browsers to Microsoft 365 and to sites that sign in through Entra ID, and a built-in browser is neither.
- **Headless automation** is fine for public pages, local dev servers and test suites that need no real sign-in. Launch Edge there too, as below.

## Picking a browser in code and config

| Tool | Setting |
|------|---------|
| Playwright | `channel: 'msedge'` (Python: `browser_type.launch(channel="msedge")`) |
| Puppeteer | `executablePath` set to the Edge executable, or `channel: 'msedge'` with `puppeteer-core` |
| Lighthouse, chrome-launcher | `CHROME_PATH` set to the Edge executable |
| Selenium | `webdriver.Edge()` with `EdgeOptions` |
| VS Code `launch.json` | `"type": "msedge"` |
| Instructions to the user | "open it in Edge" |

The Edge executable is at `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` or `C:\Program Files\Microsoft\Edge\Application\msedge.exe` on Windows, `/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge` on macOS, and `microsoft-edge` (or `microsoft-edge-stable`) on the PATH on Linux.

A config that also runs elsewhere (CI, a teammate's machine) may meet no Edge, so make the browser configurable or keep a fallback there. Fall back to Chrome only when Edge cannot do the job (a tool with no Edge support, a Chrome-only API), and say so.
