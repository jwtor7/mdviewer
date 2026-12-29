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

  it('accepts valid bindings but rejects any renderer switch for bypassing Save As', () => {
    const payload = {
      filename: 'test.md', content: '', filePath: '/tmp/test.md',
      binding: { token: crypto.randomUUID(), revision: 'a'.repeat(64) },
    };
    expect(SaveFileDataSchema.parse(payload)).toEqual(payload);
    for (const saveAs of [true, false, 'false']) {
      expect(SaveFileDataSchema.safeParse({ ...payload, saveAs }).success).toBe(false);
    }
    expect(SaveFileDataSchema.safeParse({ ...payload, binding: { token: 'unbound' } }).success).toBe(false);
  });
});
