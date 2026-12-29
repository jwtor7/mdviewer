/* eslint-disable security/detect-non-literal-fs-filename */
import { recognizeImageText } from './main/imageText.js';
import { app, Menu, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { mermaidWindowHtml } from './main/mermaidWindow.js';
import fs from 'node:fs';
import { promises as fsPromises } from 'node:fs';
import os from 'node:os';
import { SECURITY_CONFIG, IMAGE_CONFIG } from './constants/index.js';
import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron';
import type { FileOpenData } from './types/electron';
import { generatePDFHTML } from './utils/pdfRenderer.js';
import { createDocumentStore, type SaveContext } from './main/storage/documentStore.js';
import { createRecentFiles } from './main/storage/recentFiles.js';
import { decodeImageData, storeImage } from './main/storage/imageFiles.js';
import { readMarkdown } from './main/storage/documentFiles.js';
import { isMainFrame, withIPCHandlerNoInput, withValidatedIPCHandler } from './main/security/ipcValidation.js';
import { isPathSafe, sanitizeError, validateExternalUrl } from './main/security/pathValidation.js';
import { isMarkdownFile, isConvertibleFile, convertToMarkdown, MarkitdownNotInstalledError } from './main/markitdown.js';
import {
  SaveFileDataSchema,
  ReadFileDataSchema,
  ExportPdfDataSchema,
  CreateWindowForTabDataSchema,
  ShowUnsavedDialogDataSchema,
  RevealInFinderDataSchema,
  ReadImageFileDataSchema,
  ImageSnapshotSchema,
  ImageMenuSchema,
  CopyImageToDocumentDataSchema,
  SaveImageFromDataSchema,
  OpenExternalUrlDataSchema,
  OpenMermaidWindowDataSchema,
  OpenFilePathDataSchema,
  SpeakTextDataSchema,
  type SaveFileDataInput,
  type ReadFileDataInput,
  type SpeakTextDataInput,
} from './types/ipc-schemas.js';
import { startSpeech, stopSpeech, pauseSpeech, resumeSpeech, cleanupSpeech, setSpeechEndCallback, setEngineNotificationCallback, getEngineStatus, listVoices } from './main/tts/index.js';
import {
  createMenu,
  createWindow,
  beginQuit,
  setMainWindow,
  getOpenWindowCount,
  updateWindowMenu,
} from './main/windowManager.js';
import { watchFile, unwatchFile, isFileWatched } from './main/fileWatcher.js';
import { defocusExternalOpen } from './main/externalOpenDefocus.js';
import { routeOpenFile } from './main/openFileRouter.js';

/**
 * Gets the default directory for save dialogs.
 * Attempts to use ~/Documents/ if it exists, otherwise falls back to home directory.
 *
 * @returns The default directory path
 */
const getDefaultSaveDirectory = (): string => {
  try {
    const homeDir = os.homedir();
    const documentsDir = path.join(homeDir, 'Documents');

    // Check if Documents directory exists
    if (fs.existsSync(documentsDir)) {
      return documentsDir;
    }

    // Fall back to home directory
    return homeDir;
  } catch (error) {
    console.error('Error determining default save directory:', error);
    // Ultimate fallback to current working directory
    return process.cwd();
  }
};


// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let pendingFileToOpen: string | null = null;

// File grants come only from native selection, save dialogs, or the isolated preload.
const documentStore = createDocumentStore();
const fileGrants = new WeakMap<WebContents, Map<string, string>>();

function grantFile(sender: WebContents, filePath: string, resolved: string): void {
  if (sender.isDestroyed()) return;
  let grants = fileGrants.get(sender);
  if (!grants) {
    const windowGrants = new Map<string, string>();
    grants = windowGrants;
    fileGrants.set(sender, windowGrants);
    sender.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) {
        windowGrants.clear();
        documentStore.clear(sender);
      }
    });
  }
  grants.set(path.resolve(filePath), resolved);
}

function requireFile(sender: WebContents, filePath: string): string {
  const resolved = fileGrants.get(sender)?.get(path.resolve(filePath));
  if (!resolved || fs.realpathSync(filePath) !== resolved) {
    throw new Error('Select the file before accessing it.');
  }
  return resolved;
}

ipcMain.on('document-active', (event, value: unknown) => {
  if (!isMainFrame(event) || !value || typeof value !== 'object' ||
      !('token' in value) || typeof value.token !== 'string' ||
      !('active' in value) || typeof value.active !== 'boolean') return;
  documentStore.setActive(event.sender, value.token, value.active);
});

function requireSelectedFile(event: IpcMainInvokeEvent, filePath: string): string {
  if (!isMainFrame(event)) throw new Error('Invalid file request origin.');
  return requireFile(event.sender, filePath);
}

