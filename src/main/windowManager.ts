/**
 * Window Management Module
 * Handles Electron BrowserWindow creation and application menu building.
 */

import { app, BrowserWindow, Menu, dialog, shell, MenuItemConstructorOptions, ipcMain, IpcMainEvent } from 'electron';
import path from 'node:path';
import crypto from 'node:crypto';
import { WINDOW_CONFIG } from '../constants/index.js';
import { unwatchAllForWindow } from './fileWatcher.js';
import { isMainFrame } from './security/ipcValidation.js';
import { getFileDialogFilters } from './markitdown.js';

/**
 * Vite-injected global variables for dev/prod environments
 */
declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

let mainWindow: BrowserWindow | null = null;
let openWindowCount = 0;
let quitting = false;

export const beginQuit = (): void => { quitting = true; };

export const getMainWindow = (): BrowserWindow | null => mainWindow;
export const setMainWindow = (window: BrowserWindow | null): void => { mainWindow = window; };
export const getOpenWindowCount = (): number => openWindowCount;
export const incrementWindowCount = (): void => { openWindowCount++; };
export const decrementWindowCount = (): void => { openWindowCount--; };

const editors = new Set<BrowserWindow>();
const wrapLines = new WeakMap<BrowserWindow, boolean>();

function liveEditor(win: BrowserWindow | null): win is BrowserWindow {
  return !!win && editors.has(win) && !win.isDestroyed();
}

export function resolveTargetWindow(win?: Electron.BaseWindow): BrowserWindow | null {
  const candidate = win ?? BrowserWindow.getFocusedWindow();
  if (!candidate) {
    return liveEditor(mainWindow) ? mainWindow : Array.from(editors).find(liveEditor) ?? null;
  }
  if (!(candidate instanceof BrowserWindow) || candidate.isDestroyed()) return null;
  if (editors.has(candidate)) return candidate;
  const parent = candidate.getParentWindow();
  return liveEditor(parent) ? parent : null;
}

function updateWrapMenu(target: BrowserWindow | null): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById('wrap-lines');
  if (item && target) item.checked = wrapLines.get(target) ?? true;
}

export function updateWindowMenu(win: BrowserWindow): void {
  updateWrapMenu(resolveTargetWindow(win));
}

export function perplexityUrl(selection: string): string {
  let query = '';
  let remaining = 1000;
  for (const character of selection.trim()) {
    query += character;
    if (--remaining === 0) break;
  }
  const url = new URL('https://www.perplexity.ai/search');
  url.searchParams.set('q', query);
  return url.href;
}

