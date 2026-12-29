# Security Model

mdviewer implements defense-in-depth security with multiple layers of protection.

## Process Isolation

### Sandboxed Renderer
- `sandbox: true` in BrowserWindow webPreferences
- Renderer process cannot access Node.js APIs directly
- All file system operations must go through IPC to main process

### Context Isolation
- `contextIsolation: true` prevents renderer from accessing Electron internals
- `nodeIntegration: false` blocks direct Node.js access
- Preload script uses `contextBridge` to expose a limited, safe API

### Electron Fuses (Production)
- `RunAsNode: false` - Prevents spawning Node.js from Electron
- `EnableCookieEncryption: true` - Encrypts session cookies
- `EnableNodeOptionsEnvironmentVariable: false` - Blocks NODE_OPTIONS
- `EnableNodeCliInspectArguments: false` - Disables debugging flags
- `OnlyLoadAppFromAsar: true` - Loads only from packaged archive

## Image text recognition

Rendered sends a PNG snapshot of an already displayed image through validated IPC. The main process checks the byte limit, PNG signature and maximum edge of 2,048 pixels. It passes the snapshot on standard input to a bundled Swift helper that runs Apple Vision locally. The helper accepts no file paths or URLs. The app limits concurrent recognition processes to two, caps their run time and output, and caches up to 20 recognition results per window in memory.

The native Copy Image command uses Electron’s hit test at the click location. The renderer supplies coordinates and selection state, with no clipboard access through the image menu API.

## IPC validation

The preload exposes named methods through `contextBridge`. The validated request handlers check the sender window, require a present sender frame identical to the current main frame, apply a per-window and per-handler rate limit and parse the payload. The limit is 100 calls per second. The cleanup timer runs every 60 seconds and does not keep the process alive. Event listeners such as document activation, file watching and tab acknowledgments check their frame and payload separately.

The renderer uses the type inferred from `SaveFileDataSchema` in `src/types/ipc-schemas.ts`.

| Save field | Meaning |
| --- | --- |
| `content` | Markdown string, limited to 10,485,760 UTF-16 code units |
| `filename` | Nonempty display name used to suggest a filename |
| `filePath` | Current source path or `null`, used for the filename suggestion and source checks |
| `binding` | Optional document token and last confirmed disk revision |

## File access and Save

`isPathSafe()` checks extensions. The open path accepts Markdown and the configured conversion formats. A selection, native drop or paste can authorize reads for the selected path and its resolved name in one window. The main process rechecks that mapping on subsequent file requests.

Every document save and export requires a new selection in the native save dialog. Only the path returned by the dialog can become the destination. The strict save schema rejects extra fields, including the former `saveAs` flag. A file path or document token cannot authorize a write.

After a Markdown read or save, the main process issues a document token to track the tab and check its disk revision. The owning renderer activates the token when the tab mounts. Tab closure and path changes retire the old token. A transferred tab gets a separate token in the destination window. Main-frame navigation clears grants.

- Open Markdown files suggest a copy name. Converted inputs default to a sibling Markdown filename. The main process rejects symbolic links at the destination, unsupported output extensions and attempts to export over the converted source.
- The file watcher reloads clean documents. A dirty tab keeps its changes. If the user selects the open document’s original destination, the main process compares its last confirmed revision with the file identity, modification time and bytes on disk, even when a watch event has not arrived. A mismatch requires a user decision.
- Saves are ordered per document in the renderer and per resolved destination in the main process. Writes go to an exclusive sibling, preserve existing POSIX ownership and permission bits, flush and recheck the destination and requesting window before publication. On macOS the bundled helper copies access control lists and extended attributes between verified file descriptors. A helper failure stops publication. Existing destinations use rename. New destinations use a link that fails if the name is already taken. External programs do not participate in this queue.
- The result distinguishes a saved Markdown file, a reload and a PDF or plain-text export. An export never clears unsaved Markdown changes.

## Navigation and external links

The main-frame `will-navigate` handler rejects renderer-initiated navigation in production. During development it permits the Vite server origin. The window-open handler denies popups. External links go through `validateExternalUrl()`, which checks length and protocol. The allowlist contains HTTP, HTTPS and the macOS System Settings scheme. The Perplexity context-menu action uses a fixed HTTPS destination and includes at most 1,000 Unicode code points from the trimmed selection.

## Content size limits

`src/constants/index.ts` defines a 50 MiB file-read limit, a 10,485,760-code-unit document limit and a 10 MiB image limit. Clipboard images are size-checked before the renderer reads them. The main process bounds the data URI before decoding and checks the decoded size. It maps `image/svg+xml` to `.svg`. The subtype allowlist classifies the input and does not authenticate the bytes. File and data pastes create images exclusively and retry name collisions.

## File Integrity Validation

`validateFileContent()` in `src/utils/fileValidator.ts`:
- UTF-8 validation (manual byte-level checking)
- BOM detection and stripping
- Binary file detection (null bytes, control character ratio)

## Clipboard Sanitization

`sanitizeHtml()` and `sanitizeText()` in `src/utils/clipboardSanitizer.ts`:
- Removes dangerous HTML elements (script, iframe, object)
- Strips event handlers (onclick, onerror, etc.)
- Validates URL protocols in href/src attributes
- Adds `rel="noopener noreferrer"` to links

## Content Security Policy

The source `index.html` and packaged renderer use the following policy. Vite adds inline script support only when serving development hot reload. The build checks the script directive in the emitted HTML.

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
```

Each expanded Mermaid window generates a fresh nonce for its script and stylesheet. Its default policy is `'none'` and images use `data:`. The SVG is displayed as a base64 image. The generated PDF page also defaults to `'none'`, uses a nonce for its stylesheet, allows local and data fonts, and permits local, data and blob images.

## ESLint Security Rules

Static analysis via `eslint-plugin-security`:
- `detect-non-literal-fs-filename`: Warns on dynamic file paths
- `detect-unsafe-regex`: Flags ReDoS-vulnerable patterns
- `detect-eval-with-expression`: Blocks eval() with variables
- `detect-child-process`: Warns on process spawning

Additional plugin `eslint-plugin-no-secrets` detects hardcoded credentials.

## Security Architecture Diagram

```
+------------------+     contextBridge     +------------------+
|  Renderer (React) | <----------------->  |  Preload Script  |
|  - Sandboxed     |    (limited API)     |  - contextBridge |
|  - No Node.js    |                      +--------+---------+
+------------------+                               |
                                                   | IPC
                                                   v
                            +------------------------------------------+
                            |           Main Process                    |
                            |  +----------------+  +------------------+ |
                            |  | ipcValidation  |  | pathValidation   | |
                            |  | - Zod schemas  |  | - isPathSafe     | |
                            |  | - Origin check |  | - validateUrl    | |
                            |  | - Rate limit   |  +------------------+ |
                            |  +----------------+                       |
                            +------------------------------------------+
```

## References

- [Electron Security Checklist](https://www.electronjs.org/docs/latest/tutorial/security)
- [OWASP Electron Security Guide](https://cheatsheetseries.owasp.org/cheatsheets/Electron_Security_Cheat_Sheet.html)