// Preferences management
interface AppPreferences {
  alwaysOnTop: boolean;
}

let appPreferences: AppPreferences = { alwaysOnTop: false };


/**
 * Gets the path to the preferences storage JSON file.
 * Stored in the app's userData directory for persistence across sessions.
 */
const getPreferencesPath = (): string => {
  return path.join(app.getPath('userData'), 'preferences.json');
};

/**
 * Loads app preferences from persistent storage.
 * Uses async file operations to avoid blocking the main thread.
 */
const loadPreferences = async (): Promise<void> => {
  try {
    const preferencesPath = getPreferencesPath();
    // Check if file exists before reading
    try {
      await fsPromises.access(preferencesPath);
    } catch {
      // File doesn't exist, use defaults
      appPreferences = { alwaysOnTop: false };
      return;
    }

    const data = await fsPromises.readFile(preferencesPath, 'utf-8');
    const parsed = JSON.parse(data);
    if (typeof parsed === 'object' && parsed !== null) {
      appPreferences = {
        alwaysOnTop: typeof parsed.alwaysOnTop === 'boolean' ? parsed.alwaysOnTop : false
      };
    }
  } catch (error) {
    console.error('Failed to load preferences:', error);
    appPreferences = { alwaysOnTop: false };
  }
};

/**
 * Saves app preferences to persistent storage.
 * Uses async file operations with debouncing to avoid blocking the main thread.
 */
let savePreferencesTimeout: NodeJS.Timeout | null = null;

const savePreferences = (): void => {
  // Debounce saves to avoid excessive disk writes
  if (savePreferencesTimeout) {
    clearTimeout(savePreferencesTimeout);
  }

  savePreferencesTimeout = setTimeout(async () => {
    try {
      const preferencesPath = getPreferencesPath();
      const dir = path.dirname(preferencesPath);
      // Ensure directory exists
      await fsPromises.mkdir(dir, { recursive: true });
      await fsPromises.writeFile(preferencesPath, JSON.stringify(appPreferences, null, 2), 'utf-8');
    } catch (error) {
      console.error('Failed to save preferences:', error);
    }
  }, 500); // 500ms debounce
};


const recentFiles = createRecentFiles(files => {
  createMenu(files, appPreferences, openFile, recentFiles.clear, savePreferences);
});

/**
 * Securely opens and reads a markdown file with validation.
 * Performs path traversal prevention, file extension validation, and file size limits.
 *
 * @param filepath - The file path to open
 * @param targetWindow - The window to send the file content to (defaults to mainWindow)
 */
const openFile = async (
  filepath: string,
  targetWindow: BrowserWindow | null = mainWindow,
  authorizedPath?: string,
): Promise<void> => {
  if (!targetWindow || targetWindow.isDestroyed()) return;
  const targetFrame = targetWindow.webContents.mainFrame;
  try {
    if (!isPathSafe(filepath)) {
      dialog.showErrorBox(
        'Invalid File',
        'This file type is not supported.'
      );
      return;
    }

    const resolved = authorizedPath ?? await fsPromises.realpath(filepath);
    const stats = await fsPromises.stat(resolved);
    if (!stats.isFile()) throw new Error('Selected path is not a file.');
    if (stats.size > SECURITY_CONFIG.MAX_FILE_SIZE) {
      const maxSizeMB = SECURITY_CONFIG.MAX_FILE_SIZE / (1024 * 1024);
      dialog.showErrorBox(
        'File Too Large',
        `The file exceeds the maximum size of ${maxSizeMB}MB.`
      );
      return;
    }

    let content: string;
    let isConverted = false;
    let revision: string | undefined;
    const ext = path.extname(filepath).toLowerCase();

    if (isConvertibleFile(filepath)) {
      try {
        content = await convertToMarkdown(resolved);
        isConverted = true;
      } catch (err) {
        console.error('markitdown conversion error:', err);
        if (err instanceof MarkitdownNotInstalledError) {
          dialog.showErrorBox(
            'markitdown Not Installed',
            `mdviewer needs the markitdown tool to convert ${path.basename(filepath)}.\n\nInstall it with one of:\n\n  • uv tool install 'markitdown[all]'\n  • pipx install 'markitdown[all]'\n  • pip install 'markitdown[all]'\n\nMake sure the 'markitdown' command is on your PATH, then try again.`
          );
        } else {
          dialog.showErrorBox(
            'Conversion Failed',
            `Could not convert ${path.basename(filepath)} to Markdown.\n\n${(err as Error).message}`
          );
        }
        return;
      }
    } else {
      ({ content, revision } = await readMarkdown(resolved));
    }

    if (content.length > SECURITY_CONFIG.MAX_CONTENT_SIZE) {
      const maxSizeMB = SECURITY_CONFIG.MAX_CONTENT_SIZE / (1024 * 1024);
      console.warn(`[SECURITY] Converted content exceeds ${maxSizeMB}MB for ${path.basename(filepath)}`);
      dialog.showErrorBox(
        'Content Too Large',
        `Converted content exceeds the maximum size of ${maxSizeMB}MB.`
      );
      return;
    }

    if (targetWindow && !targetWindow.isDestroyed() && targetWindow.webContents.mainFrame === targetFrame) {
      const fileData: FileOpenData = {
        filePath: filepath,
        content,
        name: path.basename(filepath),
        isConverted,
        originalFormat: ext,
        binding: revision && isMarkdownFile(resolved)
          ? documentStore.issue(targetWindow.webContents, filepath, resolved, revision) : undefined,
      };
      grantFile(targetWindow.webContents, filepath, resolved);
      targetWindow.webContents.send('file-open', fileData);

      recentFiles.add(filepath);
    }
  } catch (err) {
    const error = err as NodeJS.ErrnoException;
    console.error('Failed to read file:', sanitizeError(error));
    dialog.showErrorBox('Error', 'Failed to read file. Please try again.');
  }
};

