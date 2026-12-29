/**
 * Tests for windowManager.createWindow.
 *
 * Focused on the new `inactive` option that lets externally-triggered
 * `app.on('open-file')` events create background tabs without stealing
 * focus from the user's current app.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Vite-injected globals consumed by windowManager. Stub before importing.
(globalThis as Record<string, unknown>).MAIN_WINDOW_VITE_DEV_SERVER_URL = undefined;
(globalThis as Record<string, unknown>).MAIN_WINDOW_VITE_NAME = 'test';

interface RecordedHandler {
  event: string;
  fn: (...args: unknown[]) => void;
}

interface MockWindowInstance {
  args: Record<string, unknown>;
  handlers: RecordedHandler[];
  showInactive: ReturnType<typeof vi.fn>;
  loadURL: ReturnType<typeof vi.fn>;
  loadFile: ReturnType<typeof vi.fn>;
  setAlwaysOnTop: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  webContents: { on: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> };
  isDestroyed: () => boolean;
  once: (event: string, fn: (...args: unknown[]) => void) => void;
  on: (event: string, fn: (...args: unknown[]) => void) => void;
  triggerOnce: (event: string) => void;
}

const recorder = vi.hoisted(() => {
  const constructorArgs: Array<Record<string, unknown>> = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createdWindows: any[] = [];

  // Defined inside hoisted factory so it's available at the top of any
  // hoisted vi.mock call.
  class MockBrowserWindow {
    static getFocusedWindow = vi.fn<() => MockBrowserWindow | null>(() => null);
    getParentWindow = vi.fn(() => this.args.parent ?? null);
    args: Record<string, unknown>;
    handlers: RecordedHandler[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    showInactive: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    loadURL: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    loadFile: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setAlwaysOnTop: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    destroy: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    webContents: any;

    constructor(args: Record<string, unknown>) {
      this.args = args;
      this.showInactive = vi.fn();
      this.loadURL = vi.fn();
      this.loadFile = vi.fn();
      this.setAlwaysOnTop = vi.fn();
      this.destroy = vi.fn();
      this.webContents = { on: vi.fn(), send: vi.fn(), ipc: { on: vi.fn() }, mainFrame: {} };
      constructorArgs.push(args);
      createdWindows.push(this);
    }

    isDestroyed(): boolean {
      return false;
    }

    once(event: string, fn: (...args: unknown[]) => void): void {
      this.handlers.push({ event, fn });
    }

    on(event: string, fn: (...args: unknown[]) => void): void {
      this.handlers.push({ event, fn });
    }

    triggerOnce(event: string): void {
      for (const h of this.handlers.filter((h) => h.event === event)) {
        h.fn();
      }
    }
  }

  return { constructorArgs, createdWindows, MockBrowserWindow };
});

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: vi.fn(() => '/mock'), isReady: () => true },
  BrowserWindow: recorder.MockBrowserWindow,
  Menu: {
    getApplicationMenu: vi.fn(() => null),
    setApplicationMenu: vi.fn(),
    buildFromTemplate: vi.fn(() => ({ popup: vi.fn() })),
  },
  dialog: { showOpenDialog: vi.fn(), showMessageBox: vi.fn(), showErrorBox: vi.fn() },
  shell: { openExternal: vi.fn() },
  ipcMain: { on: vi.fn(), off: vi.fn(), removeListener: vi.fn() },
}));

vi.mock('./markitdown.js', () => ({
  getFileDialogFilters: () => [],
}));

vi.mock('./fileWatcher.js', () => ({
  unwatchAllForWindow: vi.fn(),
}));

import { dialog, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron';
import { createWindow, createMenu, resolveTargetWindow, setMainWindow, perplexityUrl, updateWindowMenu } from './windowManager';

describe('createWindow inactive option', () => {
  beforeEach(() => {
    recorder.constructorArgs.length = 0;
    recorder.createdWindows.length = 0;
  });

  it('passes show=true to BrowserWindow when no options provided', () => {
    createWindow({ alwaysOnTop: false }, () => {});
    expect(recorder.constructorArgs[0].show).toBe(true);
  });

  it('passes show=false to BrowserWindow when inactive=true', () => {
    createWindow({ alwaysOnTop: false }, () => {}, null, { inactive: true });
    expect(recorder.constructorArgs[0].show).toBe(false);
  });

  it('passes show=true when inactive=false', () => {
    createWindow({ alwaysOnTop: false }, () => {}, null, { inactive: false });
    expect(recorder.constructorArgs[0].show).toBe(true);
  });

  it('calls showInactive on ready-to-show when inactive=true', () => {
    createWindow({ alwaysOnTop: false }, () => {}, null, { inactive: true });
    const win = recorder.createdWindows[0] as MockWindowInstance;
    win.triggerOnce('ready-to-show');
    expect(win.showInactive).toHaveBeenCalledTimes(1);
  });

  it('does not call showInactive when inactive=false', () => {
    createWindow({ alwaysOnTop: false }, () => {}, null, { inactive: false });
    const win = recorder.createdWindows[0] as MockWindowInstance;
    win.triggerOnce('ready-to-show');
    expect(win.showInactive).not.toHaveBeenCalled();
  });

  it('does not call showInactive when no options provided', () => {
    createWindow({ alwaysOnTop: false }, () => {});
    const win = recorder.createdWindows[0] as MockWindowInstance;
    win.triggerOnce('ready-to-show');
    expect(win.showInactive).not.toHaveBeenCalled();
  });

  it('still invokes onOpenFile handler when initialFile and inactive both set', () => {
    const onOpenFile = vi.fn();
    createWindow({ alwaysOnTop: false }, onOpenFile, '/tmp/file.md', { inactive: true });
    const win = recorder.createdWindows[0] as MockWindowInstance;
    win.triggerOnce('ready-to-show');
    expect(win.showInactive).toHaveBeenCalledTimes(1);
    expect(onOpenFile).toHaveBeenCalledWith('/tmp/file.md', win);
  });
});

describe('Document menu routing', () => {
  const prefs = { alwaysOnTop: false };
  const editor = () => createWindow(prefs, vi.fn());
  const diagram = (parent?: BrowserWindow) => new recorder.MockBrowserWindow({ parent }) as unknown as BrowserWindow;
  function menu(open = vi.fn()) {
    createMenu(['/tmp/note.md'], prefs, open, vi.fn(), vi.fn());
    const template = vi.mocked(Menu.buildFromTemplate).mock.lastCall![0] as MenuItemConstructorOptions[];
    function find(items: MenuItemConstructorOptions[], label: string): MenuItemConstructorOptions | undefined {
      for (const item of items) {
        if (item.label === label || item.accelerator === label) return item;
        if (Array.isArray(item.submenu)) {
          const result = find(item.submenu, label);
          if (result) return result;
        }
      }
    }
    return (label: string) => find(template, label)!;
  }
  function click(item: MenuItemConstructorOptions, win: BrowserWindow) {
    return item.click!({} as Electron.MenuItem, win, {} as Electron.KeyboardEvent);
  }
  beforeEach(() => {
    vi.clearAllMocks();
    recorder.MockBrowserWindow.getFocusedWindow.mockReturnValue(null);
    vi.mocked(Menu.getApplicationMenu).mockReturnValue(null);
  });

  it('routes both Save As shortcuts and file commands to the diagram owner', () => {
    const first = editor();
    const second = editor();
    setMainWindow(first);
    const child = diagram(second);
    expect(resolveTargetWindow()).toBe(first);
    recorder.MockBrowserWindow.getFocusedWindow.mockReturnValue(child as unknown as InstanceType<typeof recorder.MockBrowserWindow>);
    expect(resolveTargetWindow()).toBe(second);
    const open = vi.fn();
    const item = menu(open);
    expect(item('Save As...').accelerator).toBe('CmdOrCtrl+S');
    expect(item('CmdOrCtrl+Shift+S')).toMatchObject({
      label: 'Save As...', visible: false, acceleratorWorksWhenHidden: true,
    });
    for (const key of ['New', 'CmdOrCtrl+S', 'CmdOrCtrl+Shift+S', 'Wrap Lines', '/tmp/note.md']) click(item(key), child);
    expect(open).toHaveBeenCalledWith('/tmp/note.md', second);
    expect(vi.mocked(second.webContents.send).mock.calls).toEqual([
      ['file-new'], ['file-save'], ['file-save'], ['toggle-word-wrap'],
    ]);
    expect(first.webContents.send).not.toHaveBeenCalled();
    expect(child.webContents.send).not.toHaveBeenCalled();
    expect(resolveTargetWindow(diagram())).toBeNull();
    vi.spyOn(second, 'isDestroyed').mockReturnValue(true);
    expect(resolveTargetWindow(child)).toBeNull();
    click(item('/tmp/note.md'), child);
    expect(open).toHaveBeenCalledOnce();
  });

  it('does not redirect an open picker if its editor closes', async () => {
    const owner = editor();
    vi.mocked(dialog.showOpenDialog).mockImplementationOnce(async () => {
      vi.spyOn(owner, 'isDestroyed').mockReturnValue(true);
      return { canceled: false, filePaths: ['/tmp/example.md'] };
    });
    const open = vi.fn();
    await click(menu(open)('Open...'), diagram(owner));
    expect(dialog.showOpenDialog).toHaveBeenCalledWith(owner, expect.anything());
    expect(open).not.toHaveBeenCalled();
  });

  it('restores per-window wrapping on focus and rebuild, ignoring missing frames', () => {
    const first = editor();
    const second = editor();
    setMainWindow(first);
    const item = { checked: true };
    vi.mocked(Menu.getApplicationMenu).mockReturnValue({ getMenuItemById: () => item } as unknown as Electron.Menu);
    const sender = first.webContents;
    const handler = vi.mocked(sender.ipc.on).mock.calls.find(([name]) => name === 'word-wrap-state')![1];
    handler({ sender, senderFrame: null } as Electron.IpcMainEvent, false);
    expect(item.checked).toBe(true);
    handler({ sender, senderFrame: sender.mainFrame } as Electron.IpcMainEvent, false);
    expect(item.checked).toBe(false);
    expect(menu()('Wrap Lines').checked).toBe(false);
    updateWindowMenu(second);
    expect(item.checked).toBe(true);
    updateWindowMenu(diagram(first));
    expect(item.checked).toBe(false);
  });

  it('bounds and safely encodes query characters including astral and unpaired surrogates', () => {
    const text = 'a'.repeat(999) + '🙂';
    expect(new URL(perplexityUrl(text + 'extra')).searchParams.get('q')).toBe(text);
    expect(new URL(perplexityUrl('   a&b\ud800   ')).searchParams.get('q')).toBe('a&b�');
  });
});
