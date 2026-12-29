# mdviewer

[![Checks](https://github.com/jwtor7/mdviewer/actions/workflows/repo-hygiene.yml/badge.svg?branch=main)](https://github.com/jwtor7/mdviewer/actions/workflows/repo-hygiene.yml)
![Version](https://img.shields.io/badge/version-6.1.0-blue.svg)
![License](https://img.shields.io/badge/license-MIT-green)

mdviewer is a Markdown viewer and editor for macOS. Open a file to read it, copy a passage or grab text from an image. Switch to **Editable** to revise the formatted document in place, or use **Split** to see how your edits change the Markdown.

[View modes](#view-modes) · [Copying](#copying-text-images-and-code) · [Editing](#editing-and-saving) · [Shortcuts](#keyboard-shortcuts) · [Installation](#installation) · [Changelog](./CHANGELOG.md)

## What's new in 6.1.0

`Cmd+S` and `Cmd+Shift+S` always open **Save As**. For example, if you open `notes.md`, mdviewer suggests `notes copy.md`. Canceling leaves the original and your draft untouched.

Press `Cmd+Shift+O` to open the document outline in Rendered, Editable, Raw or Split. Click a heading or use the arrow keys and Enter. Both Split panes follow the same section as you scroll. Use `Cmd+1` through `Cmd+8` for the first eight tabs and `Cmd+9` for the last.

## What's new in 6.0.1

Moving a tab to a new window preserves unsaved edits. If you keep typing while a save finishes, the tab stays open. Inline edits also preserve formatting around spaces and link labels as you type.

## What's new in 6.0.0

**Rendered** is now a read-only preview. You can select text across paragraphs without moving a cursor into the document or changing a task by accident. Apple Vision makes text inside images selectable on your Mac.

**Editable** brings inline editing to its own view. You can change a task label independently of its checkbox, edit code directly and undo changes across blocks. The preview pane in Split supports the same edits.

## View modes

Press `Cmd+E` to cycle through these five views in order. mdviewer starts in Rendered and opens new blank documents in Raw.

| View | What you can do |
| --- | --- |
| **Rendered** | Read and copy formatted text, recognized image text, whole images and code. Checkboxes are locked. |
| **Raw** | Edit Markdown source, including link destinations, code fences and Mermaid diagrams. |
| **Split** | Edit the source on the left or the formatted content on the right with synchronized scrolling. Drag the divider to resize the panes. |
| **Text** | Read and copy a plain-text version with Markdown formatting removed. |
| **Editable** | Click directly into a paragraph, heading, list item, task label, quote, table cell or code block to edit it. |

### Copying text, images and code

- **A passage.** Drag across the text in Rendered and press `Cmd+C`.
- **Text inside an image.** In Rendered, move the pointer over the words. When the text cursor appears, drag to select them and press `Cmd+C`. Recognition runs locally as images come into view. It can take a moment, and accuracy depends on the image.
- **The whole image.** In Rendered, right-click the image and choose **Copy Image**. If you selected words inside the image, **Copy** copies just those words.
- **A code block.** Click the small copy button on the block. It copies the latest code without the surrounding Markdown fences.
- **The entire document.** Use **Copy** in the toolbar. Raw copies Markdown, Text copies plain text and the other views copy the rendered content. Recognized image text stays out of the document copy.

### Editing and saving

In Editable or the Split preview, click a checkbox to toggle it. Click the words beside it to rename the task. Nested tasks keep their own labels and checkboxes.

Click a line such as `let count = 42` to change the value, either inside a paragraph or in a code block. Markdown updates as you type. Syntax highlighting refreshes when you leave the block. To change the language on a code fence or edit other Markdown syntax, use Raw or the source pane in Split.

Use `Cmd+Z` and `Cmd+Shift+Z` to undo and redo in the current tab. You can do this while the cursor is still in the block. Each tab keeps its own history.

Choose **File → Save As…**, click the toolbar’s save button or press `Cmd+S` or `Cmd+Shift+S`. Choose a name and location every time. To replace an existing file, select it and confirm replacement in the macOS dialog. Saving a Markdown copy switches the tab to that copy. Converted documents suggest a sibling `.md` file. PDF and plain-text exports leave unsaved Markdown changes marked in the tab.

If a file changes on disk, clean tabs reload automatically. An edited tab keeps its draft. If you select the original and it has changed, **Cancel** leaves both versions alone, **Save As** lets you choose another path, **Reload** discards your edits and **Overwrite** replaces the disk version.

When you close a tab or quit, **Save As** or **Save All** opens a dialog for each draft. Canceling stops the close or quit and keeps the remaining drafts open.

## Supported Formats

Markdown opens directly. To convert other file types to Markdown, mdviewer uses [Microsoft MarkItDown](https://github.com/microsoft/markitdown). See [Installation](#installation) for the optional dependencies.

| Category | Extensions |
| --- | --- |
| Markdown | `.md`, `.markdown` |
| Documents | `.pdf`, `.docx`, `.pptx`, `.xlsx`, `.epub`, `.rtf` |
| Web and data | `.html`, `.htm`, `.csv`, `.json`, `.xml` |
| Plain text | `.txt`, `.rst` |
| Images | `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.tiff`, `.bmp` |
| Audio and video | `.wav`, `.mp3`, `.m4a`, `.mp4` |
| Archives | `.zip` |

**Images in Markdown** use the built-in Apple Vision helper for text selection. To insert an image, save the Markdown file first, then paste the image into Editable or the Split preview. mdviewer saves a copy in `./images/` beside the document and inserts a relative link. Opening a standalone image runs MarkItDown conversion.

**Audio and video transcription** requires an internet connection. MarkItDown sends audio to Google's speech recognition service. Check that the recording is suitable for that service before opening it for transcription.

## Features

- Open several documents in tabs, reorder them or drag a tab into a separate window. **Open Recent** keeps up to 50 files.
- Read GitHub Flavored Markdown with tables, task lists, strikethrough, highlighted code and Mermaid diagrams. Open a diagram in a separate window to zoom in.
- Find text in any view. In Raw and Split, Find and Replace use Markdown source. The rendered and plain-text previews show up to 500 highlights. Rendered and Editable skip code.
- In an expanded Mermaid diagram, press `+` or `=` to zoom in, `-` to zoom out, `0` to fit and `Esc` to close.
- Track a word count goal, estimated reading time, lines, characters and estimated tokens in the status bar.
- Choose System, Light, Dark, Solarized Light or Solarized Dark. System follows the current macOS appearance.
- Use **Read Aloud** to listen locally, adjust playback speed and move between sentences or chapters. Narration uses the optional [Kokoro voice](#read-aloud-neural-voice-optional) or the built-in macOS voice.

### Privacy and security

Markdown editing, image text recognition and Read Aloud run locally. The renderer runs in a sandbox with context isolation. The main process validates file access and image recognition requests. See the [security model](./docs/SECURITY-MODEL.md) for details.

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Cmd+N` | New document |
| `Cmd+O` | Open file dialog |
| `Cmd+S` or `Cmd+Shift+S` | Open Save As for Markdown, PDF or plain text |
| `Cmd+C` | Copy the selection |
| `Cmd+W` | Close tab |
| `Cmd+1`–`Cmd+9` | Switch to tab 1–8 (`Cmd+9` jumps to the last tab) |
| `Cmd+F` | Find in all views, replace in Raw and Split |
| `Cmd+Shift+O` | Toggle the document outline outside Text view |
| `Cmd+B` | Bold in the source editor |
| `Cmd+I` | Italic in the source editor |
| `Cmd+E` | Cycle through the five views |
| `Cmd+T` | Cycle themes |
| `Cmd+Alt+W` | Toggle word wrap |
| `Cmd+Z` | Undo in Editable, Raw or Split |
| `Cmd+Shift+Z` / `Cmd+Y` | Redo in Editable, Raw or Split |
| `Cmd+Shift+R` | Start / pause / resume reading |
| `Cmd+Shift+.` | Stop reading |
| `Cmd+Shift+→` / `Cmd+Shift+←` | Next / previous sentence while reading |
| `Cmd+Shift+]` / `Cmd+Shift+[` | Next / previous chapter while reading |
| `Cmd+Alt+Shift+R` | Read from cursor (last-clicked paragraph in Rendered or Editable, text cursor in Raw or Split) |

## Installation

### From source

Use macOS with Xcode Command Line Tools for the Swift and C helpers, Node.js and npm. The repository pins Node 26.13.0 and npm 10.8.2 through Volta. For document conversion, install [uv](https://docs.astral.sh/uv/) or Python 3.10 or later.

```bash
git clone https://github.com/jwtor7/mdviewer.git
cd mdviewer
npm ci
npm start
```

The postinstall script creates `.venv/` and installs `markitdown[all]` for development. Run `npm run setup:venv` to recreate it. Starting or packaging the app compiles the Swift helper for image text recognition.

### Install or upgrade on macOS

```bash
npm run package
```

Quit the installed copy of mdviewer. In Finder, open `out/mdviewer-darwin-arm64/` on Apple silicon or `out/mdviewer-darwin-x64/` on Intel. Drag `mdviewer.app` into Applications and choose **Replace** when upgrading. This keeps your preferences and recent files.

The separate `scripts/Install mdviewer.command` script performs a clean install and removes existing app data before building. Use the bundle replacement above to keep your settings.

### Convert other file types

The packaged app includes everything needed to read Markdown and select text in embedded images. For other file types, install MarkItDown on your `PATH`. Audio and video conversion also use `ffmpeg`.

```bash
uv tool install 'markitdown[all]'
brew install ffmpeg
```

### Read Aloud Neural Voice (optional)

Read Aloud uses the built-in macOS voice when Kokoro is unavailable. To enable the local [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) Heart voice, install `kokoro-onnx` and `soundfile` for `python3`. Download the [model and voices](https://github.com/thewh1teagle/kokoro-onnx/releases) and place them under `~/.cache/hyperframes/tts/` or `$MDVIEWER_KOKORO_DIR`.

```text
models/kokoro-v1.0.onnx
voices/voices-v1.0.bin
```

### Uninstalling

Move mdviewer from Applications to the Trash to remove the app. To remove app data as well, run `./scripts/Uninstall\ mdviewer.command`.

## Development

```bash
npm start              # Run with hot reload
npm run typecheck      # Check TypeScript
npm run lint           # Run ESLint
npm test               # Run Vitest and packaging checks
npm run test:watch     # Watch for changes
npm run test:coverage  # Generate a coverage report
npm run make           # Build distributable packages
```

Tests use Vitest, React Testing Library and jsdom. Most tests live beside the source files they cover. To check Finder file associations and the bundled Vision helper, use the packaged app.

## Architecture

```
src/
├── main.ts           Main process entry
├── preload.ts        Context-isolated IPC bridge
├── renderer.tsx      React entry
├── App.tsx           Application shell
├── main/             Modular main-process code
│   ├── security/     IPC validation, rate limiting, path validation
│   ├── storage/      Preferences, recent files
│   ├── markitdown.ts Document conversion and PATH lookup
│   ├── imageText.ts  Image validation and local recognition
│   ├── windowManager.ts
│   ├── openFileRouter.ts
│   ├── fileWatcher.ts
│   └── tts/          Kokoro and macOS speech engines
├── components/       MarkdownPreview, PreviewImage, CodeBlock, CodeEditor
├── hooks/            useDocuments, useInlineEditing, useSaveFile, ...
├── types/            Type definitions + Zod IPC schemas
├── utils/            Inline Markdown edits, text stats, PDF export, speech
└── constants/        Configuration values
```

The Swift helper in [native/ImageText.swift](./native/ImageText.swift) reads a PNG from standard input and returns the recognized lines and their positions. The preview uses those positions to align selectable text with the displayed image.

<details>
<summary>Architecture diagram</summary>

![Architecture diagram](./docs/architecture-diagram.png)

</details>

## Changelog

- **v6.1.0** opens Save As for every save, adds a scrollable Document Outline sidebar (`Cmd+Shift+O`), synchronized Split-view scrolling and quick tab switching (`Cmd+1`–`Cmd+9`), and improves performance, CSP and IPC security.
- **v6.0.1** protects edits during saves, tab moves and narration, and preserves inline Markdown formatting.
- **v6.0.0** adds a read-only Rendered view with image text selection and **Copy Image**, plus a separate Editable view with task and code editing and per-tab undo and redo.

See the [full changelog](./CHANGELOG.md) for earlier releases.

## Contributing

Issues and pull requests are welcome. Before opening a PR, read [docs/REPO-HYGIENE.md](docs/REPO-HYGIENE.md) for the rules on what doesn't belong in commits (absolute home paths, local agent state, secrets) and how the pre-commit hook and CI workflow enforce them.

## License

MIT — see [LICENSE](LICENSE).

## Author

**Junior Williams**

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://ca.linkedin.com/in/juniorw)
[![YouTube](https://img.shields.io/badge/YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://www.youtube.com/@jr.trustcyber)
[![Substack](https://img.shields.io/badge/Substack-FF6719?style=for-the-badge&logo=substack&logoColor=white)](https://substack.com/@trustcyber)
[![X (Twitter)](https://img.shields.io/badge/X-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/TrustCyberJR)

## Acknowledgments

- [Electron](https://www.electronjs.org/) for the runtime
- [React](https://react.dev/) for the UI
- [react-markdown](https://github.com/remarkjs/react-markdown) for rendering
- [rehype-highlight](https://github.com/rehypejs/rehype-highlight) for code blocks
- [microsoft/markitdown](https://github.com/microsoft/markitdown) for universal document conversion
- [mermaid](https://mermaid.js.org/) for diagrams