// Tab drag and drop status tracking


// This channel is private to the isolated preload's trusted OS file events.
ipcMain.on('grant-native-files', (event, files: unknown) => {
  if (!isMainFrame(event) || !BrowserWindow.fromWebContents(event.sender) || !Array.isArray(files)) return;
  for (const filePath of files) {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) continue;
    const isImage = (IMAGE_CONFIG.ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(
      path.extname(filePath).toLowerCase()
    );
    if (!isImage && !isPathSafe(filePath)) continue;
    try {
      grantFile(event.sender, filePath, fs.realpathSync(filePath));
    } catch {
      // The selected file may have disappeared before the drop was processed.
    }
  }
});

ipcMain.handle(
  'open-file-path',
  withValidatedIPCHandler(
    { schema: OpenFilePathDataSchema, handlerName: 'open-file-path' },
    async ({ filePath }, event): Promise<void> => {
      const win = BrowserWindow.fromWebContents(event.sender);
      const selectedPath = requireSelectedFile(event, filePath);
      await openFile(filePath, win, selectedPath);
    }
  )
);

if (!app.isPackaged) {
  ipcMain.on('log-debug', (_event, { message, data }) => {
    console.log(`[RENDERER-DEBUG] ${message}`, data ? JSON.stringify(data) : '');
  });
}

// File watcher IPC: renderer tells main which files to watch for external changes
ipcMain.on('watch-file', (event, data: unknown) => {
  if (!data || typeof data !== 'object' || !('filePath' in data)) return;
  const { filePath } = data as { filePath: string };
  if (typeof filePath !== 'string') return;
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || !isMainFrame(event)) return;
  try {
    requireFile(event.sender, filePath);
    watchFile(filePath, win);
  } catch {
    // Only user-selected documents can be watched.
  }
});

ipcMain.on('unwatch-file', (event, data: unknown) => {
  if (!data || typeof data !== 'object' || !('filePath' in data)) return;
  const { filePath } = data as { filePath: string };
  if (typeof filePath !== 'string') return;
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && isMainFrame(event)) unwatchFile(filePath, win);
});

// close-window: Refactored to use IPC validation wrapper
ipcMain.handle(
  'close-window',
  withIPCHandlerNoInput<void>({ handlerName: 'close-window' }, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) {
      win.close();
    }
  })
);

ipcMain.handle(
  'open-external-url',
  withValidatedIPCHandler(
    { schema: OpenExternalUrlDataSchema, handlerName: 'open-external-url' },
    async (url: string, event): Promise<void> => {
      // Security: Comprehensive URL validation (HIGH-3 fix)
      // Uses allowlist approach with explicit blocklist for logging
      const validation = validateExternalUrl(url);
      if (!validation.isValid || !validation.sanitizedUrl) {
        console.warn(`[SECURITY] Blocked external URL: ${validation.error}`);
        throw new Error(validation.error || 'Invalid URL');
      }

      const sanitizedUrl = validation.sanitizedUrl;

      // Get the window to show the dialog
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win) {
        throw new Error('Window not found');
      }

      try {
        // Security: Show confirmation dialog before opening external URL
        // This prevents unintended navigation from malicious markdown content
        const result = await dialog.showMessageBox(win, {
          type: 'question',
          buttons: ['Open in Browser', 'Cancel'],
          defaultId: 0,
          cancelId: 1,
          title: 'Open External Link',
          message: 'Do you want to open this link in your default browser?',
          detail: sanitizedUrl,
        });

        // If user clicked "Open in Browser" (index 0)
        if (result.response === 0) {
          // Security: Use sanitized URL (normalized by URL parser)
          await shell.openExternal(sanitizedUrl);
          const parsedUrl = new URL(sanitizedUrl);
          console.log(`[SECURITY] Opened external URL: ${parsedUrl.origin}${parsedUrl.pathname}`);
        } else {
          console.log('[SECURITY] User cancelled external URL open');
        }
      } catch (err) {
        const error = err as Error;
        console.error('[SECURITY] Failed to open external URL:', error.message);
        throw new Error('Failed to open URL in browser');
      }
    }
  )
);

