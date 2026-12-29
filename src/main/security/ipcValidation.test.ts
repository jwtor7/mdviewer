import { describe, expect, it, vi } from 'vitest';
import type { IpcMainInvokeEvent } from 'electron';
import { isMainFrame, isValidIPCOrigin } from './ipcValidation';
import { SaveFileDataSchema } from '../../types/ipc-schemas';

const editor = vi.hoisted(() => ({ isDestroyed: () => false }));
vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => editor, getAllWindows: () => [editor] },
}));

describe('IPC frame and save request checks', () => {
  it('requires an actual main frame in both checks', () => {
    const mainFrame = {};
    const sender = { mainFrame };
    const valid = { senderFrame: mainFrame, sender } as IpcMainInvokeEvent;
    expect(isMainFrame(valid)).toBe(true);
    expect(isValidIPCOrigin(valid)).toBe(true);
    for (const event of [{ senderFrame: null, sender }, { senderFrame: {}, sender }, { sender: {} }]) {
      expect(isMainFrame(event as IpcMainInvokeEvent)).toBe(false);
      expect(isValidIPCOrigin(event as IpcMainInvokeEvent)).toBe(false);
    }
  });

  it('rejects forged payload shapes and preserves Save As and valid binding fields', () => {
    const payload = {
      filename: 'test.md', content: '', filePath: null, saveAs: true,
      binding: { token: crypto.randomUUID(), revision: 'a'.repeat(64) },
    };
    expect(SaveFileDataSchema.parse(payload)).toEqual(payload);
    expect(SaveFileDataSchema.safeParse({ ...payload, saveAs: 'false' }).success).toBe(false);
    expect(SaveFileDataSchema.safeParse({ ...payload, binding: { token: 'unbound' } }).success).toBe(false);
  });
});