export const createMenu = (
  recentFiles: string[],
  appPreferences: { alwaysOnTop: boolean },
  onOpenFile: (filePath: string, targetWindow?: BrowserWindow | null) => void,
  onClearRecentFiles: () => void,
  onSavePreferences: () => void
): void => {
  const editor = resolveTargetWindow();
  const recentFilesSubmenu: MenuItemConstructorOptions[] = [];

  if (recentFiles.length > 0) {
    recentFiles.forEach((filePath) => {
      recentFilesSubmenu.push({
        label: filePath,
        click: (_, win): void => {
          const target = resolveTargetWindow(win);
          if (target) onOpenFile(filePath, target);
        }
      });
    });
    recentFilesSubmenu.push({ type: 'separator' });
  }

  recentFilesSubmenu.push({
    label: 'Clear Recent',
    enabled: recentFiles.length > 0,
    click: (): void => { onClearRecentFiles(); }
  });

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New',
          accelerator: 'CmdOrCtrl+N',
          click: (_, win): void => {
            const target = resolveTargetWindow(win);
            if (!target) return;
            target.webContents.send('file-new');
          }
        },
        {
          label: 'Open...',
          accelerator: 'CmdOrCtrl+O',
          click: async (_, win): Promise<void> => {
            const target = resolveTargetWindow(win);
            if (!target) return;
            const result = await dialog.showOpenDialog(target, {
              properties: ['openFile'],
              filters: getFileDialogFilters(),
            });
            if (liveEditor(target) && !result.canceled && result.filePaths.length > 0) {
              onOpenFile(result.filePaths[0], target);
            }
          }
        },
        { label: 'Open Recent', submenu: recentFilesSubmenu },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: (_, win): void => {
          if (win instanceof BrowserWindow && !editors.has(win) && !win.isDestroyed()) win.close();
          else resolveTargetWindow(win)?.webContents.send('close-tab');
        }},
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: (_, win): void => {
          const target = resolveTargetWindow(win);
          if (target) target.webContents.send('file-save');
        }},
        { label: 'Save As...', accelerator: 'CmdOrCtrl+Shift+S', click: (_, win): void => {
          const target = resolveTargetWindow(win);
          if (target) target.webContents.send('file-save-as');
        }},
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo', accelerator: 'CmdOrCtrl+Z',
          click: (_, win) => {
            resolveTargetWindow(win)?.webContents.send('document-history', 'undo');
          },
        },
        {
          label: 'Redo', accelerator: 'CmdOrCtrl+Shift+Z',
          click: (_, win) => {
            resolveTargetWindow(win)?.webContents.send('document-history', 'redo');
          },
        },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          id: 'wrap-lines',
          label: 'Wrap Lines',
          type: 'checkbox',
          checked: editor ? wrapLines.get(editor) ?? true : true,
          accelerator: 'CmdOrCtrl+Alt+W',
          click: (_, win): void => {
            const target = resolveTargetWindow(win);
            if (!target) return;
            target.webContents.send('toggle-word-wrap');
          }
        },
        { type: 'separator' },
        ...(app.isPackaged ? [] : [
          { role: 'reload' as const },
          { role: 'forceReload' as const },
          { role: 'toggleDevTools' as const },
        ]),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        {
          label: 'Keep on Top',
          type: 'checkbox',
          checked: appPreferences.alwaysOnTop,
          click: (menuItem): void => {
            appPreferences.alwaysOnTop = menuItem.checked;
            BrowserWindow.getAllWindows().forEach(win => {
              win.setAlwaysOnTop(menuItem.checked);
            });
            onSavePreferences();
            createMenu(recentFiles, appPreferences, onOpenFile, onClearRecentFiles, onSavePreferences);
          }
        },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
};

export interface CreateWindowOptions {
  inactive?: boolean;
}