ipcMain.handle(
  'create-window-for-tab',
  withValidatedIPCHandler(
    { schema: CreateWindowForTabDataSchema, handlerName: 'create-window-for-tab' },
    async (data, event): Promise<void> => {
      const { filePath, content } = data;

      // Security: Validate content size
      if (content.length > SECURITY_CONFIG.MAX_CONTENT_SIZE) {
        const maxSizeMB = SECURITY_CONFIG.MAX_CONTENT_SIZE / (1024 * 1024);
        console.warn(`Content exceeds maximum size of ${maxSizeMB}MB`);
        throw new Error('Content too large');
      }

      // Security: Enforce window limit to prevent resource exhaustion
      if (getOpenWindowCount() >= SECURITY_CONFIG.MAX_WINDOWS) {
        console.warn(`Maximum window limit (${SECURITY_CONFIG.MAX_WINDOWS}) reached`);
        throw new Error('Too many windows open');
      }

      const selectedPath = filePath && path.isAbsolute(filePath)
        ? requireSelectedFile(event, filePath)
        : null;
      const safePath = selectedPath ? filePath : filePath ? path.basename(filePath) : null;

      const win = createWindow(appPreferences, openFile);
      const contents = win.webContents;
      const ipc = contents.ipc;

      const fileData: FileOpenData = {
        filePath: safePath, content, name: safePath ? path.basename(safePath) : data.name,
        isConverted: data.isConverted,
        transfer: { dirty: data.dirty, lastSavedContent: data.lastSavedContent },
      };
      // Only the new window can acknowledge this transfer. Keep the source on failure.
      await new Promise<void>((resolve, reject) => {
        const finish = (success: boolean) => {
          clearTimeout(timer);
          win.off('closed', failed);
          ipc.off('file-listener-ready', send);
          ipc.off('tab-received', received);
          if (success) resolve();
          else reject(new Error('Tab transfer failed. The original tab was kept open.'));
        };
        const failed = () => finish(false);
        const received = (reply: IpcMainEvent) => finish(isMainFrame(reply));
        const send = (reply: IpcMainEvent) => {
          if (!isMainFrame(reply) || !isMainFrame(event)) return failed();
          if (safePath && selectedPath) {
            grantFile(contents, safePath, selectedPath);
            fileData.binding = documentStore.transfer(event.sender, contents, safePath, selectedPath, data.binding);
          }
          ipc.once('tab-received', received);
          contents.send('file-open', fileData);
        };
        const timer = setTimeout(failed, 15000);
        win.once('closed', failed);
        ipc.once('file-listener-ready', send);
      });
    }
  )
);

async function renderPdf(content: string): Promise<Buffer> {
  const pdfWindow = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  try {
    const html = await generatePDFHTML(content);
    await pdfWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await pdfWindow.webContents.executeJavaScript('document.fonts ? document.fonts.ready : Promise.resolve()');
    return await pdfWindow.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
    });
  } finally {
    pdfWindow.destroy();
  }
}

