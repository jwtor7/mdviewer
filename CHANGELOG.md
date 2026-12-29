# Changelog

All notable changes to mdviewer are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [6.1.0] - 2026-12-28

### Added
- Open the document outline with `Cmd+Shift+O` in Rendered, Editable, Raw or Split. Jump to a heading by clicking it or using the arrow keys and Enter. The list scrolls independently.
- Scroll either Split pane to follow the same section in the other. The mapping accounts for wrapped source lines and the size of each pane.
- Use `Cmd+1` through `Cmd+8` to select a tab by position and `Cmd+9` to jump to the last one.
- In an expanded Mermaid diagram, use `+` or `=` to zoom in, `-` to zoom out, `0` to fit and `Esc` to close.

### Changed
- `Cmd+S` and `Cmd+Shift+S` always open Save As. For an open Markdown file, mdviewer suggests a copy name. You can also export PDF or plain text.
- When closing tabs or quitting, you choose a destination for each draft you save. Canceling keeps the unsaved drafts open.
- The Split preview, document statistics and open outline can catch up after typing. The preview waits for the current revision before accepting edits.
- The first window opens before recent files are checked. Menu rebuilds no longer check each path on disk.
- Dragging Find & Replace reuses the same mouse listeners. The rate limiter's cleanup timer allows the app to quit.

### Fixed
- If you choose the original file and it changed on disk, you can cancel, save another copy, reload or explicitly overwrite it. Concurrent saves run in order. Failed writes leave the original in place, and edits made during a save stay marked as unsaved.
- Save As suggests Markdown for converted documents and protects the original. Exporting a copy leaves the draft open.
- File commands and Wrap Lines follow the focused editor, including when its diagram window is active. The checkmark reflects that editor's preference.
- Find counts nonoverlapping matches in the current view. Clearing the query removes highlights from both Split panes.
- Expanded Mermaid diagrams fit after the image loads. Dragging the image pans it, and using the zoom controls leaves it in place.

### Security
- The main process requires a fresh selection in the native save dialog for every document save or export. Opening a file grants no permission to overwrite it.
- The packaged renderer allows only local scripts. Expanded Mermaid windows use a fresh nonce for scripts and styles.
- Main-frame navigation from the renderer is blocked in production. Development permits the Vite server origin. IPC validation rejects missing or mismatched sender frames.
- Oversized clipboard images are rejected before encoding or decoding. SVG image data uses the `.svg` extension. Concurrent pastes reserve separate filenames.
- Search with Perplexity sends at most 1,000 Unicode code points from the selection.

## [6.0.1] - 2026-12-28

### Fixed
- Typing while Read Aloud moves to the next passage no longer duplicates part of a paragraph.
- In Editable and Split, spaces at the edges of bold or italic text preserve the formatting. You can type a closing bracket in a link label or a literal character reference such as `&copy;` without changing its meaning.
- Dragging a tab into a new window preserves unsaved changes and the last saved text. The original tab stays open until the new window confirms receipt. If you keep editing during the move, both copies stay open.
- If you edit a tab while saving it on close, the tab stays open with the newer edits marked as unsaved.

## [6.0.0] - 2026-12-28

### Added
- **Editable** lets you change formatted paragraphs, headings, lists, task labels, quotes, table cells, inline code and code blocks in place. The Split preview supports the same edits.
- **Rendered** uses Apple Vision on your Mac to make text inside images selectable. Drag across the words and press `Cmd+C`, or right-click the image and choose **Copy Image** for the whole image.
- Regression tests check that labels survive rendering and sanitization in six Mermaid examples.

### Changed
- **Rendered** is now the default read-only view. Select and copy text across paragraphs without changing the document. To toggle a task, switch to Editable or Split.
- `Cmd+E` cycles through Rendered, Raw, Split, Text and Editable. New blank documents still open in Raw.

### Fixed
- Undo and redo work while you type and across paragraphs, code edits and checkbox toggles. Each tab keeps its own history.
- Editing a task label preserves the checkbox and nested tasks. Changes to nearby text preserve escaped punctuation and character references.
- Pressing Return or pasting text that ends in a newline no longer adds an extra blank line. The code block copy button copies the current code without its Markdown fences.
- Saving includes edits in the active block. Exporting PDF or text leaves unsaved Markdown changes marked. Dropping the same file again or receiving a delayed file update keeps pending edits intact.
- Closing a window with unsaved changes prompts you to save. Save All writes each tab's own content. Canceling a save leaves the window open.

## [5.7.21] - 2026-12-28

### Fixed
- Restored missing text in Mermaid flowchart, class, state and entity-relationship diagrams. Since 5.7.19, Mermaid had been producing HTML labels, which the diagram sanitizer removes. Labels are now drawn as SVG text through Mermaid's top-level `htmlLabels` setting.

## [5.7.20] - 2026-12-28

### Security
- Updated Electron from 39.2.3 to 39.8.10, which fixes the published advisories covered by the 39.x line, including context isolation bypasses and use-after-free crashes. Advisories fixed only in Electron 41 and 42 remain open until a major upgrade.
- Updated DOMPurify from 3.4.17 to 3.5.2 for GHSA-qm7q-q8h9-jg8q and GHSA-hrxw-jjj6-2g2j. Both affect the `SAFE_FOR_TEMPLATES` option, which mdviewer does not use.

## 2026-11-30 — 5.7.19

### Security
- 5.7.5 — Update Zod to 4.6.7. Aikido issue 51863922.

- 5.7.6 — Update UUID to 11.1.1. Aikido issue 51863876.

- 5.7.7 — Update DOMPurify to 3.4.17. Aikido issue 51863869.

- 5.7.8 — Update Mermaid to 11.17.2. Aikido issue 51863874.

- 5.7.9 — Update structured-clone to 1.3.1. Aikido issue 51863875.

- 5.7.10 — Update mdast-util-to-hast to 13.2.1. Aikido issue 51863873.

- 5.7.11 — Update lodash-es to 4.18.1. Aikido issue 51863872.

- 5.7.12 — Update tinyexec to 1.1.2. Aikido issue 51863918.

- 5.7.13 — Update KaTeX to 0.18.2. Aikido issue 51863871.

- 5.7.14 — Disable checkout credential persistence in CI. Aikido issue 51863902.

- 5.7.15 — Sanitize Mermaid SVG and render expanded diagrams as images. Aikido issue 51863927.

- 5.7.16 — Escape dropped and pasted image names and destinations. Aikido issue 51864644.

- 5.7.17 — Bound preview expansion and reject nonregular image sources. Aikido issue 51864636.

- 5.7.18 — Authorize file IPC from native selections and save dialogs. Aikido issue 51864637.

- 5.7.19 — Restrict file reveals and image destinations to selected document paths. Aikido issue 51863926.

Each issue received one patch increment in this batch. Only 5.7.19 is the resulting build; intermediate versions were not separate releases.

## [5.7.4] - 2026-11-21

### Security
- Updated Vite to 6.4.6 to fix GHSA-p4f5-76q4-ffq7 (AIKIDO-2026-137384), which could allow code execution and file exposure when a development server was explicitly exposed to the network. The packaged app does not run the Vite development server.

## 2026-10-30 — 5.7.3 maintenance rebuild

### Fixed
- Fixed production packaging stopping silently on Node 26 during Electron ZIP extraction; added a compressed-archive regression test.
- Restored clean application typechecks, including the bundled changelog import used by the main process.
- Removed unused code and tightened clipboard, IPC, and test types while preserving existing app behavior.

### Changed
- Lint checks now cover every source directory and reject warnings. Reviewed numeric array indexing and validated filesystem operations have narrowly documented exceptions.
- Rebuilt the current 5.7.3 application with the existing Node 26 and Vite updates; the application version is unchanged.

## [5.7.3] - 2026-10-02

### Security
- **Protect Kokoro temporary audio files from symlink and directory replacement attacks.** Each session uses a private, randomly named directory and randomized WAV filenames. The worker requires the recorded directory identity and creates files without following symlinks or overwriting existing files, with owner-only permissions.
- **Protect audio cleanup as well as creation.** File removal now runs through the worker using a validated directory descriptor, and shutdown deletes only tracked WAVs before removing the empty directory. If the worker is unavailable or the directory identity has changed, temporary files are left in place rather than deleted through an untrusted path.
- Added filesystem and shutdown regression tests, including directory replacement during deletion. CI runs the Python safety tests without requiring the Kokoro model or audio dependencies.