export const createWindow = (
  appPreferences: { alwaysOnTop: boolean },
  onOpenFile: (filePath: string, targetWindow: BrowserWindow) => void,
  initialFile: string | null = null,
  options: CreateWindowOptions = {}
): BrowserWindow => {

  const win = new BrowserWindow({
    width: WINDOW_CONFIG.DEFAULT_WIDTH,
    height: WINDOW_CONFIG.DEFAULT_HEIGHT,
    alwaysOnTop: appPreferences.alwaysOnTop,
    show: !options.inactive,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  editors.add(win);
  win.on('focus', () => updateWindowMenu(win));
  win.webContents.ipc.on('word-wrap-state', (event, value: unknown) => {
    if (!isMainFrame(event) || event.sender !== win.webContents || typeof value !== 'boolean') return;
    wrapLines.set(win, value);
    if (resolveTargetWindow() === win) updateWrapMenu(win);
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.isAutoRepeat && (input.meta || input.control) && input.key.toLowerCase() === 's') {
      event.preventDefault();
    }
  });

  if (options.inactive) {
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) win.showInactive();
    });
  }

  incrementWindowCount();

  win.webContents.on('context-menu', (_event, params) => {
    const { selectionText, isEditable, editFlags } = params;
    const menuItems: MenuItemConstructorOptions[] = [];

    if (editFlags.canCut) menuItems.push({ label: 'Cut', role: 'cut' });
    if (editFlags.canCopy || selectionText) menuItems.push({ label: 'Copy', role: 'copy' });
    if (editFlags.canPaste) menuItems.push({ label: 'Paste', role: 'paste' });
    menuItems.push({ type: 'separator' });
    menuItems.push({ label: 'Select All', role: 'selectAll' });

    if (selectionText.trim()) {
      menuItems.push({ type: 'separator' });
      menuItems.push({
        label: 'Search with Perplexity',
        click: (): void => {
          void shell.openExternal(perplexityUrl(selectionText)).catch(() => {
            console.warn('Unable to open the selected search in the default browser.');
          });
        }
      });
    }

    if (isEditable && selectionText) {
      menuItems.push({ type: 'separator' });
      menuItems.push({ label: 'Bold', click: (): void => win.webContents.send('format-text', 'bold') });
      menuItems.push({ label: 'Italic', click: (): void => win.webContents.send('format-text', 'italic') });
      menuItems.push({ label: 'List', click: (): void => win.webContents.send('format-text', 'list') });
    }

    const menu = Menu.buildFromTemplate(menuItems);
    menu.popup();
  });

  // The renderer has already stopped this close because a tab is dirty.
  // Cancel or a failed save must leave both the window and its history intact.
  let confirming = false;
  win.webContents.on('will-prevent-unload', async () => {
    const resumeQuit = quitting;
    quitting = false;
    if (confirming) return;
    confirming = true;
    try {
      const unsavedDocs = await new Promise<string[]>((resolve) => {
        const requestId = crypto.randomUUID();
        let resolved = false;

        let timeout: NodeJS.Timeout;

        const cleanup = (docs: string[]) => {
          if (resolved) return;
          resolved = true;
          clearTimeout(timeout);
          ipcMain.removeListener('unsaved-docs-response', handleResponse);
          resolve(docs);
        };

        const handleResponse = (event: IpcMainEvent, payload: unknown) => {
          // Only accept responses from the requesting window
          if (event.sender !== win.webContents || !isMainFrame(event)) return;

          if (!payload || typeof payload !== 'object') return;
          const data = payload as { requestId?: string; docs?: unknown };

          if (data.requestId !== requestId) return;
          const docs = Array.isArray(data.docs) ? data.docs.filter((doc): doc is string => typeof doc === 'string') : [];
          cleanup(docs);
        };

        timeout = setTimeout(() => cleanup([]), 1000);
        ipcMain.on('unsaved-docs-response', handleResponse);
        win.webContents.send('request-unsaved-docs', { requestId });
      });

      if (win.isDestroyed() || !unsavedDocs.length) return;
      const result = await dialog.showMessageBox(win, {
        type: 'warning',
        buttons: [unsavedDocs.length === 1 ? 'Save' : 'Save All', "Don't Save", 'Cancel'],
        defaultId: 0,
        cancelId: 2,
        title: 'Unsaved Changes',
        message: 'Save changes before closing?',
        detail: unsavedDocs.join(', '),
      });
      if (win.isDestroyed()) return;
      if (result.response === 1) {
        win.destroy();
      } else if (result.response === 0) {
        const saved = await new Promise<boolean>(resolve => {
          win.webContents.ipc.once('save-all-result', (event, success: unknown) => {
            resolve(isMainFrame(event) && success === true);
          });
          win.webContents.send('save-all-and-quit');
        });
        if (!saved || win.isDestroyed()) return;
      } else {
        return;
      }
      if (resumeQuit) app.quit();
      else if (!win.isDestroyed()) win.close();
    } catch (err) {
      console.error('Error checking unsaved documents:', err);
    } finally {
      confirming = false;
    }
  });

  win.on('closed', () => {
    editors.delete(win);
    unwatchAllForWindow(win);
    decrementWindowCount();
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, '../renderer/' + MAIN_WINDOW_VITE_NAME + '/index.html'));
  }

  if (initialFile) {
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        onOpenFile(initialFile, win);
      }
    });
  }

  return win;
};