function saveContext(event: IpcMainInvokeEvent, pdfOnly = false): SaveContext {
  const parent = BrowserWindow.fromWebContents(event.sender);
  if (!parent || !isMainFrame(event)) throw new Error('Invalid document window.');
  const current = () => !parent.isDestroyed() && !event.sender.isDestroyed() && isMainFrame(event);
  return {
    owner: event.sender,
    current,
    renderPdf,
    choosePath: async suggestion => {
      const name = pdfOnly ? path.parse(suggestion).name + '.pdf' : suggestion;
      const pdf = { name: 'PDF Files', extensions: ['pdf'] };
      const result = await dialog.showSaveDialog(parent, {
        title: pdfOnly ? 'Export PDF' : 'Save As',
        properties: ['showOverwriteConfirmation'],
        defaultPath: path.isAbsolute(name) ? name : path.join(getDefaultSaveDirectory(), name),
        filters: pdfOnly ? [pdf] : [
          { name: 'Markdown Files', extensions: ['md', 'markdown'] },
          pdf,
          { name: 'Text Files', extensions: ['txt'] },
        ],
      });
      return result.canceled ? undefined : result.filePath;
    },
    conflict: async name => {
      const { response } = await dialog.showMessageBox(parent, {
        type: 'warning',
        message: `“${name}” changed on disk.`,
        detail: 'Choose another name to keep both copies. Reload discards your edits. Overwrite replaces the version on disk.',
        buttons: ['Cancel', 'Save As…', 'Reload', 'Overwrite'],
        defaultId: 0,
        cancelId: 0,
      });
      return response === 1 ? 'saveAs' : response === 2 ? 'reload' : response === 3 ? 'overwrite' : 'cancel';
    },
    saved: (selected, resolved) => {
      if (current()) grantFile(event.sender, selected, resolved);
      recentFiles.add(selected);
    },
  };
}

ipcMain.handle(
  'export-pdf',
  withValidatedIPCHandler(
    { schema: ExportPdfDataSchema, handlerName: 'export-pdf' },
    async (data, event) => {
      if (data.content.length > SECURITY_CONFIG.MAX_CONTENT_SIZE) throw new Error('Content too large');
      const { filePath } = await documentStore.save({ ...data, filePath: null }, saveContext(event, true), true);
      return { filePath };
    }
  )
);

ipcMain.handle(
  'save-file',
  withValidatedIPCHandler(
    { schema: SaveFileDataSchema, handlerName: 'save-file' },
    (data: SaveFileDataInput, event) => documentStore.save(data, saveContext(event))
  )
);

ipcMain.handle(
  'read-file',
  withValidatedIPCHandler(
    { schema: ReadFileDataSchema, handlerName: 'read-file' },
    async ({ filePath }: ReadFileDataInput, event) => {
      const selected = requireSelectedFile(event, filePath);
      if (!isMarkdownFile(filePath)) throw new Error('Only Markdown files can be reloaded.');
      const { content, revision } = await readMarkdown(selected);
      return { content, revision };
    }
  )
);

ipcMain.handle(
  'show-unsaved-dialog',
  withValidatedIPCHandler(
    { schema: ShowUnsavedDialogDataSchema, handlerName: 'show-unsaved-dialog' },
    async (data, event): Promise<{ response: 'save' | 'dont-save' | 'cancel' }> => {
      const { filename } = data;

      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win) {
        return { response: 'cancel' };
      }

      try {
        const result = await dialog.showMessageBox(win, {
          type: 'warning',
          buttons: ['Save As…', "Don't Save", 'Cancel'],
          defaultId: 0,
          cancelId: 2,
          title: 'Unsaved Changes',
          message: `Do you want to save changes to "${filename}"?`,
          detail: 'Your changes will be lost if you don\'t save them.',
        });

        if (result.response === 0) return { response: 'save' };
        if (result.response === 1) return { response: 'dont-save' };
        return { response: 'cancel' };
      } catch (err) {
        console.error('Show unsaved dialog error:', err);
        return { response: 'cancel' };
      }
    }
  )
);

ipcMain.handle(
  'reveal-in-finder',
  withValidatedIPCHandler(
    { schema: RevealInFinderDataSchema, handlerName: 'reveal-in-finder' },
    async (data, event): Promise<void> => {
      const { filePath } = data;

      try {
        // Security: Validate file path to prevent path traversal
        if (!isPathSafe(filePath)) {
          console.warn(`Blocked attempt to reveal unsafe file: ${filePath}`);
          throw new Error('Invalid file path');
        }

        // Security: Verify file exists before revealing
        const selectedPath = requireSelectedFile(event, filePath);
        const stats = await fsPromises.stat(selectedPath);
        if (!stats.isFile()) {
          throw new Error('Path is not a file');
        }

        // Reveal file in Finder (macOS), Explorer (Windows), or file manager (Linux)
        shell.showItemInFolder(selectedPath);
      } catch (err) {
        const error = err as NodeJS.ErrnoException;
        console.error('Reveal in Finder error:', sanitizeError(error));
        throw new Error('Failed to reveal file');
      }
    }
  )
);

ipcMain.handle(
  'recognize-image-text',
  withValidatedIPCHandler(
    { schema: ImageSnapshotSchema, handlerName: 'recognize-image-text' },
    recognizeImageText
  )
);