## [5.7.2] - 2026-07-03

### Added
- **`openwiki/` generated wiki** — architecture, IPC/preload, file handling, read-aloud, security, and testing/operations references, plus a `quickstart.md` entry point. Refresh via `openwiki --update` (see `document` skill). Referenced from CLAUDE.md's Documentation Pattern section

## [5.7.1] - 2026-06-11

### Fixed
- **External file opens no longer leave mdviewer frontmost on macOS.** Every Launch Services `open-file` event now performs the app-level hide/show defocus before routing, so already-open files, existing-window opens, no-window opens, and cold-launch opens all return keyboard focus to the previous app. Routing remains unchanged for user-initiated in-app actions
- Added focused coverage for the external-open defocus helper, including non-macOS no-op behavior, hide-event recovery, fallback recovery, and repeated-open coalescing

## [5.7.0] - 2026-06-10

### Added
- **Read from cursor now works in Rendered view.** Clicking any rendered block (paragraph, heading, list, quote, table) sets a *reading anchor* at that block's source position — using the `data-source-start` offsets the editing-enabled preview already emits, via one delegated click listener on the preview container. *Read from cursor* (button or `Cmd+Opt+Shift+R`) then starts narration from the anchored block, falling back to the document start if nothing has been clicked. Clicking only sets the anchor; it never auto-starts reading, and it doesn't interfere with inline editing, task checkboxes, or links. The anchor resets on tab switch
- New optional `onBlockAnchor` prop on `MarkdownPreview`, covered by 3 component tests

### Changed
- The *Read from cursor* button is now enabled in Rendered, Raw, and Split views (previously Raw/Split only). Raw and Split keep text-cursor semantics; only Text view remains unsupported, and the disabled tooltip says so

## [5.6.2] - 2026-06-10

### Fixed
- **Restart actions no longer strand narration after one sentence.** `tts:speak` resolves only after synthesis with Kokoro (seconds, vs milliseconds with `say`), which opened a race: when a restart-style action (Read from cursor, rate-slider change, sentence/chapter navigation) superseded a sentence whose `startSpeech` IPC was still pending, the abandoned playback loop would wake up late and re-register the speech-end listener — stealing it from the new run, whose loop then hung forever after its first sentence. `speakTextFragment` now checks its run ID after `startSpeech` resolves and bails out without touching the listener when superseded. Covered by a regression test that fails on the pre-fix code

### Notes
- The *Read from cursor* button is enabled only in Raw and Split views (unchanged, by design): the cursor it reads from is the text editor's insertion point, which doesn't exist in Rendered view. The button's tooltip says so when disabled

## [5.6.1] - 2026-06-10

### Fixed
- **Pause no longer stutters.** Pausing Kokoro playback used SIGSTOP on `afplay`, which freezes the process but leaves CoreAudio cycling the last queued buffer — an audible 3–4× loop of the final syllable until the audio daemon starves. Pause now terminates playback and holds the synthesized WAV; resume replays the current sentence from its start (sentences are short, so the rewind is barely noticeable). The `say` engine keeps true SIGSTOP/SIGCONT pause — it drives the speech API directly and never had this problem
- **Sentence prefetch actually works now.** The dispatcher was calling `kokoroEngine.stopSpeech()` at the start of every utterance, which cleared the prefetch cache that had just been populated for that exact sentence — re-synthesizing every sentence and keeping the inter-sentence gap the feature was built to remove. The dispatcher now relies on `speak()`'s own utterance replacement on the Kokoro path; the cache is still cleared on a user stop

### Notes
- Chapter navigation reading "Heading 1, Heading 2, Heading 3…" in the bundled sample document is not a bug: the sample doc's *Headers Test* section contains six literal one-line headings, each of which is its own speech chunk and chapter

## [5.6.0] - 2026-06-10

### Added
- **Kokoro neural TTS as the primary Read Aloud engine**, with the macOS `say` command as automatic fallback. Narration now uses the Kokoro-82M ONNX model (voice: `af_heart`, "Heart") through a persistent Python worker (`resources/tts/kokoro_worker.py`) that loads the 325 MB model once per session and synthesizes WAV segments over a JSON-lines stdin/stdout protocol. Playback runs through `afplay` with the same SIGSTOP/SIGCONT pause semantics as `say`. Text travels as a JSON field — never argv, never shell — preserving the injection posture of the `say` engine's stdin piping
- **Automatic fallback**: any missing piece (python3, `kokoro-onnx`/`soundfile`, worker script, model files) or a mid-session worker crash disables Kokoro for the session and routes every subsequent sentence to `say`, with a one-time "Kokoro voice unavailable — using macOS voice" toast. The app works fully without Kokoro installed
- **Sentence prefetch**: while one sentence plays, the next is synthesized in the background (one-slot cache keyed by text + speed), eliminating the 0.5–3 s synthesis gap at sentence boundaries. A rate change invalidates the cache implicitly; stop clears it
- New `tts:engine-status` IPC channel and `tts:engine-changed` event. Opening the Read Aloud menu probes (and warms) the Kokoro worker so the first sentence starts fast
- Read Aloud menu shows a static `Heart (Kokoro)` voice label when Kokoro is active, with a note that the macOS voice is used as fallback; the macOS voice picker renders only on the `say` path
- Model resolution order: `$MDVIEWER_KOKORO_DIR` → `~/.cache/hyperframes/tts/` → `<userData>/kokoro/` (expects `models/kokoro-v1.0.onnx` + `voices/voices-v1.0.bin`, flat layout also accepted). Python resolution: `/opt/homebrew/bin/python3` → `/usr/local/bin/python3` → `python3` on an augmented PATH
- `extraResource: ['./resources/tts']` in `forge.config.js` — the worker script ships at `Contents/Resources/tts/` outside `app.asar` so Python can execute it; the existing `codesign --deep` afterComplete hook covers it

### Changed
- `src/main/tts.ts` restructured into `src/main/tts/` — `sayEngine.ts` (the previous module, verbatim), `kokoroEngine.ts` (worker client, playback state machine, `wpmToKokoroSpeed` rate mapping: `wpm / 180` clamped to `[0.5, 2.0]`), `types.ts` (shared types), and `index.ts` (dispatcher owning engine selection, fallback, and end-callback forwarding)
- `tts:speak` is now awaited in the main process — it resolves once playback has started (Kokoro synthesis included), so the renderer's per-sentence loop needed no changes
- `SpeakTextDataSchema` gains an optional `nextText` field (max 10,000 chars) for prefetch; the renderer passes the upcoming sentence (next in chunk, else first of the next chunk)
- A stop or restart landing while Kokoro is mid-synthesis abandons the in-flight request (the late result is discarded, its WAV unlinked) and deliberately does **not** fall back to `say` — a user stop is not an engine failure
- Pause landing during synthesis holds the finished WAV without playing it; resume plays it from the held state
- Temp WAV segments live in `<temp>/mdviewer-tts/`, are unlinked after playback, wiped at worker start, and removed on app cleanup
- 36 new tests (591 total): `kokoroEngine.test.ts` (22 — handshake ready/fatal/timeout, stdout noise tolerance, stop/pause races during synthesis, SIGCONT-before-SIGTERM ordering, worker crash, prefetch hit/miss/clear, shutdown), `index.test.ts` (10 — engine routing, fallback, one-time notification, stale-generation guard, end-callback ownership), ReadAloudMenu engine display (3), and a `nextText` prefetch assertion in `useTextToSpeech.test.ts`

## [5.5.0] - 2026-06-03

### Added
- Clickable GFM task-list checkboxes in the Rendered (and Split-preview) view. Clicking a `- [ ]` / `- [x]` checkbox now toggles it and persists the change back into the Markdown source, marking the document dirty for save. Previously these checkboxes rendered `disabled` (visible but inert). The toggle is keyed off the enclosing `<li>`'s source offsets (the checkbox `<input>` node carries no source position), so nested task lists toggle the correct item and body text containing a literal `[x]` is never mistaken for the marker
- `toggleTaskCheckbox(content, start, end)` pure helper in `src/utils/textEditing.ts` — toggles the first `[ ]`/`[x]`/`[X]` marker within a source slice, returning `null` when no marker is present. Covered by 7 new unit tests

