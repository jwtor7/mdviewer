/* eslint-disable security/detect-non-literal-fs-filename */
import { recognizeImageText } from './main/imageText.js';
import { app, Menu, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import fs from 'node:fs';
import { promises as fsPromises } from 'node:fs';
import os from 'node:os';
import { SECURITY_CONFIG, IMAGE_CONFIG } from './constants/index.js';
import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron';
import type { FileOpenData } from './types/electron';
import { generatePDFHTML } from './utils/pdfRenderer.js';
import { convertMarkdownToText } from './utils/textConverter.js';
import { validateFileContent } from './utils/fileValidator.js';
import { withIPCHandlerNoInput, withValidatedIPCHandler } from './main/security/ipcValidation.js';
import { isPathSafe, sanitizeError, validateExternalUrl } from './main/security/pathValidation.js';
import { isConvertibleFile, convertToMarkdown, MarkitdownNotInstalledError } from './main/markitdown.js';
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
  type ExportPdfDataInput,
  type SpeakTextDataInput,
} from './types/ipc-schemas.js';
import { startSpeech, stopSpeech, pauseSpeech, resumeSpeech, cleanupSpeech, setSpeechEndCallback, setEngineNotificationCallback, getEngineStatus, listVoices } from './main/tts/index.js';
import {
  createMenu,
  createWindow,
  beginQuit,
  setMainWindow,
  getOpenWindowCount,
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
const fileGrants = new WeakMap<WebContents, Map<string, string>>();

function grantFile(sender: WebContents, filePath: string, resolved: string): void {
  if (sender.isDestroyed()) return;
  let grants = fileGrants.get(sender);
  if (!grants) {
    const windowGrants = new Map<string, string>();
    grants = windowGrants;
    fileGrants.set(sender, windowGrants);
    sender.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) windowGrants.clear();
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

function isMainFrame(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return event.senderFrame !== null && event.senderFrame === event.sender.mainFrame;
}

function requireSelectedFile(event: IpcMainInvokeEvent, filePath: string): string {
  if (!isMainFrame(event)) throw new Error('Invalid file request origin.');
  return requireFile(event.sender, filePath);
}

// Recent files management
const MAX_RECENT_FILES = 50;
let recentFiles: string[] = [];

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


/**
 * Gets the path to the recent files storage JSON file.
 * Stored in the app's userData directory for persistence across sessions.
 */
const getRecentFilesPath = (): string => {
  return path.join(app.getPath('userData'), 'recent-files.json');
};

/**
 * Loads recent files list from persistent storage.
 * Uses async file operations to avoid blocking the main thread (LOW PRIORITY fix).
 */
const loadRecentFiles = async (): Promise<void> => {
  try {
    const recentFilesPath = getRecentFilesPath();
    // Check if file exists before reading
    try {
      await fsPromises.access(recentFilesPath);
    } catch {
      // File doesn't exist, use empty array
      recentFiles = [];
      return;
    }

    const data = await fsPromises.readFile(recentFilesPath, 'utf-8');
    const parsed = JSON.parse(data);
    if (Array.isArray(parsed)) {
      recentFiles = parsed.filter((file): file is string => typeof file === 'string');
    }
  } catch (error) {
    console.error('Failed to load recent files:', error);
    recentFiles = [];
  }
};

/**
 * Saves recent files list to persistent storage.
 * Uses async file operations with debouncing to avoid blocking the main thread (LOW PRIORITY fix).
 */
let saveRecentFilesTimeout: NodeJS.Timeout | null = null;

const saveRecentFiles = (): void => {
  // Debounce saves to avoid excessive disk writes
  if (saveRecentFilesTimeout) {
    clearTimeout(saveRecentFilesTimeout);
  }

  saveRecentFilesTimeout = setTimeout(async () => {
    try {
      const recentFilesPath = getRecentFilesPath();
      const dir = path.dirname(recentFilesPath);
      // Ensure directory exists
      await fsPromises.mkdir(dir, { recursive: true });
      await fsPromises.writeFile(recentFilesPath, JSON.stringify(recentFiles, null, 2), 'utf-8');
    } catch (error) {
      console.error('Failed to save recent files:', error);
    }
  }, 500); // 500ms debounce
};

/**
 * Adds a file to the recent files list.
 * Removes duplicates and maintains max size of 10 files.
 *
 * @param filePath - The file path to add to recent files
 */
const addRecentFile = (filePath: string): void => {
  // Remove if already exists (to move it to front)
  recentFiles = recentFiles.filter(f => f !== filePath);

  // Add to front
  recentFiles.unshift(filePath);

  // Limit to MAX_RECENT_FILES
  if (recentFiles.length > MAX_RECENT_FILES) {
    recentFiles = recentFiles.slice(0, MAX_RECENT_FILES);
  }

  // Persist changes
  saveRecentFiles();

  // Rebuild menu to reflect changes
  createMenu(recentFiles, appPreferences, openFile, clearRecentFiles, savePreferences);
};

/**
 * Clears all recent files.
 */
const clearRecentFiles = (): void => {
  recentFiles = [];
  saveRecentFiles();
  createMenu(recentFiles, appPreferences, openFile, clearRecentFiles, savePreferences);
};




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
  const targetFrame = targetWindow?.webContents.mainFrame;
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
      const buffer = await fsPromises.readFile(resolved);
      const validation = validateFileContent(buffer);
      if (!validation.valid || !validation.content) {
        console.warn(`[SECURITY] File integrity validation failed for: ${path.basename(filepath)}`);
        dialog.showErrorBox(
          'Invalid File Content',
          validation.error || 'File content could not be validated.'
        );
        return;
      }
      content = validation.content;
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
      };
      grantFile(targetWindow.webContents, filepath, resolved);
      targetWindow.webContents.send('file-open', fileData);

      addRecentFile(filepath);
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
  if (win) unwatchFile(filePath, win);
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
      if (safePath && selectedPath) grantFile(contents, safePath, selectedPath);
      const fileData: FileOpenData = {
        filePath: safePath, content, name: safePath ? path.basename(safePath) : data.name,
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
        const received = (event: IpcMainEvent) => finish(event.senderFrame === contents.mainFrame);
        const send = (event: IpcMainEvent) => {
          if (event.senderFrame !== contents.mainFrame) return failed();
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

// export-pdf: Refactored to use Zod validation wrapper
ipcMain.handle(
  'export-pdf',
  withValidatedIPCHandler(
    { schema: ExportPdfDataSchema, handlerName: 'export-pdf' },
    async (data: ExportPdfDataInput, event): Promise<{ filePath?: string; error?: string }> => {
      const { content, filename } = data;

      // Security: Validate content size
      if (content.length > SECURITY_CONFIG.MAX_CONTENT_SIZE) {
        throw new Error('Content too large');
      }

      // Get the requesting window for dialog parent
      const parentWindow = BrowserWindow.fromWebContents(event.sender);
      if (!parentWindow) {
        throw new Error('Window not found');
      }

      // Show save dialog
      const result = await dialog.showSaveDialog(parentWindow, {
        title: 'Export PDF',
        defaultPath: filename.replace(/\.(md|markdown)$/, '.pdf'),
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
      });

      if (result.canceled || !result.filePath) {
        throw new Error('Cancelled');
      }

      // Create a temporary hidden window to render the content
      const pdfWindow = new BrowserWindow({
        show: false,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      try {
        // Generate HTML with inline CSS for PDF rendering
        const htmlContent = await generatePDFHTML(content);

        await pdfWindow.loadURL(
          `data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`
        );

        // Ensure fonts are ready before printing (more reliable than a fixed timeout)
        try {
          await pdfWindow.webContents.executeJavaScript(
            'document.fonts ? document.fonts.ready : Promise.resolve()'
          );
        } catch {
          // Ignore font readiness errors and proceed to print
        }

        // Generate PDF
        const pdfData = await pdfWindow.webContents.printToPDF({
          printBackground: true,
          margins: {
            top: 0.5,
            bottom: 0.5,
            left: 0.5,
            right: 0.5,
          },
        });

        // Save to file
        await fsPromises.writeFile(result.filePath, pdfData);

        return { filePath: result.filePath };
      } catch (err) {
        console.error('PDF export error:', err);
        throw new Error('Failed to export PDF');
      } finally {
        // Security: Guaranteed cleanup to prevent memory leak (MEDIUM PRIORITY fix)
        pdfWindow.destroy();
      }
    }
  )
);

// save-file: Refactored to use Zod validation wrapper
ipcMain.handle(
  'save-file',
  withValidatedIPCHandler(
    { schema: SaveFileDataSchema, handlerName: 'save-file' },
    async (data: SaveFileDataInput, event): Promise<{ filePath?: string; error?: string }> => {
      if (!isMainFrame(event)) throw new Error('Invalid file request origin.');
      const { content, filename, filePath } = data;
      const grantSavedFile = async (savedPath: string): Promise<void> => {
        const resolved = await fsPromises.realpath(savedPath);
        if (!event.sender.isDestroyed() && isMainFrame(event)) grantFile(event.sender, savedPath, resolved);
      };

      // Security: Validate content size
      if (content.length > SECURITY_CONFIG.MAX_CONTENT_SIZE) {
        throw new Error('Content too large');
      }

      // Get the requesting window for dialog parent
      const parentWindow = BrowserWindow.fromWebContents(event.sender);
      if (!parentWindow) {
        throw new Error('Window not found');
      }

      // Determine default path
      // For new/untitled files (filePath is null), ALWAYS default to ~/Documents/
      // This overrides macOS's remembered last directory behavior
      const defaultDir = getDefaultSaveDirectory();
      const defaultPath = filePath ? filePath : path.join(defaultDir, filename);

      // Show save dialog with Markdown, PDF, and TXT options
      const result = await dialog.showSaveDialog(parentWindow, {
        title: 'Save As',
        defaultPath: defaultPath,
        filters: [
          { name: 'Markdown Files', extensions: ['md', 'markdown'] },
          { name: 'PDF Files', extensions: ['pdf'] },
          { name: 'Text Files', extensions: ['txt'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || !result.filePath) {
        throw new Error('Cancelled');
      }

      // Determine format based on file extension
      const ext = path.extname(result.filePath).toLowerCase();

      if (ext === '.pdf') {
        // Export as PDF using existing PDF generation logic
        // Create a temporary hidden window to render the content
        const pdfWindow = new BrowserWindow({
          show: false,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        });

        try {
          // Generate HTML with inline CSS for PDF rendering
          const htmlContent = await generatePDFHTML(content);

          await pdfWindow.loadURL(
            `data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`
          );

          // Ensure fonts are ready before printing (more reliable than a fixed timeout)
          try {
            await pdfWindow.webContents.executeJavaScript(
              'document.fonts ? document.fonts.ready : Promise.resolve()'
            );
          } catch {
            // Ignore font readiness errors and proceed to print
          }

          // Generate PDF
          const pdfData = await pdfWindow.webContents.printToPDF({
            printBackground: true,
            margins: {
              top: 0.5,
              bottom: 0.5,
              left: 0.5,
              right: 0.5,
            },
          });

          // Save to file
          await fsPromises.writeFile(result.filePath, pdfData);

          await grantSavedFile(result.filePath);
          return { filePath: result.filePath };
        } catch (pdfErr) {
          console.error('PDF export error:', pdfErr);
          throw new Error('Failed to export PDF');
        } finally {
          // Security: Guaranteed cleanup to prevent memory leak (MEDIUM PRIORITY fix)
          pdfWindow.destroy();
        }
      } else if (ext === '.txt') {
        // Save as plain text (convert markdown to text)
        try {
          const plainText = convertMarkdownToText(content);
          await fsPromises.writeFile(result.filePath, plainText, 'utf-8');
          await grantSavedFile(result.filePath);
          return { filePath: result.filePath };
        } catch (txtErr) {
          console.error('Text export error:', txtErr);
          throw new Error('Failed to export text file');
        }
      } else {
        // Save as Markdown (default)
        await fsPromises.writeFile(result.filePath, content, 'utf-8');

        // Add to recent files if it's a markdown file
        if (ext === '.md' || ext === '.markdown') {
          addRecentFile(result.filePath);
        }

        await grantSavedFile(result.filePath);
        return { filePath: result.filePath };
      }
    }
  )
);

// read-file: Refactored to use Zod validation wrapper
ipcMain.handle(
  'read-file',
  withValidatedIPCHandler(
    { schema: ReadFileDataSchema, handlerName: 'read-file' },
    async (data: ReadFileDataInput, event): Promise<{ content: string; error?: string }> => {
      const { filePath } = data;
      const selectedPath = requireSelectedFile(event, filePath);

      // Security: Validate file path to prevent path traversal and enforce allowed extensions
      if (!isPathSafe(filePath)) {
        console.warn(`Blocked attempt to read unsafe file: ${filePath}`);
        throw new Error('Invalid file type or path');
      }

      // Security: Check file size to prevent memory exhaustion
      const stats = await fsPromises.stat(selectedPath);
      if (!stats.isFile()) throw new Error('Selected path is not a file.');
      if (stats.size > SECURITY_CONFIG.MAX_FILE_SIZE) {
        const maxSizeMB = SECURITY_CONFIG.MAX_FILE_SIZE / (1024 * 1024);
        throw new Error(`File exceeds maximum size of ${maxSizeMB}MB`);
      }

      // Security: Read file as Buffer first for integrity validation (MEDIUM-2 fix)
      const buffer = await fsPromises.readFile(selectedPath);

      // Security: Validate file content integrity (UTF-8, BOM, binary detection)
      const validation = validateFileContent(buffer);
      if (!validation.valid || !validation.content) {
        console.warn(
          `[SECURITY] File integrity validation failed for: ${path.basename(filePath)}`
        );
        throw new Error(validation.error || 'File content could not be validated');
      }

      // Add to recent files (for drag-and-drop opened files)
      addRecentFile(filePath);

      return { content: validation.content };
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
          buttons: ['Save', "Don't Save", 'Cancel'],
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

        // Create images directory next to markdown file
        const markdownDir = path.dirname(resolvedMarkdownPath);
        const imagesDir = path.join(markdownDir, 'images');
        await fsPromises.mkdir(imagesDir, { recursive: true });
        if (await fsPromises.realpath(imagesDir) !==
            path.join(await fsPromises.realpath(markdownDir), 'images')) {
          throw new Error('Image directory must be beside the selected document');
        }

        // Generate destination filename (handle collisions)
        const originalBasename = path.basename(imagePath);
        const baseName = path.basename(originalBasename, ext);
        let destFilename = originalBasename;
        let counter = 1;

        while (await fsPromises.access(path.join(imagesDir, destFilename)).then(() => true).catch(() => false)) {
          destFilename = `${baseName}-${counter}${ext}`;
          counter++;
        }

        const destPath = path.join(imagesDir, destFilename);

        // Copy the file
        await fsPromises.copyFile(resolvedImagePath, destPath);

        // Return relative path from markdown file
        const relativePath = `./images/${destFilename}`;
        return { relativePath };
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

        // Parse data URI
        // Format: data:image/png;base64,.....
        const matches = imageData.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
        if (!matches) {
          throw new Error('Invalid data URI format');
        }

        const ext = '.' + matches[1];
        const base64Data = matches[2];
        const buffer = Buffer.from(base64Data, 'base64');

        // Security: Validate extension
        // Note: mime type handling might be slightly different than extensions (jpeg vs jpg).
        // We'll normalize generic check.
        if (!['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'].includes(ext)) {
          throw new Error('Invalid image type');
        }

        // Security: Check size
        if (buffer.length > IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE) {
          throw new Error('Image too large');
        }

        // Create images directory
        const markdownDir = path.dirname(resolvedMarkdownPath);
        const imagesDir = path.join(markdownDir, 'images');
        await fsPromises.mkdir(imagesDir, { recursive: true });
        if (await fsPromises.realpath(imagesDir) !==
            path.join(await fsPromises.realpath(markdownDir), 'images')) {
          throw new Error('Image directory must be beside the selected document');
        }

        // Generate filename based on document name
        const docBasename = path.basename(resolvedMarkdownPath, path.extname(resolvedMarkdownPath));
        // Sanitize basename slightly to avoid really bad chars in image filenames,
        // but keep spaces if user uses them (as requested "match file name")
        // We mainly want to avoid chars that might be problematic in some filesystems/urls even if valid in doc names
        const invalidFilenameChars = new RegExp('[\\\\/:*?"<>|]', 'g');
        const safeDocName = docBasename.replace(invalidFilenameChars, '-');

        let counter = 1;
        let destFilename = `${safeDocName}-${counter}${ext}`;

        while (await fsPromises.access(path.join(imagesDir, destFilename)).then(() => true).catch(() => false)) {
          counter++;
          destFilename = `${safeDocName}-${counter}${ext}`;
        }

        const destPath = path.join(imagesDir, destFilename);
        await fsPromises.writeFile(destPath, buffer);

        const relativePath = `./images/${destFilename}`;
        return { relativePath };

      } catch (err) {
        console.error('Save image from data error:', err);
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

      const isDark = theme === 'dark' || theme === 'solarized-dark';
      const bgColor = isDark ? '#1e1e1e' : '#ffffff';
      const textColor = isDark ? '#d4d4d4' : '#333333';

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

      // Encode SVG safely for embedding
      const encodedSvg = Buffer.from(svg, 'utf-8').toString('base64');

      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Mermaid Diagram</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    background: ${bgColor};
    color: ${textColor};
    overflow: hidden;
    width: 100vw;
    height: 100vh;
    cursor: grab;
    user-select: none;
  }
  body.dragging { cursor: grabbing; }
  #container {
    position: absolute;
    top: 0; left: 0;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    transform-origin: 0 0;
  }
  #diagram {
    transform-origin: center center;
  }
  #diagram img {
    display: block;
    max-width: none;
    max-height: none;
  }
  #controls {
    position: fixed;
    bottom: 16px;
    right: 16px;
    display: flex;
    gap: 8px;
    z-index: 100;
    opacity: 0.7;
    transition: opacity 0.2s;
  }
  #controls:hover { opacity: 1; }
  #controls button {
    width: 36px;
    height: 36px;
    border-radius: 6px;
    border: 1px solid ${isDark ? '#555' : '#ccc'};
    background: ${isDark ? '#333' : '#f0f0f0'};
    color: ${textColor};
    font-size: 18px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  #controls button:hover {
    background: ${isDark ? '#444' : '#e0e0e0'};
  }
  #zoom-level {
    font-size: 12px;
    color: ${textColor};
    opacity: 0.6;
    position: fixed;
    bottom: 20px;
    left: 16px;
  }
</style>
</head>
<body>
<div id="container">
  <div id="diagram"></div>
</div>
<div id="controls">
  <button id="zoom-in" title="Zoom In">+</button>
  <button id="zoom-out" title="Zoom Out">-</button>
  <button id="zoom-fit" title="Fit to Window">&#8635;</button>
</div>
<div id="zoom-level"></div>
<script>
  const diagram = document.getElementById('diagram');
  const container = document.getElementById('container');
  const zoomLabel = document.getElementById('zoom-level');

  // SVG loaded as an image cannot execute embedded scripts.
  const image = document.createElement('img');
  image.src = 'data:image/svg+xml;base64,${encodedSvg}';
  diagram.appendChild(image);

  let scale = 1;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let startX = 0;
  let startY = 0;

  function updateTransform() {
    container.style.transform = 'translate(' + panX + 'px, ' + panY + 'px) scale(' + scale + ')';
    zoomLabel.textContent = Math.round(scale * 100) + '%';
  }

  function fitToWindow() {
    const svg = diagram.querySelector('img');
    if (!svg) return;
    const svgRect = svg.getBoundingClientRect();
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    // Reset transform first to get natural size
    scale = 1; panX = 0; panY = 0;
    updateTransform();
    // Measure natural size
    const naturalRect = svg.getBoundingClientRect();
    const scaleX = (winW - 40) / naturalRect.width;
    const scaleY = (winH - 40) / naturalRect.height;
    scale = Math.min(scaleX, scaleY, 2);
    // Center
    const scaledW = naturalRect.width * scale;
    const scaledH = naturalRect.height * scale;
    panX = (winW - scaledW) / 2;
    panY = (winH - scaledH) / 2;
    updateTransform();
  }

  // Mouse wheel zoom
  window.addEventListener('wheel', function(e) {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    const newScale = Math.max(0.1, Math.min(10, scale * delta));
    // Zoom toward cursor
    const rect = container.getBoundingClientRect();
    const mouseX = e.clientX;
    const mouseY = e.clientY;
    panX = mouseX - (mouseX - panX) * (newScale / scale);
    panY = mouseY - (mouseY - panY) * (newScale / scale);
    scale = newScale;
    updateTransform();
  }, { passive: false });

  // Pan with mouse drag
  window.addEventListener('mousedown', function(e) {
    isDragging = true;
    startX = e.clientX - panX;
    startY = e.clientY - panY;
    document.body.classList.add('dragging');
  });
  window.addEventListener('mousemove', function(e) {
    if (!isDragging) return;
    panX = e.clientX - startX;
    panY = e.clientY - startY;
    updateTransform();
  });
  window.addEventListener('mouseup', function() {
    isDragging = false;
    document.body.classList.remove('dragging');
  });

  // Button controls
  document.getElementById('zoom-in').addEventListener('click', function() {
    scale = Math.min(10, scale * 1.25);
    updateTransform();
  });
  document.getElementById('zoom-out').addEventListener('click', function() {
    scale = Math.max(0.1, scale * 0.8);
    updateTransform();
  });
  document.getElementById('zoom-fit').addEventListener('click', fitToWindow);

  // Initial fit
  fitToWindow();

  // Re-fit on resize
  window.addEventListener('resize', fitToWindow);
</script>
</body>
</html>`;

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
    // Security: Prevent navigation to external URLs
    contents.on('will-navigate', (navEvent, navigationUrl) => {
      const parsedUrl = new URL(navigationUrl);
      // Only allow file:// protocol (local files)
      if (parsedUrl.protocol !== 'file:') {
        console.warn(`Blocked navigation to external URL: ${parsedUrl.origin}`);
        navEvent.preventDefault();
      }
    });

    // Security: Prevent new window creation (popup blocking)
    contents.setWindowOpenHandler(() => {
      console.warn('Blocked attempt to open new window');
      return { action: 'deny' };
    });
  });

  // Load preferences and recent files from persistent storage
  await loadPreferences();
  await loadRecentFiles();

  createMenu(recentFiles, appPreferences, openFile, clearRecentFiles, savePreferences);

  // Cold launch via Launch Services file-open: the user is in another app by
  // definition (mdviewer didn't exist a moment ago), so create the window
  // without bringing it to the foreground.
  const coldLaunchInactive = pendingFileToOpen !== null;
  mainWindow = createWindow(appPreferences, openFile, null, { inactive: coldLaunchInactive });
  setMainWindow(mainWindow);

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