ipcMain.handle(
  'image-menu',
  withValidatedIPCHandler(
    { schema: ImageMenuSchema, handlerName: 'image-menu' },
    ({ x, y, textSelected }, { sender }) => new Promise<void>((resolve) => {
      const menu = Menu.buildFromTemplate([
        ...(textSelected ? [{ label: 'Copy', role: 'copy' as const }] : []),
        {
          label: 'Copy Image',
          click: () => {
            if (!sender.isDestroyed()) sender.copyImageAt(x, y);
          },
        },
      ]);
      menu.popup({ window: BrowserWindow.fromWebContents(sender) ?? undefined, callback: resolve });
    })
  )
);

ipcMain.handle(
  'read-image-file',
  withValidatedIPCHandler(
    { schema: ReadImageFileDataSchema, handlerName: 'read-image-file' },
    async (data, event): Promise<{ dataUri: string }> => {
      const { imagePath, markdownFilePath } = data;

      try {
        // Security: Validate markdown file path to avoid writing/reading beside arbitrary paths
        if (!isPathSafe(markdownFilePath)) {
          throw new Error('Invalid markdown file path');
        }

        const selectedDocument = requireSelectedFile(event, markdownFilePath);
        const markdownStats = await fsPromises.stat(selectedDocument);
        if (!markdownStats.isFile()) {
          throw new Error('Markdown path is not a file');
        }

        // Security: Resolve paths to prevent traversal
        const resolvedMarkdownPath = path.resolve(markdownFilePath);
        const markdownDir = path.dirname(resolvedMarkdownPath);

        // If image path is relative, resolve it relative to markdown file directory
        let resolvedImagePath: string;
        if (path.isAbsolute(imagePath)) {
          resolvedImagePath = path.resolve(imagePath);
        } else {
          resolvedImagePath = path.resolve(markdownDir, imagePath);
        }

        // Security: Verify resolved image path is within markdown directory or its subdirectories
        // This prevents accessing files outside the markdown file's directory tree
        const relativePath = path.relative(markdownDir, resolvedImagePath);
        if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
          console.warn(`Blocked attempt to read image outside markdown directory: ${resolvedImagePath}`);
          throw new Error('Image path must be relative to markdown file');
        }

        // Security: Validate image file extension
        const ext = path.extname(resolvedImagePath).toLowerCase();
        const allowedExtensions = IMAGE_CONFIG.ALLOWED_IMAGE_EXTENSIONS as readonly string[];
        if (!allowedExtensions.includes(ext)) {
          console.warn(`Rejected image file with invalid extension: ${ext}`);
          throw new Error(`Invalid image type. Allowed: ${allowedExtensions.join(', ')}`);
        }

        const realImagePath = await fsPromises.realpath(resolvedImagePath);
        const realMarkdownDir = await fsPromises.realpath(markdownDir);
        const realRelativePath = path.relative(realMarkdownDir, realImagePath);
        if (realRelativePath.startsWith('..') || path.isAbsolute(realRelativePath)) {
          throw new Error('Image path must be relative to markdown file');
        }

        // Security: Check file size to prevent memory exhaustion
        const stats = await fsPromises.stat(realImagePath);
        if (!stats.isFile()) throw new Error('Image path is not a file.');
        if (stats.size > IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE) {
          const maxSizeMB = IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE / (1024 * 1024);
          throw new Error(`Image exceeds maximum size of ${maxSizeMB}MB`);
        }

        // Read file as buffer
        const buffer = await fsPromises.readFile(realImagePath);

        // Determine MIME type based on extension
        const mimeTypes = new Map<string, string>(Object.entries({
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.gif': 'image/gif',
          '.svg': 'image/svg+xml',
          '.webp': 'image/webp',
        }));
        const mimeType = mimeTypes.get(ext) || 'application/octet-stream';

        // Convert to base64 data URI
        const base64 = buffer.toString('base64');
        const dataUri = `data:${mimeType};base64,${base64}`;

        return { dataUri };
      } catch (err) {
        const error = err as NodeJS.ErrnoException;
        console.error('Read image file error:', sanitizeError(error), 'code:', error.code);
        const message =
          error.code === 'EACCES' || error.code === 'EPERM'
            ? 'Permission denied'
            : error.code === 'ENOENT'
              ? 'Image not found'
              : 'Failed to read image file';
        const rethrow = new Error(message) as NodeJS.ErrnoException;
        if (error.code) {
          rethrow.code = error.code;
        }
        throw rethrow;
      }
    }
  )
);