### Changed
- Task-list `<li>` elements are now rendered non-`contentEditable` in the editing-enabled preview. This lands clicks cleanly on the checkbox and fixes a latent bug where blur-editing a task item would strip its `- [ ]` checkbox marker (the inline text-edit path treats `[ ] task` as list body)
- Interactive checkboxes now show a `pointer` cursor (`:not(:disabled)`) instead of the previous `default`

## [5.4.0] - 2026-05-25

### Added
- Five `NS*UsageDescription` strings in `forge.config.js` (`NSDocumentsFolderUsageDescription`, `NSDesktopFolderUsageDescription`, `NSDownloadsFolderUsageDescription`, `NSRemovableVolumesUsageDescription`, `NSNetworkVolumesUsageDescription`). macOS now prompts the user on first access to each TCC-protected folder so sibling images of an opened markdown file can be read
- `x-apple.systempreferences:` added to `URL_SECURITY.ALLOWED_PROTOCOLS` so the permission-denied banner can deep-link to System Settings → Privacy & Security → Files & Folders

### Changed
- Stable application bundle identifier: `appBundleId: 'ca.trustcyber.mdviewer'` in `forge.config.js`. Previous packaged builds inherited Electron's default `com.github.Electron`, which is shared with every other ad-hoc-signed Electron app on the system, so any TCC grant earned by mdviewer would leak to or reset against unrelated tools. This is a one-time identity migration — any TCC grant the user previously gave to `com.github.Electron` no longer applies, and the first launch of 5.3.1 re-prompts for Documents / Desktop / Downloads access
- `IPCResult<T>` (in both `src/main/security/ipcValidation.ts` and `src/types/electron.d.ts`) gains an optional `errorCode?: string` field on the error branch. The `withIPCHandler`, `withIPCHandlerNoInput`, and `withValidatedIPCHandler` catch blocks now forward `error.code` from thrown `NodeJS.ErrnoException` values so the renderer can branch on POSIX codes without parsing the (production-sanitized) error message
- `readImageFile` return type updated in `src/preload.ts` and `src/types/electron.d.ts` to surface the optional `errorCode`
- Node toolchain pinned to 20.19.5 (npm 10.8.2) via the `volta` field in `package.json`. Under Node 26 / npm 11, `@electron/packager` hangs indefinitely while extracting the Electron runtime template ZIP; Node 20 LTS builds cleanly. Future contributors with Volta installed get the correct toolchain automatically when they `cd` into this repo
- `afterComplete` hook added to `packagerConfig` in `forge.config.js` that runs `codesign --force --deep --sign - <app>` on every darwin build. Without this, the `appBundleId` change leaves the packaged bundle with an invalidated code signature: `@electron/packager` rewrites `Info.plist` after the prebuilt Electron binary's signature is sealed, leaving `Info.plist=not bound` and `codesign --verify` failing with `invalid Info.plist (plist or signature have been modified)`. The signature identifier still reads `com.github.Electron` rather than `ca.trustcyber.mdviewer`. macOS TCC requires a valid signature to attribute file-access requests; with a broken signature it silently denies without prompting and never registers the app in System Settings → Privacy & Security → Files & Folders, so the new `NS*UsageDescription` strings have no surface to appear on. The `afterComplete` hook re-seals the whole bundle bottom-up as a single coherent unit, producing a valid ad-hoc signature with the correct Identifier and the Info.plist rebound
- The packager-native `osxSign` option was evaluated and rejected. With `identityValidation: false` it does engage codesigning, but `@electron/osx-sign` signs files individually with per-file entitlements (Hardened Runtime + library validation entitlements pulled from `entitlements/default.darwin.plist`), which on Apple Silicon causes dyld to refuse loading nested frameworks with `mapping process and mapped file (non-platform) have different Team IDs`, producing an unlaunchable bundle that throws the "mdviewer cannot be opened because of a problem" dialog. Without `identityValidation: false`, the option silently no-ops because `@electron/osx-sign` runs `security find-identity` looking for a keychain certificate matching `-`, finds none, throws `No identity found for signing`, and Forge swallows the throw (its `continueOnError: true` default plus the `quiet: true` packager option suppress both error and warning). The bare `codesign --deep` invocation sidesteps both failure modes

### Fixed
- Images referenced by markdown files opened from `~/Documents/`, `~/Desktop/`, and `~/Downloads/` no longer render as `⚠ Image not found` when the file actually exists. macOS TCC was denying `fs.readFile` on sibling images because the previous Info.plist did not declare any `NS*UsageDescription` strings, so the OS could not prompt the user for folder access. The Launch Services powerbox token granted on `open-file` covers only the markdown file itself, not its siblings
- The `read-image-file` IPC handler at `src/main.ts` now distinguishes `EACCES` / `EPERM` (permission denied) from `ENOENT` (genuinely missing) and attaches the POSIX code to the thrown error so the renderer can render a permission-aware banner. The previous generic `'Failed to read image file'` error was further collapsed by `sanitizeError` in packaged builds, leaving the renderer with no way to tell the two failure modes apart
- `MarkdownPreview` img component now renders a dedicated banner for permission errors with an inline "System Settings → Privacy & Security → Files & Folders" button that deep-links to the correct settings pane via `x-apple.systempreferences:com.apple.preference.security?Privacy_Files`. Image-not-found banner preserved verbatim for genuine misses

## [5.3.0] - 2026-05-22

### Added
- `Lines:` counter in the status bar between `Tokens:` and the reading-time indicator. Counts newlines using standard `split('\n')` semantics: empty content returns 0, a trailing newline counts as a separate line. Helpful when working with code blocks, structured Markdown, or any document where line count matters
- `lineCount: number` field on the `TextStats` interface returned by `calculateTextStats`, with 6 new unit tests covering empty input, single-line, multi-line, trailing newline, multiple blank lines, and a Markdown block

## [5.2.4] - 2026-05-04

### Fixed
- External `open-file` events no longer steal keyboard focus. The previous focus heuristic was racy: macOS activates mdviewer *before* delivering the open-file event, which flipped `mdviewerHasFocus` to true ahead of the router's check and bypassed the suppression. Since `app.on('open-file')` only fires for OS-level routing (Finder double-click, drag-onto-icon, Open With, `open file.md` from a terminal), every such event is external by definition
- Existing-window route uses a soft de-activation: `app.hide()` drops the OS-level activation and returns keyboard focus to the previous app, then `app.show()` (darwin-only API that explicitly does not focus) brings all windows back. The hide → show chain is event-driven via the window's `hide` event rather than `setImmediate`, since the timer-based approach was racy and occasionally left the windows hidden when `show()` beat `hide()` to the run loop. Earlier attempts that paired `app.hide()` with `BrowserWindow.showInactive()` left windows hidden because `showInactive` does not unhide an app whose visibility was dropped at the application level
- Cold-launch windows continue to use `inactive: true` (visible via `showInactive()` on `ready-to-show`) so a file double-clicked from Finder appears without grabbing focus

### Changed
- `OpenFileRouterDeps` no longer carries `mdviewerHasFocus`; removed the `browser-window-focus`/`browser-window-blur` tracking from `src/main.ts` since it had no remaining consumer
- `src/main/openFileRouter.test.ts` updated to assert the unconditional soft-defocus behavior across all branches

## [5.2.3] - 2026-05-04

### Added
- `inactive` option on `createWindow()` (`src/main/windowManager.ts`) — when set, the window is constructed with `show: false` and reveals itself via `showInactive()` on `ready-to-show`, so it never pulls keyboard focus or jumps to the foreground
- `src/main/openFileRouter.ts` — pure routing logic for the four `app.on('open-file')` branches, extracted from `src/main.ts` so the focus-stealing behavior is unit-testable without an Electron runtime
- 16 new tests across `src/main/openFileRouter.test.ts` (9) and `src/main/windowManager.test.ts` (7) covering the watched/focused/unfocused-darwin/unfocused-non-darwin/no-window/cold-launch branches and the inactive window-creation path

### Fixed
- External `open file.md` commands (terminal, agents, AppleScript, Finder double-click) no longer steal focus when mdviewer is not the active app. The open-file router checks `mdviewerHasFocus` (tracked via `browser-window-focus`/`browser-window-blur`): if mdviewer is unfocused, new files load silently — into a hidden tab via `app.hide()` for an existing window, into a `showInactive()` window when no window exists, or into an inactive cold-launch window when the file arrived before the app was ready. When mdviewer already has focus, opening a new file behaves exactly as before
- Cold launches via Launch Services (double-click a `.md` from Finder while mdviewer is closed) no longer steal focus from the user's previous app — the bootstrap window is created `inactive: true` whenever a `pendingFileToOpen` is present

