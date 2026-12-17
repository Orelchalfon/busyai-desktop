# BusyAI Desktop (Windows)

A Windows tray app: type what you need, and the agent does it in your apps.
It asks before anything you can't undo. Hebrew first, with English one click
away.

It is a Tauri 2 app on the [Freefall](https://github.com/walidboulanouar/freefall)
Windows client core (MIT). The capture, UI Automation, input, safety and privacy
rules are Freefall's (`clients/core`, `clients/windows`). This folder adds the
desktop shell: tray, global shortcut, consent and confirmation dialogs, and a
right-to-left UI.

| Hebrew, confirmation | English, done |
|---|---|
| ![Confirmation dialog in Hebrew](docs/screenshots/2-confirm-he.png) | ![Finished task in English](docs/screenshots/4-done-en.png) |

## What it does in v0.1

- **Tray app.** Ctrl+Shift+Space shows and hides the window. Closing the window keeps the app in the tray (Open, Stop, Quit).
- **Three modes:**
  - **Preview** (dry-run): shows what it would do and clicks nothing.
  - **Guide**: points and explains, and never acts.
  - **Do it** (background): acts inside one app you name, through UI Automation. Your pointer and keyboard stay yours.
- **Consent before the first frame.** The app names who receives your screen (your model provider, the brain) and sends nothing until you accept. The answer is kept in `~/.freefall/client-consent.json` and asked again when that list changes.
- **Confirmation for risky steps.** Send, delete, pay and password steps open a dialog with Cancel focused. No answer before the brain's deadline (58 s of its 60 s) counts as no. Nothing is approved by waiting.
- **Stop button.** Stop (or Esc twice) ends the task. Stop goes through the core's Esc-twice kill switch, which also releases any key the agent holds.
- **Live activity.** The agent's replies, labels and errors appear as they arrive. There's also a technical log.

**Not in v0.1:**
- **Drive mode** (the agent moves your own mouse). Freefall's input path for it has not run on a real Windows desktop yet (`clients/core/src/runner.rs`, `TODO(drive)`), so the app doesn't offer it.
- **Voice.**
- **A bundled brain** (see below).

## Run it

Requirements: Node 22+, Rust 1.85+, and on Windows the WebView2 runtime (preinstalled on Windows 11).

Start the UI in a browser, with a scripted demo backend (nothing is captured):

```bash
cd desktop && npm install && npm run dev
```

Then open http://localhost:1420.

To run the app itself on Windows, you need a Freefall brain first. In v0.1 the app does not ship one. Either:

- Install the Freefall MSI and run `freefall-brain.cmd`, or from a Freefall checkout run `make brain`. The app connects to `ws://127.0.0.1:8765/v1/session` and shows that the brain is unverified.
- Or set `BUSYAI_BRAIN_PYTHON` to the virtual environment's Python from `make venv` (`.venv\Scripts\python.exe`). The brain runs isolated (`python -I`), so a user-level `pip install` is not enough. The app then starts the brain itself with an owner token and keeps it running between tasks.

The brain needs a model key in the environment, for example `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, or a local model. See the root README.

```bash
cd desktop && npm install && npx tauri dev
```

Environment variables:

| Variable | What it does |
|---|---|
| `BUSYAI_BRAIN_URL` | The brain's address, default `ws://127.0.0.1:8765/v1/session` |
| `BUSYAI_BRAIN_PYTHON` | The Python the app starts the brain with |
| `BUSYAI_FAKE=1` | Fake backends on Windows too: a fixture frame, nothing captured or touched |

On macOS and Linux the app always uses the fake backends. Real capture and input are Windows only.

## Test

```bash
cd desktop && npm test && npm run typecheck
```

```bash
cd desktop/src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
```

To type-check the Windows-only code from another OS:

```bash
rustup target add x86_64-pc-windows-msvc
cd desktop/src-tauri && cargo clippy --target x86_64-pc-windows-msvc -- -D warnings
```

`.github/workflows/desktop.yml` runs all of this on `windows-latest`, builds unsigned NSIS and MSI installers, and uploads them as an artifact.

## Layout

```
desktop/
  src/                  React + TypeScript + Tailwind UI
    lib/ipc.ts          typed commands and events (Tauri, or the mock in a browser)
    lib/i18n.tsx        Hebrew and English, rtl/ltr
    state/session.ts    the UI's session state (reducer)
    components/         header, task form, activity feed, dialogs
  src-tauri/            Rust
    src/lib.rs          tray, shortcut, commands
    src/session.rs      one task at a time on its own thread; Windows backends or fakes
    src/bridge.rs       questions to the UI with deadlines; the stop button
    src/task.rs         request validation (Drive is not a mode the UI can ask for)
    src/events.rs       events to the UI
```

The app uses two hooks added to the client core: `Client::set_confirm_handler`
and `Client::set_observer`, reached through `runner::run_with_ui`. Existing
clients are unchanged and still deny every confirmation.

## Before shipping to customers

1. **Bundle the brain.** Add the embeddable Python and the brain to the Tauri resources at `brain/python/`. `session::brain_python` already looks there, the same way `clients/windows/packaging/build-msi.ps1` builds it.
2. **Sign the installers.** Without signing, SmartScreen warns on every install. Use Azure Trusted Signing or an OV/EV certificate.
3. **Test on real Windows desktops.** Try Outlook, Chrome, WhatsApp Desktop and your customers' legacy apps, on Hebrew Windows, with mixed-DPI monitors.
4. **Add voice.** That means push-to-talk with Hebrew speech-to-text. Measure accuracy before promising it.

## License

MIT, like Freefall. The copyright notice in `../LICENSE` stays with the code.