ipcMain.handle(
  'copy-image-to-document',
  withValidatedIPCHandler(
    { schema: CopyImageToDocumentDataSchema, handlerName: 'copy-image-to-document' },
    async (data, event): Promise<{ relativePath: string }> => {
      const { imagePath, markdownFilePath } = data;

      try {
        // Security: Validate markdown file path to avoid writing beside arbitrary paths
        if (!isPathSafe(markdownFilePath)) {
          throw new Error('Invalid markdown file path');
        }

        const selectedDocument = requireSelectedFile(event, markdownFilePath);
        const markdownStats = await fsPromises.stat(selectedDocument);
        if (!markdownStats.isFile()) {
          throw new Error('Markdown path is not a file');
        }

        // Security: Resolve paths to prevent traversal
        const resolvedImagePath = requireSelectedFile(event, imagePath);
        const resolvedMarkdownPath = path.resolve(markdownFilePath);

        // Security: Validate image file extension
        const ext = path.extname(imagePath).toLowerCase();
        const allowedExtensions = IMAGE_CONFIG.ALLOWED_IMAGE_EXTENSIONS as readonly string[];
        if (!allowedExtensions.includes(ext)) {
          console.warn(`Rejected image file with invalid extension: ${ext}`);
          throw new Error(`Invalid image type. Allowed: ${allowedExtensions.join(', ')}`);
        }

        // Security: Check source file size to prevent memory exhaustion
        const stats = await fsPromises.stat(resolvedImagePath);
        if (!stats.isFile()) throw new Error('Image path is not a file.');
        if (stats.size > IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE) {
          const maxSizeMB = IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE / (1024 * 1024);
          throw new Error(`Image exceeds maximum size of ${maxSizeMB}MB`);
        }

        return await storeImage(resolvedMarkdownPath, { resolved: resolvedImagePath, name: imagePath });
      } catch (err) {
        const error = err as NodeJS.ErrnoException;
        console.error('Copy image to document error:', sanitizeError(error));
        throw new Error('Failed to copy image file');
      }
    }
  )
);

ipcMain.handle(
  'save-image-from-data',
  withValidatedIPCHandler(
    { schema: SaveImageFromDataSchema, handlerName: 'save-image-from-data' },
    async (data, event): Promise<{ relativePath: string }> => {
      const { imageData, markdownFilePath } = data;

      try {
        // Security: Validate markdown file path to avoid writing beside arbitrary paths
        if (!isPathSafe(markdownFilePath)) {
          throw new Error('Invalid markdown file path');
        }

        const selectedDocument = requireSelectedFile(event, markdownFilePath);
        const markdownStats = await fsPromises.stat(selectedDocument);
        if (!markdownStats.isFile()) {
          throw new Error('Markdown path is not a file');
        }

        const resolvedMarkdownPath = path.resolve(markdownFilePath);

        return await storeImage(resolvedMarkdownPath, decodeImageData(imageData));
      } catch (err) {
        console.error('Save image from data error:', sanitizeError(err as Error));
        throw new Error('Failed to save pasted image');
      }
    }
  )
);


ipcMain.handle(
  'open-mermaid-window',
  withValidatedIPCHandler(
    { schema: OpenMermaidWindowDataSchema, handlerName: 'open-mermaid-window' },
    async (data, event): Promise<void> => {
      const { svg, theme } = data;

      // Security: Limit SVG size
      if (svg.length > 5 * 1024 * 1024) {
        throw new Error('SVG content too large');
      }

      // Security: Enforce window limit
      if (getOpenWindowCount() >= SECURITY_CONFIG.MAX_WINDOWS) {
        throw new Error('Too many windows open');
      }

      const parentWindow = BrowserWindow.fromWebContents(event.sender);

      const mermaidWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        title: 'Mermaid Diagram',
        parent: parentWindow || undefined,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      mermaidWindow.on('focus', () => updateWindowMenu(mermaidWindow));

      const html = mermaidWindowHtml(svg, theme);
      await mermaidWindow.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
      );
    }
  )
);

// tts:speak — narrate text via Kokoro (neural) with macOS `say` fallback
ipcMain.handle(
  'tts:speak',
  withValidatedIPCHandler(
    { schema: SpeakTextDataSchema, handlerName: 'tts:speak' },
    async (data: SpeakTextDataInput, event): Promise<void> => {
      const sender = event.sender;
      setSpeechEndCallback((reason) => {
        if (reason === 'stopped') return;
        if (sender.isDestroyed()) return;
        sender.send('tts:ended');
      });
      setEngineNotificationCallback((status) => {
        if (sender.isDestroyed()) return;
        sender.send('tts:engine-changed', status);
      });
      // Resolves once playback has started — for Kokoro that includes
      // synthesis time, keeping the renderer's per-sentence loop unchanged.
      await startSpeech({ text: data.text, voice: data.voice, rate: data.rate, nextText: data.nextText });
    }
  )
);