## [5.2.2] - 2026-05-04

### Added
- `isFileWatched(filePath)` helper in `src/main/fileWatcher.ts` lets the open-file handler short-circuit re-opens of already-watched files
- New test suite `src/main/fileWatcher.test.ts` (5 tests) covering watcher registration, unwatch, relative-path normalization, and disallowed-extension rejection
- Three new tests in `src/hooks/useFileHandler.test.ts` covering the dirty-reload confirmation guard branches

### Fixed
- External save no longer steals focus from the foreground app — when an open file is updated by another app, mdviewer's tab silently refreshes via the existing fs.watch path instead of being re-routed through `app.on('open-file')`
- Spurious "has unsaved changes. Reload from disk and discard changes?" dialog suppressed when the on-disk content matches what was last saved (user's local edits are simply ahead of disk)

## [5.2.1] - 2026-04-24

#### 22:13

### Fixed
- `.github/workflows/repo-hygiene.yml` pins `actions/checkout@v6` and `actions/setup-node@v6` to clear GitHub's June 2026 Node.js 20 deprecation warning
- Test runner upgraded from Node.js 20 to Node.js 22 (current LTS) to match Electron 39's bundled Node version

#### 21:41

### Fixed
- `.github/workflows/repo-hygiene.yml` runs on `macos-latest` instead of `ubuntu-latest`; mdviewer is macOS-only, so a Linux green check would be false confidence

#### 21:14

### Changed
- Repo hygiene: scrubbed leaked author username from `scripts/install.sh`, `src/App.test.tsx`, `docs/GEMINI.md`, and `docs/PRD.md`
- `scripts/install.sh` now derives `REPO_ROOT` from script location; runs on any clone, not just the author's machine
- `src/App.test.tsx` test fixtures use the same `/Users/john/` placeholder convention as `useFileHandler.test.ts`

### Added
- `scripts/check-no-pii.sh` — scan script for absolute home paths and credential patterns with allowlist for known placeholders
- `.husky/pre-commit` — pre-commit hook calling the scan script (auto-wired via `npm install`)
- `.github/workflows/repo-hygiene.yml` — CI workflow runs the scan and full test suite on every push and pull request
- `docs/REPO-HYGIENE.md` — contributor doc covering what doesn't belong in commits and how enforcement works; linked from README Contributing section
- `husky` added to `devDependencies`

### Removed
- `.claude/agent-memory/external-change-reviewer/MEMORY.md` untracked from git (gitignored, kept on disk)
- Stale Status Tracker block in `docs/GEMINI.md` referencing deleted `SECURITY_REMEDIATION_STATE.md`

## [5.2.0] - 2026-04-21

#### 23:48

### Added
- Read-aloud narration backed by the macOS `say` command. New 🔊 toolbar button starts TTS for the active document; pause (⏸), resume (▶), and stop (⏹) controls are available once narration is active
- Visible transport cluster appears while reading: ⏮ previous chapter, ⏪ previous sentence, ⏩ next sentence, ⏭ next chapter. Chapter buttons disable gracefully when the document has no headings
- Settings dropdown (▾) exposes voice picker (grouped by language), rate slider (50–500 wpm), voice test, Read-from-cursor, and a live chapter list populated from H1 or H2 headings
- Keyboard shortcuts: `Cmd+Shift+R` play/pause, `Cmd+Shift+.` stop, `Cmd+Shift+←/→` previous/next sentence, `Cmd+Shift+[/]` previous/next chapter, `Cmd+Alt+Shift+R` read from cursor
- Live rate and voice updates: sliding the rate or picking a new voice mid-utterance restarts the current sentence so the change is audible within ~1 sentence instead of waiting for a full stop-and-restart
- Per-tab narration ownership: switching tabs stops narration tied to the previous tab; the speaking tab is tracked separately from the active tab
- Paragraph-level highlighting in the rendered view follows the speaking chunk via a new `rehypeSpeakingHighlight` plugin

### Fixed
- Pause no longer produces a "play-fragment / pause" loop when the `say` process exits naturally at the moment the user hits pause. A pause-gate parks the playback loop between sentences regardless of SIGSTOP timing
- Next-chapter on the last chapter no longer stops narration entirely; it now stays on the current chapter
- Previous-chapter now follows standard media-player semantics: rewinds to the start of the current chapter when inside it, jumps to the previous chapter only when already at a boundary
- `showError` reference stabilized with `useCallback`, preventing cascading re-renders through the TTS callback graph

## [5.1.2] - 2026-04-15

#### 01:32

### Changed
- README now includes a collapsible architecture diagram (`docs/architecture-diagram.png`) under the Architecture section

### Fixed
- README accuracy drift: version badge, test count updated to 434, hook count updated to 14

## [5.1.1] - 2026-04-13

#### 00:35

### Fixed
- `.mp4` files dropped or chosen via File → Open no longer fail path validation. The file-dialog allowlist and the security path validator now agree on the full set of supported extensions

### Security
- `open-file-path` IPC channel hardened: replaced raw `ipcMain.on` handler with `ipcMain.handle` + Zod schema validation, IPC origin check, and per-window rate limiting (matches the rest of the IPC surface). Drag-drop failures now surface structured errors in the UI
- Converted content size capped at 10MB before `file-open` is sent to the renderer, preventing oversized payloads from bypassing the `MAX_CONTENT_SIZE` guard that protects the other IPC paths

## [5.1.0] - 2026-04-12

#### 23:20

### Added
- **Video transcription**: `.mp4` files now open and convert via markitdown's built-in AudioConverter (extracts audio track with ffmpeg, transcribes via Google Web Speech API)
- Unified "Audio & Video" file dialog category and macOS file association (renamed from "Audio")

### Changed
- README now leads with transcription as a marquee feature and documents audio/video workflow explicitly

## [5.0.3] - 2026-04-12

#### 22:43

### Fixed
- Audio conversion: packaged app now passes an extended `PATH` (`~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`, `/bin`) to the markitdown child process so pydub can locate `ffmpeg` and `ffprobe`. Previously audio conversion failed with `[Errno 2] No such file or directory: 'ffprobe'` even when ffmpeg was installed via Homebrew

## [5.0.2] - 2026-04-12

#### 22:41

### Fixed
- Packaged `.app` now resolves `markitdown` from `~/.local/bin` (primary location for `uv tool install` and `pipx install`), not just `/opt/homebrew/bin` and `/usr/local/bin` — previously `"markitdown Not Installed"` dialog appeared even after users followed the install instructions

## [5.0.1] - 2026-04-12

#### 22:40

### Fixed
- File → Open dialog now allows selecting audio (WAV/MP3/M4A) and image (JPG/JPEG/PNG/GIF/WebP/TIFF/BMP) files — previously grayed out despite being supported by markitdown
- macOS file associations extended to image and audio extensions (separate `Image` and `Audio` Viewer entries in `CFBundleDocumentTypes`)
- Dialog filter list now exposes grouped **Images** and **Audio** categories alongside Markdown / Documents / Web & Data

## [5.0.0] - 2026-04-12

#### 22:25

### Added
- **Universal document conversion** via [markitdown](https://github.com/microsoft/markitdown) — open PDF, DOCX, PPTX, XLSX, HTML/HTM, CSV, JSON, XML, EPUB, TXT, RST, RTF, images (JPG/PNG/GIF/WebP/TIFF/BMP), audio (WAV/MP3/M4A), and ZIP archives; non-Markdown files are converted to Markdown on open
- `src/main/markitdown.ts` conversion module with extension whitelist, venv-path resolution, and PATH fallback
- `FileOpenData.isConverted` and `FileOpenData.originalFormat` surfaced to the renderer for future UI affordances
- `scripts/setup-venv.sh` — idempotent Python venv bootstrap; uses `uv` when available, falls back to `python3 -m venv` + pip; installs `markitdown[all]`
- `postinstall` and `setup:venv` npm scripts wire the bootstrap into `npm install`
- `open-file-path` IPC channel for renderer-initiated file opens
- macOS file associations extended to all convertible document extensions (Viewer role, Alternate rank; Markdown remains Owner)

### Changed
- File-dialog filters now present grouped categories (All Supported / Markdown / Documents / Web & Data / All Files)
- `isPathSafe()` accepts convertible extensions by default; a new `markdownOnly` flag preserves strict validation where needed
- Conversion failures surface a distinct **"markitdown Not Installed"** dialog with install instructions when the binary cannot be located on PATH or in the bundled venv

### Developer Notes
- Production `.app` does not bundle Python; end users need `markitdown` on PATH for non-Markdown conversion (documented in README). Markdown files continue to work with zero runtime dependencies.

## [4.2.3] - 2026-03-29

#### 16:18

### Fixed
- Mermaid diagram text truncation — removed `max-width: 100%` from SVG container rule; diagrams now render at natural size with horizontal scrolling via existing `overflow-x: auto`
- Mermaid Unicode rendering — switched from `htmlLabels: true` to `htmlLabels: false` so Mermaid uses native SVG `<text>` elements instead of `<foreignObject>` HTML, fixing `→` rendering as `â` (UTF-8 mojibake) and `\n` appearing as literal text
- Adaptive contrast color selectors updated to target SVG `text` elements alongside HTML label elements, preserving WCAG-based contrast logic in SVG text mode

## [4.2.2] - 2026-03-28

#### 15:24

### Added
- Reading time estimate in the status bar — shows `~X min read` based on 238 wpm average; minimum display of 1 minute

## [4.2.1] - 2026-03-26

#### 19:42

### Fixed
- Word count goal lost when clicking outside the goal input (blur/click race condition resolved with ref-based guard)
- Progress bar invisible due to undefined `--accent-color` CSS variable (switched to existing theme variables)
- Color-coded progress tiers: blue (<90%), green (90–99%), yellow/orange (at goal, up to 120%), red (120%+)
- Progress bar transitions from 3px bottom indicator to full-height tint when goal is exceeded

## [4.2.0] - 2026-03-26

### Added
- Word Count Goal Indicator — click the word count in the status bar to set a per-document writing target; a subtle progress bar fills as you write toward the goal
- `wordCountGoal` field on the Document type for per-tab goal persistence

## [4.1.3] - 2026-03-20

### Added
- "Copy Path" context menu item on tabs — right-click any saved tab to copy its full file path to the clipboard (disabled for unsaved documents)

## [4.1.2] - 2026-03-14

### Fixed
- Search highlighting in Raw view — highlights now scroll in sync with the editor
- Reduced tab tooltip z-index from 10000 to 1001 for consistent z-index hierarchy

## [4.1.0] - 2026-03-13

### Added
- File path tooltip on tabs — hover any tab with a saved file to see its full path
- React-rendered tooltip positioned outside tab-bar overflow for reliable display

## [4.0.0] - 2026-03-08

### Added
- Mermaid diagram rendering in preview mode - `mermaid` code fences now render as interactive SVG diagrams
- Expand button on diagrams opens a dedicated zoomable window with mouse-wheel zoom, click-drag pan, and fit-to-window
- Adaptive text contrast on diagram nodes - automatically picks light or dark text based on each node's fill luminance (WCAG-based)
- Auto-quoting of mermaid node labels containing special characters (hyphens, colons, plus signs)
- New IPC channel `open-mermaid-window` with Zod schema validation

### Changed
- Mermaid uses `theme: 'base'` with custom `themeVariables` for full control over colors and fonts
- Node labels render at 16px with font-weight 500 for improved readability
- Edge labels render at 14px with theme-appropriate contrast colors

## [3.5.1] - 2026-03-08

### Added
- Common Ground assumptions tracking for project alignment and knowledge capture
- Project memory file with user preferences and foundational assumptions

## [3.5.0] - 2026-02-27

### Added
- Automatic file watching for external changes with `fs.watch`
- New hook `useFileWatcher` syncs open documents with file system changes
- New main process module `fileWatcher.ts` handles per-file debouncing (250ms) and window tracking
- IPC methods `watchFile` and `unwatchFile` for starting/stopping file watches
- IPC callback `onFileChanged` for notifying renderer of external file changes
- Smart reload protection: documents with unsaved local edits are never overwritten by external changes
- Content comparison prevents unnecessary re-renders when mdviewer itself saves a file

### Fixed
- File watcher now handles macOS atomic saves (rename events) that editors like vim, VSCode, and TextEdit use
- Watcher automatically re-establishes after file replacement to maintain monitoring across saves

## [3.4.2] - 2026-02-27

### Added
- `crypto.randomUUID()` document ID generation utility (`src/utils/id.ts`)
- Rehype-based search highlighting plugin for improved performance and code block skipping

### Changed
- Standardized all IPC handlers to `IPCResult<T>` discriminated union pattern with `withValidatedIPCHandler` wrapper
- Moved document ID generation internal to `useDocuments.addDocument`
- Tightened Content Security Policy to explicit protocol whitelist

### Fixed
- Race condition in unsaved-docs IPC flow using requestId validation
- Race condition in `closeTab` with consolidated state update
- Stale tests asserting on removed ID parameter
- Missing `IpcMainEvent` type annotation in `windowManager.ts`

### Removed
- `mdviewer-lead-dev.md` project agent

## [3.4.1] - 2026-02-12

### Changed
- Added copyright notice "© Junior Williams" to status bar

## [3.4.0] - 2026-02-04

### Added
- Zod validation for all remaining IPC handlers (external links, window spawn, dialogs, image ops)
- Request correlation for unsaved-docs IPC responses
- Debounced Find & Replace search for large documents
- UUID-based document IDs to avoid collisions

### Changed
- Rendered search highlighting now runs in a rehype pass for better performance
- PDF export waits for font readiness instead of using a fixed timeout
- Tightened allowed image protocols during markdown sanitization
- Renderer debug logging IPC is disabled in production builds

### Fixed
- Prevented overwriting dirty tabs when reopening the same file
- Consolidated close-tab state updates to avoid race conditions
- Validated markdown file paths before image read/write operations

## [3.3.3] - 2026-02-04

### Added
- Unsaved changes indicator in tabs plus window title sync with the active document
- Tab tooltips now show full file paths when available

### Fixed
- Removed an accidental double-save when closing dirty tabs
- Eliminated redundant IPC listener wiring in `App.tsx`

## [3.3.2] - 2026-01-11

### Changed
- Addressed lint errors across hooks, tests, and utilities to restore clean lint runs
- Hardened filename sanitization in image paste handling
- Refreshed documentation and version metadata for the new release

## [3.3.1] - 2026-01-10

### Changed
- Install scripts now auto-clean build artifacts after installation (prevents ~1.4GB disk bloat)
- Build artifact size is calculated dynamically before cleanup

## [3.3.0] - 2026-01-09

### Added
- Intelligent PDF page breaking using section wrapping: headings now stay with their following content instead of appearing orphaned at page bottoms
- Custom rehype plugin (`rehypeSectionWrap`) wraps each header + content in `<section>` elements with `break-inside: avoid`
- CSS page-break rules for h1-h6, lists, blockquotes, and list items
- Styling for h4, h5, h6 headings in PDF output
- Orphan/widow control for paragraphs (minimum 3 lines before/after page breaks)
- 15 new tests for section wrapping plugin (413 total tests)

## [3.1.0] - 2026-01-05

### Added
- Modular architecture: main.ts split into security/, storage/, and windowManager modules
- 12 custom React hooks extracted from App.tsx (36% size reduction)
- Zod-based IPC validation with type-safe schemas
- Comprehensive test suite: 395 tests (up from 38)
- Security documentation at docs/SECURITY-MODEL.md

### Changed
- App.tsx refactored from 1076 to 690 lines
- main.ts refactored from 1676 to 1388 lines
- Coverage thresholds increased to 30% lines, 50% functions
- Updated dependencies to latest patch versions

### Security
- IPC handlers now use Zod schema validation
- Rate limiting and origin validation standardized via wrapper
- Path validation and URL allowlisting documented

## [3.0.16] - 2026-01-05

### Added
- App.tsx integration test suite (40 new tests)
- Tests for tab management, view modes, theme toggle, keyboard shortcuts
- Updated test setup with additional Electron API mocks

## [3.0.15] - 2026-01-05

### Added
- Zod runtime validation for IPC handlers
- Type-safe IPC schemas in `src/types/ipc-schemas.ts`
- `withValidatedIPCHandler` wrapper using Zod `.safeParse()`

### Changed
- Refactored export-pdf, save-file, read-file handlers to use Zod validation
- Reduced validation boilerplate with declarative schemas

## [3.0.14] - 2026-01-05

### Added
- Test suite for remaining hooks and utilities (128 new tests)
- useTextFormatting tests: 30 tests for markdown formatting
- useKeyboardShortcuts tests: 38 tests for keyboard bindings
- textEditing tests: 60 tests for format preservation

## [3.0.13] - 2026-01-05

### Added
- Security utility test suite (94 new tests)
- fileValidator tests: 44 tests for UTF-8 validation, BOM stripping, binary detection
- clipboardSanitizer tests: 50 tests for XSS prevention and HTML sanitization

## [3.0.12] - 2026-01-05

### Added
- Comprehensive test suite for critical hooks (95 new tests)
- useDocuments tests: 51 tests with 100% line coverage
- useErrorHandler tests: 14 tests for error notification lifecycle
- useFileHandler tests: 30 tests for file opening and IPC handling

## [3.0.11] - 2026-01-05

### Changed
- Extracted 6 custom hooks from App.tsx (1076 → 690 lines, 36% reduction)
- New hooks: useDragDrop, useClipboardCopy, useSaveFile, useIPCListeners, useSplitPaneDivider, useOutsideClickHandler
- Improved code maintainability with clear separation of concerns

## [3.0.10] - 2026-01-05

### Changed
- Refactored main.ts into modular architecture (1676 → 1388 lines)
- Extracted security utilities to `src/main/security/` (pathValidation, rateLimiter)
- Extracted storage modules to `src/main/storage/` (preferences, recentFiles)
- Extracted window management to `src/main/windowManager.ts`

## [3.0.9] - 2026-01-05

### Added
- IPC validation wrapper (`src/main/security/ipcValidation.ts`) for standardized security checks
- `withIPCHandler` and `withIPCHandlerNoInput` utilities to reduce boilerplate

### Changed
- Refactored `close-window` IPC handler to use new validation wrapper
- Removed feature roadmap from default test document

## [3.0.8] - 2026-01-05

### Changed
- Updated dependencies to latest patch versions (react 19.2.3, react-dom 19.2.3, @types/node 24.10.4)
- Added documentation for useDocuments.ts constants (MAX_HISTORY_SIZE, DEBOUNCE_MS)

## [3.0.7] - 2025-12-11

### Security
- Fixed tab drag data leak that created .textClipping files containing internal JSON data (document IDs, content, file paths) when dragging tabs onto desktop
- Changed tab drag MIME type from `text/plain` to custom `application/x-mdviewer-tab` - macOS Finder now ignores drag data, preventing unintended file creation

## [3.0.6] - 2025-12-10

### Fixed
- Tab tear-off functionality now works correctly - tabs can be dragged out of the window to create a new window

## [3.0.5] - 2025-12-06

### Fixed
- Fixed critical race condition in tab dragging by disabling cross-window tab reintegration to prevent data loss ("disappearing tabs").
- Fixed "Duplicate Tabs" issue where reordering tabs could sometimes create ghost duplicates.
- Fixed issue where closing the last tab would not close the window.

### Changed
- **Tab Re-integration Disabled**: Dragging a tab from one window to another is now explicitly blocked to ensure stability. You can still drag a tab *out* to create a new window, and reorder tabs *within* a window.
- Added `Cmd+W` / `Ctrl+W` shortcut to close the active tab.

## [3.0.4] - 2025-12-06

### Changed
- Image Naming: Pasted screenshots now use the document's filename with a sequential number (e.g., `MyDoc-1.png`) instead of a generic timestamp

## [3.0.3] - 2025-12-06

### Fixed
- Image Paste: Support for pasting screenshots and images directly into the rendered view (saves to `./images/` folder)
- Image Rendering: Proper handling of spaces in image filenames (fixed disappearing images)
- Image Paste: Added support for detection of images by MIME type in clipboard content

## [3.0.2] - 2025-12-05

### Fixed
- Horizontal scrolling for tab bar when tabs overflow the window width (tabs no longer shrink indefinitely)

## [3.0.1] - 2025-12-05

### Security
- Replaced `unsafe-inline` with cryptographic nonce in PDF export CSP to prevent data leakage (H-3)

## [3.0.0] - 2025-12-01

### Added
- Image Embedding - Drag and drop image files (.png, .jpg, .jpeg, .gif, .svg, .webp) onto saved documents to automatically copy them to `./images/` directory and insert markdown image syntax
- Relative image path support - Images referenced with relative paths (e.g., `./images/photo.png`) are loaded and displayed in preview modes
- Image validation - File size limits (10MB max), extension whitelist, and path traversal protection for secure image handling
- Document save requirement - Images can only be embedded in saved documents to ensure proper relative path resolution
- Inline Text Editing - Click on paragraphs, headings, lists, tables, or blockquotes in Rendered view to edit text directly. Changes sync to raw markdown on blur while preserving formatting markers

### Changed
- MAJOR VERSION BUMP - Image embedding feature represents significant new functionality

## [2.8.11] - 2025-11-29

### Added
- Word Wrap Toggle - Toggle line wrapping in Raw/Code view with toolbar button, keyboard shortcut (Cmd+Alt+W), or View menu item. Preference persists across sessions.

### Changed
- Reformatted CHANGELOG.md to strict Keep a Changelog format with categorized entries
- Updated mdviewer-lead-dev agent with changelog skill for consistent formatting

## [2.8.10] - 2025-11-29

### Added
- Open Recent expanded to 50 files with full file paths for better identification
- Always on Top window preference in Window menu, persists across sessions
- Right-click context menu for Cut/Copy/Paste/Select All, Search with Perplexity, and formatting
- Install/Upgrade script (`scripts/Install mdviewer.command`)
- Uninstall script (`scripts/Uninstall mdviewer.command`)

### Fixed
- Recent files now saved for drag-and-drop and double-click opened files

## [2.8.9] - 2025-11-27

### Added
- Tab context menu - Right-click any tab to reveal file in Finder
- Disabled state for unsaved documents (no file path)

### Security
- Full security validation (IPC origin, rate limiting, path safety checks)

## [2.8.8] - 2025-11-26

### Fixed
- Tooltips no longer get cut off at window edges (right-aligned toolbar buttons)

## [2.8.7] - 2025-11-26

### Changed
- Updated feature roadmap with code signing phases

## [2.8.6] - 2025-11-26

### Added
- Unsaved changes prompts when closing tabs or quitting with modified documents
- Dialog options: Save, Don't Save, Cancel for individual tabs; Save All for app quit

## [2.8.5] - 2025-11-26

### Added
- Recent Files menu (File -> Open Recent) with last 10 files and Clear Recent option
- New files default to Raw view for immediate editing

### Fixed
- Tab name now updates after saving an untitled document

## [2.8.4] - 2025-11-26

### Added
- File -> Save menu item with Cmd+S accelerator

### Changed
- Save dialog now defaults to ~/Documents/ directory for new files

## [2.8.3] - 2025-11-26

### Added
- Horizontal rule button to formatting toolbar

### Changed
- Removed "Markdown Viewer" title from toolbar for cleaner look
- Right-aligned view mode buttons (Rendered/Raw/Split/Text) on toolbar

## [2.8.2] - 2025-11-26

### Added
- File -> New (Cmd+N) menu item to create empty document tabs
- "+" button next to tabs for quick new document creation
- Smart naming: "Untitled", "Untitled 2", "Untitled 3", etc.

### Fixed
- Tab close buttons not working (stale closure in useDocuments)
- Tab reintegration for unsaved documents
- Editing in spawned windows (document ID mismatch)

## [2.8.1] - 2025-11-25

### Removed
- DOCX export feature removed to simplify codebase
- Removed `docx` dependency (~170 transitive dependencies)

### Changed
- Save dialog now offers Markdown, PDF, and Text formats only

## [2.8.0] - 2025-11-25

### Added
- Find in Any View - Search for text across all view modes
- React-based highlighting in Rendered/Text views
- Custom Undo/Redo History per-document with Cmd+Z and Cmd+Shift+Z
- Debounced history entries (300ms) grouping rapid typing
- Maximum 100 history entries per document

### Fixed
- Code block background in light themes (now uses CSS variable)
- Checkbox contrast across all themes with custom styling
- Split view divider dragging (stale event reference)

## [2.7.13] - 2025-11-25

### Added
- Advanced Formatting Toolbar with headings dropdown, code block, blockquote, and link buttons
- Headings Dropdown (H1-H6) with visual preview
- Code Block button wraps selection in triple backticks
- Blockquote button prefixes lines with `>`
- Link button creates markdown link format
- Dropdown menu with click-outside-to-close and fade-in animation

## [2.7.12] - 2025-11-25

### Added
- Synchronized Text Selection between Raw and Rendered views in Split mode
- Bidirectional text highlighting with blue pulsing effect
- Content-based matching that ignores markdown syntax

## [2.7.11] - 2025-11-25

### Security
- DevTools menu item now hidden in production builds
- Verified Electron Fuses properly configured (RunAsNode=false, EnableCookieEncryption=true, etc.)
- Phase 3 security audit complete

## [2.7.10] - 2025-11-25

### Security
- Fixed inverted error sanitization logic in main process
- Production now returns generic errors; development returns detailed errors with sanitized paths

## [2.7.9] - 2025-11-25

### Changed
- Tables in Text View now render as ASCII box-drawing format instead of TSV
- Proper column width calculation with content-aware padding

## [2.7.8] - 2025-11-25

### Security
- Implemented file integrity validation for markdown files
- UTF-8 validation with manual byte-level checking
- BOM handling for Windows editor compatibility
- Binary file detection (null bytes, control character ratio)
- User-friendly error dialogs and security logging

## [2.7.7] - 2025-11-25

### Security
- Implemented clipboard sanitization for secure copy operations
- HTML sanitization removes dangerous elements and event handlers
- URL protocol validation blocks javascript:, vbscript:, data:, etc.
- Text sanitization removes null bytes and control characters

## [2.7.6] - 2025-11-25

### Security
- Enhanced external URL security with allowlist/blocklist
- Blocked protocols: javascript:, vbscript:, file:, data:, blob:, about:, chrome:
- URL length limit (2048 chars) prevents DoS
- URL normalization prevents encoding bypass attacks

## [2.7.5] - 2025-11-25

### Security
- Added file size validation in renderer process (10MB limit)
- Defense-in-depth validation in handleFileDrop and useFileHandler
- User-friendly error messages for oversized files

## [2.7.4] - 2025-11-25

### Security
- Fixed esbuild CVE-2025-23081 vulnerability (GHSA-67mh-4wv8-2f99)
- Upgraded Vite from v5.4.21 to v6.4.1
- Updated esbuild from v0.24.x to v0.25.12

## [2.7.3] - 2025-11-25

### Added
- Text View Mode for plain text display (fourth view mode)
- Headings converted to UPPERCASE (H1) or title case (H2+)
- Tables export as tab-separated values
- Save as .txt with markdown stripped

## [2.7.2] - 2025-11-25

### Security
- Fixed PDF Export Data Leakage vulnerability
- Changed CSP from `img-src *` to `img-src 'self' data: blob:`
- Changed CSP from `font-src *` to `font-src 'self' data:`

## [2.7.1] - 2025-11-24

### Security
- Strict CSP in Production - eliminated `unsafe-inline` from style-src
- Replaced react-syntax-highlighter with rehype-highlight (CSS classes)
- Converted inline styles to CSS custom properties
- Added highlight.js CSS themes for all 4 color schemes

## [2.7.0] - 2025-11-24

### Added
- Copy to Clipboard button on all code blocks
- Appears on hover with semi-transparent design
- Visual feedback (checkmark) on successful copy

## [2.6.8] - 2025-11-24

### Changed
- Refactored default content loading to import from README.md
- Updated documentation and removed completed roadmap items

## [2.6.7] - 2025-11-23

### Security
- Fixed rate limiter memory leak (CVSS 7.5 -> 0.0) with periodic cleanup
- Added IPC origin validation for all 8 IPC handlers (CVSS 6.5 -> 0.0)
- Validates sender is from known BrowserWindow instance

## [2.6.6] - 2025-11-23

### Fixed
- Syntax highlighting rendering issues in code blocks
- Theme-aware syntax highlighting for all 4 themes
- Monospace font rendering across all code elements

## [2.6.5] - 2025-11-23

### Security
- Added strict Content Security Policy to PDF export HTML
- CSP blocks all scripts, objects, and iframes in generated PDFs

### Added
- Feature Roadmap section to README

## [2.6.4] - 2025-11-23

### Security
- Fixed critical path traversal vulnerability in drag-and-drop
- Implemented secure IPC for file reading with strict path validation
- Enforced file extension checks and size limits

### Changed
- Renamed view modes: "Preview" -> "Rendered", "Code" -> "Raw"
- Updated all button labels, tooltips, and keyboard shortcut descriptions

## [2.6.3] - 2025-11-23

### Added
- Scroll position indicator in Raw view

### Fixed
- Increased right-side padding to prevent text cutoff by scrollbar
- Horizontal scrolling in Rendered view with overflow-x: hidden
- Long URLs now wrap properly in Rendered view

## [2.6.2] - 2025-11-23

### Added
- Real-time incremental search highlighting
- Highlights appear immediately when typing in find input

### Fixed
- Undo/redo functionality after "Replace All"
- Highlight alignment with background layer approach

## [2.6.1] - 2025-11-22

### Fixed
- Scroll bars appearing in code blocks in PDF exports
- Text wrapping for long code lines using white-space: pre-wrap
- Long URLs break at appropriate points
- Table cells wrap content properly

## [2.6.0] - 2025-11-22

### Changed
- Save As now offers both Markdown and PDF export in unified dialog
- File format detected based on chosen extension
- Removed separate Export PDF button

## [2.5.0] - 2025-11-22

### Added
- Save As functionality with Cmd+S keyboard shortcut
- Native file save dialog for location and filename selection
- Find & Replace in Code and Split views
- Case-sensitive/insensitive search toggle
- Match navigation with Previous/Next buttons
- Live match count display
- Split View Mode showing code editor and preview side-by-side
- Resizable divider between panes (20-80% range)

## [2.4.0] - 2025-11-22

### Added
- Solarized Light theme
- Solarized Dark theme
- Theme cycling through 5 themes
- PDF Export functionality with professional formatting
- Custom CSS tooltips for instant feedback
- Descriptive tooltips with keyboard shortcuts

## [2.3.0] - 2025-11-22

### Added
- External Link Handling - links open in external browser
- Confirmation dialog before opening external URLs
- URL preview in dialog to prevent phishing
- Protocol validation (http/https only)

## [2.2.0] - 2025-11-22

### Security
- Path Traversal Protection for unauthorized file access (MODERATE)
- Input Validation for IPC messages (MODERATE)
- Rate Limiting at 100 calls/second on all IPC handlers (LOW)
- File Size Limits of 50MB max file, 10MB max IPC content (LOW)
- Runtime Protection blocking external URL navigation (LOW)
- Resource Limits with maximum 10 concurrent windows
- Memory Leak Fix in droppedTabs (LOW)
- Error Sanitization preventing information disclosure (LOW)

### Added
- Security-focused ESLint configuration
- npm scripts for linting

## [2.1.2] - 2025-11-22

### Security
- Removed local system paths from documentation

## [2.1.1] - 2025-11-21

### Fixed
- "Object has been destroyed" error when opening files after closing all windows on macOS
- Window lifecycle management with proper 'closed' event handler

## [2.1.0] - 2025-11-21

### Changed
- Migrated entire codebase from JavaScript to TypeScript (16 files)
- Added strict type checking with zero compilation errors
- Created comprehensive type definitions for Electron IPC
- Configured separate tsconfig files for main, preload, and renderer

## [2.0.1] - 2025-11-21

### Changed
- Right-aligned version number in status bar

## [2.0.0] - 2025-11-21

### Changed
- Complete overhaul of tab and window management
- Robust drag-and-drop support for tabs between windows
- Smart window closing logic
- Enhanced stability and performance

## [1.4.3] - 2025-11-21

### Added
- Tab reconnection: Drag tabs back into main window
- Windows close automatically when last tab is dragged out

### Fixed
- "Untitled" window issue during drag-and-drop

## [1.4.2] - 2025-11-21

### Added
- Version display in status bar
- Offline-capable prototyping workflow

## [1.4.1] - 2025-11-21

### Fixed
- Markdown preview rendering issues (missing styles)
- CSS styling for preview elements to match dark theme

## [1.4.0] - 2025-11-21

### Added
- File -> Open menu with Cmd+O keyboard shortcut
- Drag-and-drop support for opening Markdown files
- Application menu with File, Edit, View, and Window menus

### Fixed
- Event listener accumulation causing duplicate tabs
- Default "Untitled" document persisting when opening files
- Race condition in file opening on macOS launch
- Memory leak in error notification timeout handling
- Race condition in tab closing state updates

### Removed
- Unused constants (FORMATTING, DIVIDER_STYLES)
- Unused useDebounce hook
- Unused propTypes.js file

## [1.3.0] - 2025-11-21

### Added
- Comprehensive ARIA labels and roles
- Keyboard shortcuts (Cmd+B/I/E/T)
- Enhanced focus indicators
- Screen reader support with aria-live regions
- User-friendly error notifications
- Automatic error dismissal after 5 seconds

### Changed
- Extracted custom hooks for state management
- Created constants file for configuration
- Added PropTypes validation
- Moved inline styles to CSS classes
- Memoized MarkdownPreview and CodeEditor components
- Optimized text statistics with useMemo

## [1.2.0] - 2025-11-21

### Added
- Multi-Tab Support for multiple Markdown files
- Drag-to-Spawn Windows from tabs

## [1.1.0] - 2025-11-21

### Added
- Toolbar Features: Copy, Theme Toggle, Formatting Buttons
- Status Bar with real-time statistics (words, chars, tokens)

## [1.0.0] - 2025-11-21

### Added
- Initial release with basic Markdown rendering
- Rendered/Raw view toggle
- Syntax highlighting

[3.3.1]: https://github.com/jwtor7/mdviewer/compare/v3.3.0...v3.3.1
[3.3.0]: https://github.com/jwtor7/mdviewer/compare/v3.1.0...v3.3.0
[3.1.0]: https://github.com/jwtor7/mdviewer/compare/v3.0.16...v3.1.0
[3.0.16]: https://github.com/jwtor7/mdviewer/compare/v3.0.15...v3.0.16
[3.0.15]: https://github.com/jwtor7/mdviewer/compare/v3.0.14...v3.0.15
[3.0.14]: https://github.com/jwtor7/mdviewer/compare/v3.0.13...v3.0.14
[3.0.13]: https://github.com/jwtor7/mdviewer/compare/v3.0.12...v3.0.13
[3.0.12]: https://github.com/jwtor7/mdviewer/compare/v3.0.11...v3.0.12
[3.0.11]: https://github.com/jwtor7/mdviewer/compare/v3.0.10...v3.0.11
[3.0.10]: https://github.com/jwtor7/mdviewer/compare/v3.0.9...v3.0.10
[3.0.9]: https://github.com/jwtor7/mdviewer/compare/v3.0.8...v3.0.9
[3.0.8]: https://github.com/jwtor7/mdviewer/compare/v3.0.7...v3.0.8
[3.0.7]: https://github.com/jwtor7/mdviewer/compare/v3.0.6...v3.0.7
[3.0.6]: https://github.com/jwtor7/mdviewer/compare/v3.0.5...v3.0.6
[3.0.5]: https://github.com/jwtor7/mdviewer/compare/v3.0.4...v3.0.5
[3.0.4]: https://github.com/jwtor7/mdviewer/compare/v3.0.3...v3.0.4
[3.0.3]: https://github.com/jwtor7/mdviewer/compare/v3.0.2...v3.0.3
[3.0.2]: https://github.com/jwtor7/mdviewer/compare/v3.0.1...v3.0.2
[3.0.1]: https://github.com/jwtor7/mdviewer/compare/v3.0.0...v3.0.1
[3.0.0]: https://github.com/jwtor7/mdviewer/compare/v2.8.11...v3.0.0
[2.8.11]: https://github.com/jwtor7/mdviewer/compare/v2.8.10...v2.8.11
[2.8.10]: https://github.com/jwtor7/mdviewer/compare/v2.8.9...v2.8.10
[2.8.9]: https://github.com/jwtor7/mdviewer/compare/v2.8.8...v2.8.9
[2.8.8]: https://github.com/jwtor7/mdviewer/compare/v2.8.7...v2.8.8
[2.8.7]: https://github.com/jwtor7/mdviewer/compare/v2.8.6...v2.8.7
[2.8.6]: https://github.com/jwtor7/mdviewer/compare/v2.8.5...v2.8.6
[2.8.5]: https://github.com/jwtor7/mdviewer/compare/v2.8.4...v2.8.5
[2.8.4]: https://github.com/jwtor7/mdviewer/compare/v2.8.3...v2.8.4
[2.8.3]: https://github.com/jwtor7/mdviewer/compare/v2.8.2...v2.8.3
[2.8.2]: https://github.com/jwtor7/mdviewer/compare/v2.8.1...v2.8.2
[2.8.1]: https://github.com/jwtor7/mdviewer/compare/v2.8.0...v2.8.1
[2.8.0]: https://github.com/jwtor7/mdviewer/compare/v2.7.13...v2.8.0
[2.7.13]: https://github.com/jwtor7/mdviewer/compare/v2.7.12...v2.7.13
[2.7.12]: https://github.com/jwtor7/mdviewer/compare/v2.7.11...v2.7.12
[2.7.11]: https://github.com/jwtor7/mdviewer/compare/v2.7.10...v2.7.11
[2.7.10]: https://github.com/jwtor7/mdviewer/compare/v2.7.9...v2.7.10
[2.7.9]: https://github.com/jwtor7/mdviewer/compare/v2.7.8...v2.7.9
[2.7.8]: https://github.com/jwtor7/mdviewer/compare/v2.7.7...v2.7.8
[2.7.7]: https://github.com/jwtor7/mdviewer/compare/v2.7.6...v2.7.7
[2.7.6]: https://github.com/jwtor7/mdviewer/compare/v2.7.5...v2.7.6
[2.7.5]: https://github.com/jwtor7/mdviewer/compare/v2.7.4...v2.7.5
[2.7.4]: https://github.com/jwtor7/mdviewer/compare/v2.7.3...v2.7.4
[2.7.3]: https://github.com/jwtor7/mdviewer/compare/v2.7.2...v2.7.3
[2.7.2]: https://github.com/jwtor7/mdviewer/compare/v2.7.1...v2.7.2
[2.7.1]: https://github.com/jwtor7/mdviewer/compare/v2.7.0...v2.7.1
[2.7.0]: https://github.com/jwtor7/mdviewer/compare/v2.6.8...v2.7.0
[2.6.8]: https://github.com/jwtor7/mdviewer/compare/v2.6.7...v2.6.8
[2.6.7]: https://github.com/jwtor7/mdviewer/compare/v2.6.6...v2.6.7
[2.6.6]: https://github.com/jwtor7/mdviewer/compare/v2.6.5...v2.6.6
[2.6.5]: https://github.com/jwtor7/mdviewer/compare/v2.6.4...v2.6.5
[2.6.4]: https://github.com/jwtor7/mdviewer/compare/v2.6.3...v2.6.4
[2.6.3]: https://github.com/jwtor7/mdviewer/compare/v2.6.2...v2.6.3
[2.6.2]: https://github.com/jwtor7/mdviewer/compare/v2.6.1...v2.6.2
[2.6.1]: https://github.com/jwtor7/mdviewer/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/jwtor7/mdviewer/compare/v2.5.0...v2.6.0
[2.5.0]: https://github.com/jwtor7/mdviewer/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/jwtor7/mdviewer/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/jwtor7/mdviewer/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/jwtor7/mdviewer/compare/v2.1.2...v2.2.0
[2.1.2]: https://github.com/jwtor7/mdviewer/compare/v2.1.1...v2.1.2
[2.1.1]: https://github.com/jwtor7/mdviewer/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/jwtor7/mdviewer/compare/v2.0.1...v2.1.0
[2.0.1]: https://github.com/jwtor7/mdviewer/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/jwtor7/mdviewer/compare/v1.4.3...v2.0.0
[1.4.3]: https://github.com/jwtor7/mdviewer/compare/v1.4.2...v1.4.3
[1.4.2]: https://github.com/jwtor7/mdviewer/compare/v1.4.1...v1.4.2
[1.4.1]: https://github.com/jwtor7/mdviewer/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/jwtor7/mdviewer/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/jwtor7/mdviewer/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/jwtor7/mdviewer/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/jwtor7/mdviewer/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/jwtor7/mdviewer/releases/tag/v1.0.0