// tts:engine-status — report which engine will narrate (probes/warms Kokoro)
ipcMain.handle(
  'tts:engine-status',
  withIPCHandlerNoInput(
    { handlerName: 'tts:engine-status' },
    async () => {
      return getEngineStatus();
    }
  )
);

// tts:stop — cancel any active narration
ipcMain.handle(
  'tts:stop',
  withIPCHandlerNoInput(
    { handlerName: 'tts:stop' },
    async (): Promise<void> => {
      stopSpeech();
    }
  )
);

// tts:list-voices — enumerate installed macOS voices
ipcMain.handle(
  'tts:list-voices',
  withIPCHandlerNoInput(
    { handlerName: 'tts:list-voices' },
    async () => {
      return listVoices();
    }
  )
);

// tts:pause — pause the active say process via SIGSTOP
ipcMain.handle(
  'tts:pause',
  withIPCHandlerNoInput(
    { handlerName: 'tts:pause' },
    async (): Promise<void> => {
      pauseSpeech();
    }
  )
);

// tts:resume — resume a paused say process via SIGCONT
ipcMain.handle(
  'tts:resume',
  withIPCHandlerNoInput(
    { handlerName: 'tts:resume' },
    async (): Promise<void> => {
      resumeSpeech();
    }
  )
);

// Handle file opening on macOS (must be registered BEFORE app.whenReady)
// This catches files opened via "Open With" or drag-and-drop onto app icon.
// Routing logic lives in src/main/openFileRouter.ts so it can be unit-tested
// without an Electron runtime.
//
// macOS activates mdviewer *before* delivering this event. Defocus before
// routing so every external-open branch returns keyboard focus to the previous
// app, including already-open files and cold/no-window launches.
app.on('open-file', (event: Electron.Event, filePath: string) => {
  event.preventDefault();
  defocusExternalOpen({
    app: {
      hide: () => { app.hide(); },
      show: () => { app.show(); },
      onceHide: (listener) => { (app as NodeJS.EventEmitter).once('hide', listener); },
    },
    platform: process.platform,
  });

  const result = routeOpenFile({
    filePath,
    mainWindow,
    isAppReady: app.isReady(),
    platform: process.platform,
    isFileWatched,
    openFile: (p) => { void openFile(p); },
    createWindow: (p, opts) => createWindow(appPreferences, openFile, p, opts),
    setPendingFile: (p) => { pendingFileToOpen = p; },
  });

  if (result.action === 'created-window') {
    mainWindow = result.window;
    setMainWindow(mainWindow);
  }
});

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  // Security: Add runtime protection for web contents
  app.on('web-contents-created', (_event, contents) => {
    // Security: Block renderer-initiated navigations (allow Vite HMR dev server origin in dev only)
    contents.on('will-navigate', (navEvent) => {
      try {
        const parsedUrl = new URL(navEvent.url);
        if (!app.isPackaged && MAIN_WINDOW_VITE_DEV_SERVER_URL) {
          const devOrigin = new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin;
          if (parsedUrl.origin === devOrigin) return;
        }
        console.warn(`[SECURITY] Blocked navigation to: ${parsedUrl.protocol}//${parsedUrl.host}`);
      } catch {
        console.warn('[SECURITY] Blocked navigation to malformed URL');
      }
      navEvent.preventDefault();
    });

    // Security: Prevent new window creation (popup blocking)
    contents.setWindowOpenHandler(() => {
      console.warn('Blocked attempt to open new window');
      return { action: 'deny' };
    });
  });

  await loadPreferences();
  createMenu([], appPreferences, openFile, recentFiles.clear, savePreferences);

  // Cold launch via Launch Services file-open: the user is in another app by
  // definition (mdviewer didn't exist a moment ago), so create the window
  // without bringing it to the foreground.
  const coldLaunchInactive = pendingFileToOpen !== null;
  mainWindow = createWindow(appPreferences, openFile, null, { inactive: coldLaunchInactive });
  setMainWindow(mainWindow);
  void recentFiles.load();

  // If a file was queued before the window was ready, open it now.
  // The window was created with `inactive: true`, so showInactive() runs on
  // ready-to-show — visible without keyboard focus.
  if (pendingFileToOpen) {
    mainWindow.once('ready-to-show', () => {
      if (pendingFileToOpen) {
        openFile(pendingFileToOpen);
        pendingFileToOpen = null;
      }
    });
  }

  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow(appPreferences, openFile);
      setMainWindow(mainWindow);
    }
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  cleanupSpeech();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  beginQuit();
  cleanupSpeech();
});

// Stop narration if the window that initiated it is closing.
app.on('browser-window-created', (_event, win) => {
  win.on('close', () => {
    cleanupSpeech();
  });
});
